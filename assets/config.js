// 리페어북 연결 설정 — 여기 값만 바꾸면 됨 (공개돼도 되는 값만 넣는 파일)
window.RB_CONFIG = {
  // Supabase › Project Settings › API 의 Project URL 과 anon(public) 키.
  // 비워 두면 지금처럼 각 방문자의 브라우저에만 저장됨.
  supabaseUrl: "",
  supabaseAnonKey: "",

  // 토스페이먼츠 결제위젯 클라이언트 키. 기본값은 토스 문서용 공개 테스트 키라 실제 돈이 빠져나가지 않음.
  // 가맹점 가입 후 개발자센터 › API 키 › 결제위젯 연동 키(test_gck_… / live_gck_…)로 교체.
  // 시크릿 키는 절대 여기 넣지 말고 Vercel 환경변수 TOSS_SECRET_KEY 에 넣을 것.
  tossClientKey: "test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm",

  // "toss" = 결제위젯으로 결제(Vercel 배포 또는 `vercel dev`에서 동작), "demo" = 결제 없이 바로 주문 완료
  // "auto" = 내 컴퓨터(localhost)에서는 demo, 배포된 주소에서는 toss
  payments: "auto"
};
