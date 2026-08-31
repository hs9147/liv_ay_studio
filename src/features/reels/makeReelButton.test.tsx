// 영상 만들어 보기 — 굽기만 하는가, 무엇을 말해 주는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn(), apiBlob: vi.fn() };
});

import { api, apiBlob } from "../../shared/api/client";
import i18n from "../../i18n";
import { StudioNode } from "../nodes/useNodes";
import { MakeReelButton } from "./MakeReelButton";
import { Shot } from "./shots";
import { ReelDeps } from "./usePublishReel";

const WORK: StudioNode = {
  node_id: "nd_w", type: "work", owner_uid: "u", version: 1, order: 0, updated_at: "", title: "달빛",
};
const SHOTS: Shot[] = [
  { shot_id: "s1", cut_id: null, background: null, characters: [],
    camera: "still", seconds: 2, speaker: null, text: "안녕" },
];

/** 새 경로가 되는 브라우저 흉내. */
function fastReelDeps(): ReelDeps {
  return {
    encode: {} as ReelDeps["encode"],
    mix: { createContext: () => { throw new Error("옛 경로로 오면 안 된다"); } },
    webCodecs: {
      createCanvas: () => ({
        getContext: () => ({
          fillRect: () => {}, drawImage: () => {}, fillText: () => {},
          save: () => {}, restore: () => {}, translate: () => {}, scale: () => {},
          measureText: (t: string) => ({ width: t.length * 20 }),
          fillStyle: "", font: "", textAlign: "start",
        }),
      }) as unknown as HTMLCanvasElement,
      createSink: async () => ({
        queued: () => 0,
        add: () => {},
        addAudio: async () => {},
        finish: async () => new Blob(["x".repeat(2048)], { type: "video/mp4" }),
      }),
      idle: async () => {},
    },
    offlineMix: {
      createOfflineContext: () => ({
        sampleRate: 48_000,
        decodeAudioData: async () => ({}) as AudioBuffer,
        createBufferSource: () => ({ buffer: null, loop: false, connect: () => {}, start: () => {} }),
        createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
        startRendering: async () =>
          ({ sampleRate: 48_000, numberOfChannels: 2, length: 100 }) as AudioBuffer,
      }),
    },
  };
}

function renderButton(shots = SHOTS, deps = fastReelDeps()) {
  const clock = { t: 1000 };
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MakeReelButton
        work={WORK} shots={shots} byId={new Map()} deps={deps}
        now={() => (clock.t += 700)}
      />
    </QueryClientProvider>,
  );
  return clock;
}

describe("영상 만들어 보기", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    vi.stubGlobal("VideoEncoder", { isConfigSupported: async () => ({ supported: true }) });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 }) as Response));
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: () => "blob:made",
      revokeObjectURL: () => {},
    });
    vi.mocked(apiBlob).mockResolvedValue(
      { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Blob);
  });

  it("샷이 없으면 누를 수 없다", () => {
    renderButton([]);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("굽기만 한다 — 올리지도 발행하지도 않는다", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.make") }));

    await screen.findByRole("status");
    // 자리 요청도 발행도 없다. TTS만 부른다(그건 굽는 데 필요한 것이다).
    expect(api).not.toHaveBeenCalled();
    expect(screen.getByText(i18n.t("reels.makeThenPublish"))).toBeInTheDocument();
  });

  it("구운 것을 그 자리에서 튼다", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.make") }));

    await screen.findByRole("status");
    const video = document.querySelector("video.made-reel");
    expect(video).toHaveAttribute("src", "blob:made");
  });

  it("얼마 만에 무엇으로 구웠는지 말한다 — 실기 확인이 볼 자리다", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.make") }));

    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("video/mp4");
    expect(status.textContent).toContain("2");      // 영상 2초
    expect(status.textContent).toMatch(/0\.\d초|초/);
  });

  it("한 번 만들고 나면 버튼이 «다시 만들기»가 된다", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.make") }));

    expect(await screen.findByRole("button", { name: i18n.t("reels.remake") }))
      .toBeInTheDocument();
  });

  it("못 만들면 그렇다고 말한다", async () => {
    const broken = fastReelDeps();
    broken.webCodecs.createSink = async () => { throw new Error("UNSUPPORTED"); };
    renderButton(SHOTS, broken);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.make") }));

    expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("reels.makeFailed"));
  });
});
