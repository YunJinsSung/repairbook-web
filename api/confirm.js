// Vercel 서버리스 함수: POST /api/confirm
// 결제창에서 돌아온 paymentKey·orderId·amount로 토스페이먼츠 결제 승인 API를 호출함.
// 시크릿 키는 Vercel › Project › Settings › Environment Variables 의 TOSS_SECRET_KEY 에 넣음.
// 비어 있으면 토스 문서용 공개 테스트 키를 씀(assets/config.js 의 문서용 클라이언트 키와 짝).
const DOCS_TEST_SECRET = "test_gsk_docs_OaPz8L5KdmQXkzRz3y47BMw6";

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ message: "POST만 받아요." }); }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const { paymentKey, orderId } = body || {};
  const amount = Number((body || {}).amount);
  if (!paymentKey || !/^[A-Za-z0-9_=-]{6,64}$/.test(orderId || "") || !Number.isInteger(amount) || amount <= 0) {
    return res.status(400).json({ message: "결제 정보가 올바르지 않아요." });
  }
  const secret = process.env.TOSS_SECRET_KEY || DOCS_TEST_SECRET;
  try {
    const r = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(secret + ":").toString("base64"),
        "Content-Type": "application/json",
        "Idempotency-Key": orderId
      },
      body: JSON.stringify({ paymentKey, orderId, amount })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(r.status).json({ code: j.code, message: j.message || "결제 승인에 실패했어요." });
    return res.status(200).json({
      orderId: j.orderId, status: j.status, method: j.method, totalAmount: j.totalAmount,
      approvedAt: j.approvedAt, receipt: j.receipt ? { url: j.receipt.url } : null
    });
  } catch (e) {
    return res.status(502).json({ message: "결제사 서버에 연결하지 못했어요." });
  }
};
