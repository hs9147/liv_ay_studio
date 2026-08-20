import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock("./useAuth", () => ({ logout, useAuth: vi.fn(), loginWithGoogle: vi.fn(), loginWithEmail: vi.fn() }));

import i18n from "../../i18n";
import { APP_URL, ProGateScreen } from "./ProGateScreen";

describe("ProGateScreen", () => {
  let assign: ReturnType<typeof vi.fn>;
  const realLocation = window.location;

  beforeEach(() => {
    vi.clearAllMocks();
    logout.mockResolvedValue(undefined);
    assign = vi.fn();
    // jsdom은 실제 이동을 못 하고 assign도 스파이를 거부한다 — location을 통째로 세운다.
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...realLocation, assign },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: realLocation });
  });

  it("drops the session before sending the author to the app", async () => {
    // 자격이 없는데 로그인만 남아 있으면 "들어와 있는" 상태가 된다 — 물리고 보낸다.
    await i18n.changeLanguage("ko");
    render(<ProGateScreen />);
    expect(logout).toHaveBeenCalled();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(APP_URL));
  });

  it("still leaves even if signing out fails", async () => {
    // 못 나가는 것이 로그아웃 실패보다 나쁘다.
    await i18n.changeLanguage("ko");
    logout.mockRejectedValue(new Error("network"));
    render(<ProGateScreen />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(APP_URL));
  });

  it("does not wait on a timer that a remount would restart", async () => {
    // 이 화면은 목록 조회가 실패하는 동안만 서 있다. 재조회로 잠깐 사라졌다 돌아오는
    // 일이 있어서, 지연을 두면 그때마다 처음부터 세어져 영영 못 나간다.
    await i18n.changeLanguage("ko");
    const { unmount } = render(<ProGateScreen />);
    unmount();
    render(<ProGateScreen />);
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(2));
    expect(assign).toHaveBeenLastCalledWith(APP_URL);
  });

  it("offers the link too, in case the redirect never lands", async () => {
    await i18n.changeLanguage("ko");
    render(<ProGateScreen />);
    expect(screen.getByRole("link")).toHaveAttribute("href", APP_URL);
  });

  it("renders the gate copy from i18n resources", async () => {
    await i18n.changeLanguage("ko");
    render(<ProGateScreen />);
    expect(screen.getByRole("heading")).toHaveTextContent(i18n.t("gate.title"));
  });

  it("switches copy per locale", async () => {
    await i18n.changeLanguage("en");
    render(<ProGateScreen />);
    expect(screen.getByRole("heading")).toHaveTextContent("Pro subscription required");
  });
});
