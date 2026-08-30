// 쇼츠 발행 버튼 — 기다림을 미리 말하는가, 못 굽는 브라우저를 알아보는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { ApiError, api } from "../../shared/api/client";
import i18n from "../../i18n";
import { StudioNode } from "../nodes/useNodes";
import { EncodeDeps } from "./encodeReel";
import { PublishReelButton } from "./PublishReelButton";
import { Shot } from "./shots";

const WORK: StudioNode = {
  node_id: "nd_w", type: "work", owner_uid: "u", version: 1, order: 0,
  updated_at: "", title: "달빛",
};

const SHOTS: Shot[] = [
  { shot_id: "s1", cut_id: null, background: null, characters: [],
    camera: "still", seconds: 5, speaker: null, text: "안녕" },
];

function deps(supported = ["video/webm"]): EncodeDeps {
  let clock = 0;   // 가상 시계 — 기다린 만큼 흐른다
  const recorder = {
    ondataavailable: null as ((e: { data: Blob }) => void) | null,
    onstop: null as (() => void) | null,
    start() { this.ondataavailable?.({ data: new Blob(["v"]) }); },
    stop() { this.onstop?.(); },
  };
  return {
    createCanvas: () => ({
      getContext: () => ({
        fillRect: () => {}, drawImage: () => {}, fillText: () => {},
        save: () => {}, restore: () => {}, translate: () => {}, scale: () => {},
        measureText: (t: string) => ({ width: t.length * 20 }),
        fillStyle: "", font: "", textAlign: "start",
      }),
      captureStream: () => ({}) as MediaStream,
    }) as unknown as HTMLCanvasElement,
    isTypeSupported: (t) => supported.includes(t),
    createRecorder: () => recorder as unknown as MediaRecorder,
    loadImage: vi.fn(async () => undefined),
    isHidden: () => false,
    now: () => clock,
    wait: async (ms: number) => { clock += ms; },
  };
}

function renderButton(shots = SHOTS, d = deps()) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PublishReelButton work={WORK} shots={shots} byId={new Map()} deps={d} />
    </QueryClientProvider>,
  );
}

const grant = {
  session: "sess1", content_type: "video/webm",
  item: { path: "reels/u/w/sess1/v.webm", url: "https://signed/v", bytes: 1 },
};

describe("쇼츠 발행 버튼", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 }) as Response));
  });

  it("샷이 없으면 누를 수 없다", () => {
    renderButton([]);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("보내고 나면 공개는 universe에서 켜라고 말한다", async () => {
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/") ? grant : { content_id: "reel_1", publish_no: 1 });
    renderButton();
    fireEvent.click(screen.getByRole("button"));

    const status = await screen.findByText(/universe/);
    expect(status).toBeInTheDocument();
  });

  it("녹화가 실시간이라는 것과 얼마나 걸릴지 미리 말한다", async () => {
    // 60초짜리는 60초가 걸린다 — 말해 주지 않으면 멈춘 줄 안다.
    // 자리 요청을 붙잡아 둔다 — 굽는 동안 화면이 무엇을 말하는지 보려는 것이다.
    let release: () => void = () => {};
    vi.mocked(api).mockImplementation(
      () => new Promise((resolve) => { release = () => resolve(grant); }));
    renderButton();
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("5"));
    release();
  });

  it("못 굽는 브라우저라고 말해 준다", async () => {
    // 조용히 실패하면 작가는 자기 작품이 잘못된 줄 안다.
    renderButton(SHOTS, deps([]));
    fireEvent.click(screen.getByRole("button"));

    expect(await screen.findByRole("alert"))
      .toHaveTextContent(i18n.t("reels.publishUnsupported"));
    expect(api).not.toHaveBeenCalled();
  });

  it("서버가 말한 까닭을 옮긴다", async () => {
    vi.mocked(api).mockImplementation(async (path: string) => {
      if (path.includes("/uploads/")) return grant;
      throw new ApiError("UNIVERSE_UPLOAD_MISSING", 400);
    });
    renderButton();
    fireEvent.click(screen.getByRole("button"));

    expect(await screen.findByRole("alert"))
      .toHaveTextContent(i18n.t("reels.publishError.UNIVERSE_UPLOAD_MISSING"));
  });
});
