import react from "@vitejs/plugin-react";
// defineConfig는 vitest/config에서 온다(test 필드를 위해). loadEnv는 거기서
// 다시 내보내지 않으므로 vite에서 직접 가져온다.
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// 배포된 studio-api는 `liv-ay-studio.web.app`만 CORS로 허용한다. 그래서
// `npm run dev`에서 절대 URL로 부르면 브라우저가 막는다 — 로컬에서 화면을
// 띄워 볼 수가 없다.
//
// **CORS를 넓히지 않는다.** 스크린샷 하나 때문에 운영 API의 허용 출처를
// 늘리는 것은 대가가 반대쪽에 있다. 대신 dev 서버가 대신 부른다 — 서버끼리의
// 호출이라 출처 검사가 없다.
//
// 쓰는 법 (선택):  **.env.development.local** 에  VITE_STUDIO_API_URL=/studio-api
// 그러면 이 프록시가 받아 VITE_STUDIO_API_ORIGIN(없으면 .env의 실제 주소)로
// 넘긴다. 그 파일을 안 만들면 아무 일도 일어나지 않는다 — 기존 동작 그대로.
//
// **`.env.local`이 아니라 `.env.development.local`인 이유**: Vite는 .env.local을
// 프로덕션 빌드에도 적용한다. 거기에 프록시 주소(/studio-api)를 두면 배포본이
// 존재하지 않는 경로를 부르고, 그건 로컬에서 멀쩡하다가 배포에서만 죽는 종류의
// 사고다. .env.development.local은 `vite dev`에서만 읽힌다.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_STUDIO_API_ORIGIN || "https://liv-ay-studio-api-131608923919.us-central1.run.app";
  return {
    plugins: [react()],
    server: {
      proxy: {
        "/studio-api": {
          target,
          changeOrigin: true,
          rewrite: (p: string) => p.replace(/^\/studio-api/, ""),
        },
      },
    },
    test: {
      exclude: ["tests/browser/**", "node_modules/**", "dist/**"],
      environment: "jsdom",
      setupFiles: "./src/test/setup.ts",
      // 실제 Firebase 설정 없이도 모듈을 초기화할 수 있는 테스트 전용 값.
      env: {
        VITE_FIREBASE_API_KEY: "studio-test-api-key",
        VITE_FIREBASE_AUTH_DOMAIN: "studio-test.firebaseapp.com",
        VITE_FIREBASE_PROJECT_ID: "studio-test",
        VITE_STUDIO_API_URL: "",
      },
    },
  };
});
