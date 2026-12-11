// GET /api/prices — 사이트가 읽는 현재 부품 시세
const { readPrices } = require("./_prices-store");

module.exports = async (req, res) => {
  const doc = (await readPrices()) || {};
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  res.status(200).json({ settings: doc.settings || {}, history: (doc.history || []).slice(-30) });
};
