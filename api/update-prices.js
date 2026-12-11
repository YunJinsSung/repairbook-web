// Vercel 서버리스 함수: /api/update-prices
// 네이버 쇼핑 검색 API로 부품 최저가를 모아 시세를 계산하고 저장함.
//   - 항상: Vercel Blob prices/current.json (사이트가 /api/prices 로 읽음)
//   - Supabase 환경변수가 있으면: rb_app_state.settings 와 rb_price_history 에도 저장
// 사이트는 판매가 = 시세 × (1 + 마진) 으로 바로 바꿔 보여 줌.
//
// 실행: 매일 Vercel Cron(vercel.json) 또는 운영자 화면의 '지금 시세 갱신' 버튼(30분에 한 번까지).
// 필요한 Vercel 환경변수
//   NAVER_CLIENT_ID, NAVER_CLIENT_SECRET     — 네이버 개발자센터 '검색' API 키 (필수)
//   BLOB_READ_WRITE_TOKEN                    — Blob 저장소 연결 시 자동 생성 (필수)
//   CRON_SECRET                              — Vercel Cron 호출 확인용
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  — (선택) Supabase에도 저장
const { readPrices, writePrices } = require("./_prices-store");
const MIN_GAP_MS = 30 * 60 * 1000; // 인증 없는 수동 갱신은 30분에 한 번까지

const PARTS = {
  ssdCost1tb: { label: "NVMe SSD 1TB", query: "NVMe M.2 2280 SSD 1TB", must: [/\b1\s?TB\b/i], min: 40000, max: 700000 },
  ssdCost2tb: { label: "NVMe SSD 2TB", query: "NVMe M.2 2280 SSD 2TB", must: [/\b2\s?TB\b/i], min: 80000, max: 1400000 },
  ramCost16: { label: "DDR5 SO-DIMM 16GB", query: "노트북 DDR5 16GB 램", must: [/DDR5/i, /\b16\s?GB?\b/i], min: 15000, max: 400000 }
};
// 부품 본품이 아닌 것(중고·외장·액세서리·다른 규격·묶음)은 제외
const BAN = /(중고|리퍼|반품|전시|외장|포터블|케이스|인클로저|방열판|히트싱크|쿨러|어댑터|젠더|브라켓|SATA|2242|2230|mSATA|데스크탑|데스크톱|PC용|UDIMM|RGB|세트|키트|패키지|[x×]\s?2|2개|32GB|8GB|512GB|4TB|256GB)/i;
const MAX_JUMP = 0.35; // 직전 시세보다 35% 넘게 변하면 오류로 보고 반영하지 않음

const env = (k) => process.env[k] || "";
const json = (res, code, body) => res.status(code).json(body);

function kstDate(d = new Date()) {
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  return k.toISOString().slice(0, 10);
}

async function sb(path, opts = {}) {
  const r = await fetch(env("SUPABASE_URL").replace(/\/$/, "") + path, {
    ...opts,
    headers: {
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"),
      "Content-Type": "application/json",
      ...(opts.headers || {})
    }
  });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${typeof data === "string" ? data : (data && (data.message || data.msg)) || ""}`);
  return data;
}

const hasSupabase = () => !!(env("SUPABASE_URL") && env("SUPABASE_SERVICE_ROLE_KEY"));

// 호출자 확인: Vercel Cron(CRON_SECRET) 또는 로그인한 운영자(rb_admins)
async function authorized(req) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) return false;
  if (env("CRON_SECRET") && token === env("CRON_SECRET")) return true;
  if (!hasSupabase()) return false;
  try {
    const r = await fetch(env("SUPABASE_URL").replace(/\/$/, "") + "/auth/v1/user", {
      headers: { apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: "Bearer " + token }
    });
    if (!r.ok) return false;
    const u = await r.json();
    if (!u || !u.id) return false;
    const rows = await sb(`/rest/v1/rb_admins?select=user_id&user_id=eq.${encodeURIComponent(u.id)}`);
    return Array.isArray(rows) && rows.length > 0;
  } catch (e) { return false; }
}

async function naverPrices(part) {
  const url = "https://openapi.naver.com/v1/search/shop.json?display=60&sort=sim&exclude=used:rental&query=" + encodeURIComponent(part.query);
  const r = await fetch(url, { headers: { "X-Naver-Client-Id": env("NAVER_CLIENT_ID"), "X-Naver-Client-Secret": env("NAVER_CLIENT_SECRET") } });
  if (!r.ok) throw new Error(`네이버 쇼핑 API ${r.status}`);
  const j = await r.json();
  const out = [];
  for (const it of j.items || []) {
    const title = String(it.title || "").replace(/<[^>]+>/g, "");
    const price = Number(it.lprice);
    if (!price || price < part.min || price > part.max) continue;
    if (BAN.test(title)) continue;
    if (!part.must.every((re) => re.test(title))) continue;
    out.push({ title, price, mall: it.mallName || "", link: it.link || "" });
  }
  return out;
}

// 아주 싼 이상치(미끼 상품)를 하위 10% 잘라 내고, 그 위 최대 10개의 중앙값을 시세로 씀
function marketPrice(list) {
  const p = list.map((x) => x.price).sort((a, b) => a - b);
  if (p.length < 5) return null;
  const cut = Math.floor(p.length * 0.1);
  const win = p.slice(cut, cut + 10);
  const mid = win.length % 2 ? win[(win.length - 1) / 2] : (win[win.length / 2 - 1] + win[win.length / 2]) / 2;
  return Math.round(mid / 100) * 100;
}

module.exports = async (req, res) => {
  if (!["GET", "POST"].includes(req.method)) { res.setHeader("Allow", "GET, POST"); return json(res, 405, { message: "GET 또는 POST만 받아요." }); }
  const missing = ["NAVER_CLIENT_ID", "NAVER_CLIENT_SECRET", "BLOB_READ_WRITE_TOKEN"].filter((k) => !env(k));
  if (missing.length) return json(res, 503, { message: "환경변수가 설정되지 않았어요: " + missing.join(", ") });

  try {
    const blob = (await readPrices()) || { settings: {}, history: [] };
    const trusted = await authorized(req);
    if (!trusted) {
      const last = Date.parse((blob.settings || {}).priceUpdatedAt || 0) || 0;
      if (Date.now() - last < MIN_GAP_MS) return json(res, 200, { updated: false, priceDate: blob.settings.priceDate, report: {}, message: "30분 안에 이미 갱신했어요. 잠시 후 다시 눌러 주세요." });
    }
    let data = {};
    if (hasSupabase()) { const rows = await sb("/rest/v1/rb_app_state?id=eq.1&select=data"); data = (rows && rows[0] && rows[0].data) || {}; }
    // 직전 시세: Blob 기록 우선, 없으면 Supabase 설정
    const settings = Object.assign({}, data.settings || {}, blob.settings || {});
    const report = {}, history = [];

    for (const [key, part] of Object.entries(PARTS)) {
      try {
        const list = await naverPrices(part);
        const price = marketPrice(list);
        const prev = Number(settings[key]) || 0;
        if (!price) { report[key] = { ok: false, reason: `쓸 만한 상품이 ${list.length}개뿐이라 건너뜀`, prev }; continue; }
        // 첫 자동 갱신 전 값은 손으로 넣은 가정치라 비교하지 않음
        if (prev && settings.priceUpdatedAt && Math.abs(price - prev) / prev > MAX_JUMP) { report[key] = { ok: false, reason: `직전 ${prev}원 대비 변동이 너무 커서 건너뜀(${price}원)`, prev, price }; continue; }
        settings[key] = price;
        report[key] = { ok: true, price, prev, samples: list.length };
        history.push({ part: key, price, samples: list.length, sample: list.slice(0, 5) });
      } catch (e) { report[key] = { ok: false, reason: e.message }; }
    }

    const changed = history.length > 0;
    if (changed) {
      settings.priceDate = kstDate();
      settings.priceUpdatedAt = new Date().toISOString();
      settings.priceSource = "네이버 쇼핑 최저가";
      const keep = ["ssdCost1tb", "ssdCost2tb", "ramCost16", "priceDate", "priceUpdatedAt", "priceSource"];
      const priceOnly = Object.fromEntries(keep.filter((k) => settings[k] != null).map((k) => [k, settings[k]]));
      const day = { at: settings.priceUpdatedAt }; history.forEach((h) => (day[h.part] = h.price));
      await writePrices({ settings: priceOnly, history: (blob.history || []).concat([day]).slice(-120) });
    }
    if (changed && hasSupabase()) {
      await sb("/rest/v1/rb_app_state", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ id: 1, data: Object.assign({}, data, { settings }), updated_at: new Date().toISOString() })
      });
      await sb("/rest/v1/rb_price_history", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(history) });
    }
    return json(res, 200, { updated: changed, priceDate: settings.priceDate, report });
  } catch (e) {
    return json(res, 500, { message: e.message });
  }
};
