import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// vitest globals를 끈 상태에서는 RTL auto-cleanup이 동작하지 않으므로 직접 등록
afterEach(() => {
  cleanup();
});
