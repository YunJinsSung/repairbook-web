// 시세 저장소: Vercel Blob(prices.json). Supabase가 설정돼 있으면 rb_app_state 에도 함께 씀.
const { put, head } = require("@vercel/blob");
const FILE = "prices/current.json";

async function readPrices() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const h = await head(FILE);
    const r = await fetch(h.url + "?t=" + Date.now(), { cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch (e) { return null; } // 아직 파일이 없음
}

async function writePrices(doc) {
  await put(FILE, JSON.stringify(doc), {
    access: "public", addRandomSuffix: false, allowOverwrite: true,
    contentType: "application/json", cacheControlMaxAge: 60
  });
}

module.exports = { readPrices, writePrices };
