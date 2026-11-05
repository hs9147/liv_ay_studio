import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import "../../i18n";
import i18n from "../../i18n";
import { Model3DScreen } from "./Model3DScreen";
import { model3dApi } from "./api";
import { RENDER_PROFILE } from "./profile";

vi.mock("./api", () => ({ model3dApi: { get: vi.fn(), create: vi.fn(), advance: vi.fn(), apply: vi.fn() } }));
vi.mock("./pipeline", () => ({ renderAndUpload: vi.fn() }));
const id = "a".repeat(64);

beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage("ko"); });

it("opening a job does not start a paid generation or mutate its state", async () => {
  vi.mocked(model3dApi.get).mockResolvedValue({ job_id: id, content_id: "book", character_id: "hero",
    source_current: true, renderer: "client", render_version: RENDER_PROFILE, status: "generating" });
  render(<MemoryRouter initialEntries={[`/model3d?job=${id}`]}><Model3DScreen /></MemoryRouter>);
  expect(model3dApi.get).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "상태 불러오기" }));
  await screen.findByText("외부 API에서 모델 생성 중");
  expect(model3dApi.get).toHaveBeenCalledWith(id, expect.any(AbortSignal));
  expect(model3dApi.create).not.toHaveBeenCalled();
  expect(model3dApi.advance).not.toHaveBeenCalled();
});

it("requires acknowledgement for paid creation and review before apply", async () => {
  vi.mocked(model3dApi.get).mockResolvedValue({ job_id: id, content_id: "book", character_id: "hero",
    source_current: true, renderer: "client", render_version: RENDER_PROFILE, status: "ready",
    renders: { front: "https://example.test/front.png" } });
  render(<MemoryRouter initialEntries={[`/model3d?job=${id}`]}><Model3DScreen /></MemoryRouter>);
  const paid = screen.getByRole("button", { name: "유료 모델 생성 요청", hidden: true });
  expect(paid).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "상태 불러오기" }));
  await screen.findByText("검수 가능");
  expect(model3dApi.apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("우측 후보"));
  fireEvent.click(screen.getByRole("button", { name: "AI 생성용 참조로 적용" }));
  await waitFor(() => expect(model3dApi.apply).toHaveBeenCalledWith(id, "right"));
});
