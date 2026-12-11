-- 리페어북 Supabase 스키마 — SQL Editor에 통째로 붙여 넣고 Run
-- 웹사이트(assets/store.js)는 이 두 표만 씀:
--   rb_app_state : 호환성 DB(모델 목록)와 가격·설정. 누구나 읽고, 운영자만 씀
--   rb_records   : 진단·업그레이드·주문·수리·제휴·모델요청·관심등록·지원요청 기록(JSON)
-- 고객은 익명 로그인(Authentication › Sign In / Providers › Anonymous sign-ins 켜기)으로 본인 기록만 보고,
-- 운영자는 이메일 로그인 + rb_admins 등록으로 전체 기록을 봄.

create table if not exists public.rb_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz default now()
);

create or replace function public.rb_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rb_admins where user_id = auth.uid())
$$;
grant execute on function public.rb_is_admin() to anon, authenticated;

create table if not exists public.rb_app_state (
  id int primary key default 1 check (id = 1),
  data jsonb not null,                 -- { models: [...], settings: {...} }
  updated_at timestamptz default now()
);

create table if not exists public.rb_records (
  collection text not null check (collection in
    ('diagnoses','upgrades','orders','repairs','partners','requests','interests','support')),
  id text not null,                    -- RB-D-YYMMDD-XXXX, RB-YYMMDD-XXXX 등 사이트가 만든 번호
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  primary key (collection, id)
);
create index if not exists rb_records_user on public.rb_records(user_id);
create index if not exists rb_records_created on public.rb_records(created_at desc);

create or replace function public.rb_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists rb_records_touch on public.rb_records;
create trigger rb_records_touch before update on public.rb_records for each row execute function public.rb_touch();

-- 보안(RLS)
alter table public.rb_admins enable row level security;
alter table public.rb_app_state enable row level security;
alter table public.rb_records enable row level security;

drop policy if exists "운영자 본인 확인" on public.rb_admins;
create policy "운영자 본인 확인" on public.rb_admins for select using (user_id = auth.uid());

drop policy if exists "누구나 조회" on public.rb_app_state;
drop policy if exists "운영자 등록" on public.rb_app_state;
drop policy if exists "운영자 수정" on public.rb_app_state;
create policy "누구나 조회" on public.rb_app_state for select using (true);
create policy "운영자 등록" on public.rb_app_state for insert with check (public.rb_is_admin());
create policy "운영자 수정" on public.rb_app_state for update using (public.rb_is_admin()) with check (public.rb_is_admin());

drop policy if exists "내 기록 조회" on public.rb_records;
drop policy if exists "내 기록 등록" on public.rb_records;
drop policy if exists "내 기록 수정" on public.rb_records;
drop policy if exists "운영자 삭제" on public.rb_records;
create policy "내 기록 조회" on public.rb_records for select
  using (user_id = auth.uid() or public.rb_is_admin());
create policy "내 기록 등록" on public.rb_records for insert
  with check (user_id = auth.uid() or public.rb_is_admin());
create policy "내 기록 수정" on public.rb_records for update
  using (user_id = auth.uid() or public.rb_is_admin())
  with check (user_id = auth.uid() or public.rb_is_admin());
create policy "운영자 삭제" on public.rb_records for delete using (public.rb_is_admin());

-- 부품 시세 기록 (api/update-prices 가 매일 넣음, 운영자만 조회)
create table if not exists public.rb_price_history (
  id bigint generated always as identity primary key,
  part text not null,                  -- ssdCost1tb | ssdCost2tb | ramCost16
  price int not null,
  samples int,
  sample jsonb,                        -- 계산에 쓴 상품 일부(제목·가격·쇼핑몰)
  created_at timestamptz default now()
);
create index if not exists rb_price_history_part on public.rb_price_history(part, created_at desc);
alter table public.rb_price_history enable row level security;
drop policy if exists "운영자 조회" on public.rb_price_history;
create policy "운영자 조회" on public.rb_price_history for select using (public.rb_is_admin());

-- 시세가 바뀌면 열려 있는 페이지에도 바로 반영되도록 실시간 구독 대상에 추가
do $$ begin
  alter publication supabase_realtime add table public.rb_app_state;
exception when duplicate_object then null; end $$;

-- 운영자 등록: Authentication › Users 에서 이메일 사용자를 만든 뒤, 아래 이메일을 바꿔 실행
-- insert into public.rb_admins (user_id, note)
--   select id, '대표' from auth.users where email = '운영자@이메일.com';
--
-- 첫 운영자 로그인 후 사이트의 운영자 화면에서 아무 설정이나 한 번 저장하면
-- 지금 사이트의 모델 목록·가격이 rb_app_state 에 올라가고, 그때부터 모든 방문자가 같은 값을 봄.
