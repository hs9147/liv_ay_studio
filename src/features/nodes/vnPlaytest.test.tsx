import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (original) => ({ ...await original<typeof import("../../shared/api/client")>(), api: vi.fn() }));
import { api, ApiError } from "../../shared/api/client";
import i18n from "../../i18n";
import { VnPlaytestPanel } from "./VnPlaytestPanel";

const scene = { situation: "First", choices: [{ id: 2, text: "Go forward" }], coin_balance: 100 };
describe("VN shared engine test", () => {
  beforeEach(async () => { vi.mocked(api).mockReset(); await i18n.changeLanguage("ko"); });
  it("runs a draft, submits choices and custom actions, then deletes the session", async () => {
    vi.mocked(api).mockResolvedValueOnce({ session_id: "session", first_scene: scene })
      .mockResolvedValueOnce({ ...scene, situation: "Second" })
      .mockResolvedValueOnce({ ...scene, situation: "Third" }).mockResolvedValue({});
    render(<VnPlaytestPanel workId="work" />);
    expect(api).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(i18n.t("playtest.start")));
    await screen.findByText("First");
    expect(api).toHaveBeenCalledWith("/api/v1/studio/vn-preview/works/work/start", { method: "POST" });
    fireEvent.click(screen.getByText("Go forward"));
    await screen.findByText("Second");
    expect(api).toHaveBeenLastCalledWith("/api/v1/studio/vn-preview/sessions/session/next", { method: "POST", body: '{"choice_id":2}' });
    fireEvent.change(screen.getByLabelText(i18n.t("playtest.custom")), { target: { value: "Look around" } });
    fireEvent.click(screen.getByText(i18n.t("playtest.send")));
    await screen.findByText("Third");
    expect(api).toHaveBeenLastCalledWith("/api/v1/studio/vn-preview/sessions/session/next", { method: "POST", body: '{"custom_text":"Look around"}' });
    fireEvent.click(screen.getByText(i18n.t("playtest.stop")));
    await screen.findByText(i18n.t("playtest.start"));
    expect(api).toHaveBeenLastCalledWith("/api/v1/studio/vn-preview/sessions/session", { method: "DELETE" });
  });
  it("shows credit rejection without advancing the current scene", async () => {
    vi.mocked(api).mockResolvedValueOnce({ session_id: "session", first_scene: scene })
      .mockRejectedValueOnce(new ApiError("INSUFFICIENT_COIN_BALANCE", 402)).mockResolvedValue({});
    render(<VnPlaytestPanel workId="work" />);
    fireEvent.click(screen.getByText(i18n.t("playtest.start"))); await screen.findByText("First");
    fireEvent.click(screen.getByText("Go forward"));
    expect(await screen.findByRole("alert")).toHaveTextContent("INSUFFICIENT_COIN_BALANCE");
    expect(screen.getByText("First")).toBeInTheDocument();
  });
  it("cleans up a session that finishes starting after leaving the page", async () => {
    let finish!: (value: unknown) => void;
    vi.mocked(api).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValue({});
    const { unmount } = render(<VnPlaytestPanel workId="work" />);
    fireEvent.click(screen.getByText(i18n.t("playtest.start"))); unmount();
    await act(async () => { finish({ session_id: "late", first_scene: scene }); });
    expect(api).toHaveBeenLastCalledWith("/api/v1/studio/vn-preview/sessions/late", { method: "DELETE" });
  });
  it("waits for an in-flight action before deleting on unmount", async () => {
    let finish!: (value: unknown) => void;
    vi.mocked(api).mockResolvedValueOnce({ session_id: "session", first_scene: scene })
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValue({});
    const { unmount } = render(<VnPlaytestPanel workId="work" />);
    fireEvent.click(screen.getByText(i18n.t("playtest.start"))); await screen.findByText("First");
    fireEvent.click(screen.getByText("Go forward")); unmount();
    expect(api).toHaveBeenCalledTimes(2);
    await act(async () => { finish(scene); });
    await waitFor(() => expect(api).toHaveBeenLastCalledWith("/api/v1/studio/vn-preview/sessions/session", { method: "DELETE" }));
  });
});
