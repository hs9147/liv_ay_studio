import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "model3d.spec.ts",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: "http://127.0.0.1:4175", headless: true,
    launchOptions: { executablePath: process.env.MODEL3D_CHROME_PATH || undefined,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } },
  webServer: { command: "npm run dev -- --host 127.0.0.1 --port 4175 --strictPort", port: 4175,
    env: { VITE_MEDIA_API_URL: "/media-api", VITE_FIREBASE_API_KEY: "studio-test-api-key",
      VITE_FIREBASE_AUTH_DOMAIN: "studio-test.firebaseapp.com", VITE_FIREBASE_PROJECT_ID: "studio-test" } },
});
