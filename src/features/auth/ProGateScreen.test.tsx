import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../../i18n";
import { APP_URL, ProGateScreen } from "./ProGateScreen";

describe("ProGateScreen", () => {
  let assign: ReturnType<typeof vi.fn>;
  const realLocation = window.location;

  beforeEach(() => {
    vi.useFakeTimers();
    assign = vi.fn();
    // jsdom은 실제 이동을 못 하고 assign도 스파이를 거부한다 — location을 통째로 세운다.
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...realLocation, assign },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(window, "location", { configurable: true, value: realLocation });
  });

  it("sends an author without access back to the app", async () => {
    await i18n.changeLanguage("ko");
    render(<ProGateScreen />);
    expect(assign).not.toHaveBeenCalled(); // 사유를 읽을 틈은 준다
    vi.runAllTimers();
    expect(assign).toHaveBeenCalledWith(APP_URL);
  });

  it("offers the link too, in case the redirect never lands", async () => {
    await i18n.changeLanguage("ko");
    render(<ProGateScreen />);
    expect(screen.getByRole("link")).toHaveAttribute("href", APP_URL);
  });

  it("does not navigate after the author has left the screen", async () => {
    await i18n.changeLanguage("ko");
    const { unmount } = render(<ProGateScreen />);
    unmount();
    vi.runAllTimers();
    expect(assign).not.toHaveBeenCalled();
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
