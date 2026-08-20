// 자격 없는 작가가 로그인했을 때 무엇이 일어나는가 — 화면 판정의 실물 경로.
// LoginScreen/ProGateScreen 단위 테스트는 각자만 보므로, 403이 게이트로 이어지는
// 이 연결은 아무도 보지 않았다.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { APP_URL } from "../features/auth/ProGateScreen";
import { ApiError } from "../shared/api/client";
import App from "./App";

const { api, useAuth } = vi.hoisted(() => ({ api: vi.fn(), useAuth: vi.fn() }));

vi.mock("../shared/api/client", async (orig) => ({
  ...(await orig<typeof import("../shared/api/client")>()),
  api,
}));
vi.mock("../features/auth/useAuth", () => ({
  useAuth,
  // 게이트가 로그아웃을 부르고 그 뒤에 이동한다 — Promise를 돌려줘야 한다.
  logout: vi.fn().mockResolvedValue(undefined),
  loginWithGoogle: vi.fn(),
  loginWithEmail: vi.fn(),
}));

function renderApp() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("an author without Studio access", () => {
  let assign: ReturnType<typeof vi.fn>;
  const realLocation = window.location;

  beforeEach(() => {
    vi.clearAllMocks();
    assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...realLocation, assign },
    });
    useAuth.mockReturnValue({ user: { uid: "u1" }, loading: false });
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: realLocation });
  });

  it("meets the gate, not the node list", async () => {
    api.mockRejectedValue(new ApiError("STUDIO_PRO_REQUIRED", 403));
    renderApp();
    // 게이트가 서고, 기다림 없이 앱으로 옮겨간다.
    // 문구 대신 역할로 본다 — 이 테스트가 검사하는 것은 번역이 아니라 경로다.
    expect(await screen.findByRole("status")).toBeInTheDocument();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(APP_URL));
  });

  it("is not sent away for an unrelated failure", async () => {
    // 서버가 잠깐 죽은 것과 자격 미달은 다르다 — 후자만 앱으로 돌려보낸다.
    api.mockRejectedValue(new ApiError("INTERNAL", 500));
    renderApp();
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(assign).not.toHaveBeenCalled();
  });
});
