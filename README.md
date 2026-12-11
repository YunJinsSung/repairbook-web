# 리페어북 RepairBook — 웹사이트 MVP

사업계획서(고도화 2차본)의 서비스 흐름을 그대로 동작하게 만든 PC·모바일 겸용 웹사이트.

## 화면 (사업계획서 2-5 와이어프레임 기준)

| 주소 | 화면 | 계획서 |
|---|---|---|
| `#/` | 홈 · 증상/모델 진입, 이용 순서, 차별점, 지원 모델표, FAQ | W1 |
| `#/diagnose` | 증상 6종 → 모델 코드 → 자가 점검 → 사진 업로드 | A0 |
| `#/upgrade` | 업그레이드 진단 (SSD·RAM·서멀 구리스) — 모델별 가능/불가와 근거 | 추가 |
| `#/diagnosis/:id` | 진단 카드 (A 키트 / B 무료 가이드 / C 수리점) | W2 |
| `#/models`, `#/model/:id` | 호환 결과, 상세 사양·근거, 보증 고지, 따라오는 구매 박스 | W2 |
| `#/repair` | 수리점 연결 — 진단 카드로 제휴 수리점 찾기·예약 요청, 제휴 신청 | 추가 |
| `#/buy/:kit/:model` | SSD 교체·RAM·서멀 구리스 키트 주문 (진단 결과로만 결제 가능) | 추가 |
| `#/order/:id` | 구성 선택, 모델 코드 재확인, 동의 3종, 시세·패키지 분리 요약 | W3 |
| `#/guide/:id` | 7단계 가이드, 확인 체크, 중단 기준 고정, 원격 지원 | W4 |
| `#/orders` | 주문·배송 단계, 지원 내역 | A5 |
| `#/kit` | 키트 9종, 가격 비교, 오진 안심 보장표 | 2-4, 2-7 |
| `#/admin` | KPI, 호환성 DB 편집(자동 판정), 진단 승인, 주문 단계, 모델 요청 순위, 설정 | W5 |

규칙: 결제 게이트(A 판정 + 승인된 진단 + 모델 가능), 판정 자동화(빈 슬롯 ≥1 + 검수 완료 = 가능),
가격 = 설치 패키지 39,000원 + 부품(매입가 × 1.1), LG 그램은 제조사 테스트 최대 1TB까지만 판매.

## 실행

빌드 없이 바로 열리는 정적 사이트. 폴더에서:

```bash
python3 -m http.server 4173
```

→ http://localhost:4173 (내 컴퓨터에서는 결제 없이 바로 주문 완료되는 데모 모드)

결제까지 로컬에서 보려면 `npm i -g vercel` 후 `vercel dev` (api/confirm 함수가 함께 뜸).

## 파일 구성

| 파일 | 역할 |
|---|---|
| `assets/config.js` | **연결 설정은 여기만 고치면 됨** — Supabase 주소·anon 키, 토스 클라이언트 키, 결제 모드 |
| `assets/store.js` | 데이터 계층. 브라우저 저장 + (설정 시) Supabase 동기화, 익명 로그인, 운영자 로그인 |
| `assets/app.js` | 화면. 주문 → 토스 결제위젯 → `/api/confirm` 승인 → 주문 생성 |
| `api/confirm.js` | Vercel 서버리스 함수. 토스 결제 승인 API 호출(시크릿 키는 환경변수) |
| `supabase/schema.sql` | Supabase 표·보안 규칙(rb_records, rb_app_state, rb_admins) |

## 배포 순서

### 1. Vercel 배포
1. vercel.com → GitHub로 로그인 → Add New › Project → `repairbook-web` Import
2. Framework Preset은 `Other`, 빌드 설정 없이 Deploy (`api/` 폴더는 자동으로 서버 함수가 됨)
3. 이후 GitHub에 push할 때마다 자동 재배포

배포 주소에서는 결제가 토스 **테스트 모드**로 동작함(문서용 공개 테스트 키 — 실제 돈 안 나감).

### 2. Supabase 연결
1. supabase.com에서 프로젝트 생성(리전: Seoul)
2. SQL Editor에 `supabase/schema.sql` 전체 붙여 넣고 Run
3. Authentication › Sign In / Providers에서 **Anonymous sign-ins** 켜기
4. Authentication › Users › Add user로 운영자 계정(이메일·비밀번호) 생성 → schema.sql 맨 아래 주석의 `insert into rb_admins …`를 이메일만 바꿔 실행
5. Project Settings › API의 Project URL과 anon public 키를 `assets/config.js`에 넣고 push
6. 사이트 `#/admin`에서 운영자 로그인 → 설정 하나를 저장하면 모델 목록·가격이 DB에 올라가고, 그때부터 모든 방문자가 같은 값을 봄

연결 전(값이 비어 있으면)에는 지금처럼 브라우저 저장소만 씀.

### 3. 부품 시세 자동 반영
**기본: `prices.json`** — 매일 Claude 예약 작업이 다나와 최저가(삼성 990 EVO Plus 1TB·2TB, 삼성 노트북 DDR5-5600 16GB)를 조사해
이 파일을 고치고 GitHub push → Vercel 배포까지 함. 사이트는 열 때와 10분마다 읽어서 매입가를 바꿈(판매가 = 시세 × (1 + 마진)).
키·가입 필요 없음. 손으로 고치고 싶으면 이 파일 숫자만 바꿔 push하면 됨.

**선택: 네이버 API 자동 수집 (`api/update-prices.js`)** — 아래 키를 넣으면 이것도 함께 돌고, 둘 중 더 최근 값이 쓰임.

매일 오전 9시(KST, Vercel Cron) 네이버 쇼핑 검색 API로 SSD 1TB·2TB, DDR5 16GB 최저가를 모아 시세를 계산하고
Vercel Blob 저장소(`repairbook-prices`, `prices/current.json`)에 매입가(`ssdCost1tb`, `ssdCost2tb`, `ramCost16`)와 시세 기준일을 저장함.
사이트는 `/api/prices`를 열 때와 10분마다 읽어 바로 반영(판매가 = 시세 × (1 + 마진)). 최근 120회 기록도 함께 남음.
Supabase를 연결하면 `rb_app_state.settings`·`rb_price_history`에도 함께 저장되고 실시간 구독으로 즉시 반영됨.

- 계산: 중고·외장·액세서리·다른 규격(2230/2242/SATA)·묶음 상품을 빼고, 하위 10%를 잘라 낸 뒤 그 위 10개의 중앙값
- 안전장치: 쓸 만한 상품이 5개 미만이거나 직전 시세보다 35% 넘게 변하면 그 부품은 반영하지 않음
- 운영자 화면 › 설정 › ‘지금 시세 갱신’으로 바로 실행 가능(운영자 로그인 없이는 30분에 한 번까지)
- Vercel 환경변수: `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET`(직접 입력), `BLOB_READ_WRITE_TOKEN`·`CRON_SECRET`(설정 완료), `SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY`(선택)
- 네이버 키: developers.naver.com › Application 등록 › 사용 API ‘검색’ 선택 → Client ID/Secret (하루 25,000회 무료)
- Hobby 플랜 Cron은 하루 1회까지라 하루 1번 갱신. 더 자주 바꾸려면 Pro 전환 후 `vercel.json`의 schedule 수정

### 4. 실제 결제로 전환 (판매 시작 시)
1. 토스페이먼츠 가맹점 가입·심사 → 개발자센터 › API 키 › **결제위젯 연동 키** 확인
2. `assets/config.js`의 `tossClientKey`를 내 키로 교체
3. Vercel › Settings › Environment Variables에 `TOSS_SECRET_KEY` = 짝이 되는 시크릿 키 → Redeploy
4. 결제위젯 어드민에서 결제 UI(`DEFAULT`)·약관 UI(`AGREEMENT`) 확인
5. 상업적 사용이라 Vercel Pro 전환

## 현재 한계

- 결제 금액은 브라우저가 계산해 보내고, 서버는 토스 승인만 함 → 실제 판매 전에 `api/confirm.js`에서 Supabase(service role 키)로 진단 게이트·가격을 다시 계산해 금액을 검증하고 주문을 서버에서 기록하도록 바꿔야 함
- 고객 기록은 익명 로그인 기준이라 같은 브라우저에서만 이어짐(회원 로그인은 미구현)
- 진단 사진은 축소본이 진단 기록(JSON) 안에 함께 저장됨 — 사진이 많아지면 Storage 버킷으로 옮길 것
- 진단 자동 승인이 데모용으로 켜져 있음(운영자 › 설정에서 끄면 사람이 승인해야 결제 가능)
- 그램북 AI 2026은 모델 코드 미확정이라 ‘준비 중’
- 제휴 수리점 목록은 예시 데이터(`assets/data.js`의 `RB_SHOPS`) — 실제 제휴 후 교체
- 사진은 Unsplash, 가이드 영상(4개 단계)은 Pexels 무료 라이선스 자료(`assets/data.js`의 `RB_PHOTO`, `RB_VIDEO`) — 실물 키트·분해 사진과 영상을 찍으면 그 표만 교체
