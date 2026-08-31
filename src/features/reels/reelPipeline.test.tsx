// 쇼츠 만들기 세 걸음 — 걸음이 순서를 지키는가, 앞을 다시 밟으면 뒤가 버려지는가,
// 그리고 **본 그 파일이 올라가는가.**
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn(), apiBlob: vi.fn() };
});

import { ApiError, api, apiBlob } from "../../shared/api/client";
import i18n from "../../i18n";
import { StudioNode } from "../nodes/useNodes";
import { ReelPipeline } from "./ReelPipeline";
import { Shot } from "./shots";
import { ReelDeps } from "./usePublishReel";

const WORK: StudioNode = {
  node_id: "nd_w", type: "work", owner_uid: "u", version: 1, order: 0, updated_at: "", title: "달빛",
};
const SHOTS: Shot[] = [
  { shot_id: "s1", cut_id: null, background: null, characters: [],
    camera: "still", seconds: 2, speaker: null, text: "안녕" },
];

const grant = {
  session: "sess1", content_type: "video/mp4",
  item: { path: "reels/u/w/sess1/v.mp4", url: "https://signed/v", bytes: 2048 },
};

/** 새 경로가 되는 브라우저 흉내. 구운 바이트를 시험이 지정한다. */
function fastDeps(body = "x".repeat(2048)): ReelDeps {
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
        finish: async () => new Blob([body], { type: "video/mp4" }),
      }),
      idle: async () => {},
    },
    offlineMix: {
      createOfflineContext: () => ({
        sampleRate: 48_000,
        destination: { kind: "destination" },
        decodeAudioData: async () => ({}) as AudioBuffer,
        createBufferSource: () => ({ buffer: null, loop: false, connect: () => {}, start: () => {} }),
        createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
        startRendering: async () =>
          ({ sampleRate: 48_000, numberOfChannels: 2, length: 100 }) as AudioBuffer,
      }),
    },
  };
}

function renderPipeline(shots = SHOTS, deps = fastDeps()) {
  const clock = { t: 0 };
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ReelPipeline
        work={WORK} shots={shots} byId={new Map()} deps={deps}
        now={() => (clock.t += 900)}
      />
    </QueryClientProvider>,
  );
}

const button = (key: string) => screen.getByRole("button", { name: i18n.t(key) });

/** ① → ② 까지 밟는다. */
async function makeThrough() {
  fireEvent.click(button("reels.makeSound"));
  await screen.findByText(/준비됐습니다|무성으로/);
  fireEvent.click(button("reels.make"));
  await screen.findByText(/구웠습니다/);
}

describe("쇼츠 만들기 세 걸음", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    vi.stubGlobal("VideoEncoder", { isConfigSupported: async () => ({ supported: true }) });
    vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:made", revokeObjectURL: () => {} });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 }) as Response));
    vi.mocked(apiBlob).mockResolvedValue(
      { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Blob);
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/") ? grant : { content_id: "reel_1", publish_no: 3 });
  });

  it("순서를 건너뛸 수 없다 — 소리 없이는 영상, 영상 없이는 발행", () => {
    renderPipeline();
    expect(button("reels.make")).toBeDisabled();
    expect(button("reels.publish")).toBeDisabled();
    expect(screen.getByText(i18n.t("reels.needSound"))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("reels.needVideo"))).toBeInTheDocument();
  });

  it("① 소리를 만들면 무엇이 준비됐는지 말한다", async () => {
    renderPipeline();
    fireEvent.click(button("reels.makeSound"));

    expect(await screen.findByText(i18n.t("reels.soundReady", { bgm: 0, voices: 1 })))
      .toBeInTheDocument();
    // 다음 걸음이 열린다.
    await waitFor(() => expect(button("reels.make")).toBeEnabled());
  });

  it("② 영상을 만들면 그 자리에서 틀고, 아직 올리지 않는다", async () => {
    renderPipeline();
    await makeThrough();

    expect(document.querySelector("video.made-reel")).toHaveAttribute("src", "blob:made");
    // 자리 요청도 발행도 아직 없다 — 부른 것은 TTS뿐이다.
    expect(vi.mocked(api)).not.toHaveBeenCalled();
    expect(button("reels.publish")).toBeEnabled();
  });

  it("③ 본 그 파일을 그대로 올린다 — 다시 굽지 않는다", async () => {
    renderPipeline(SHOTS, fastDeps("y".repeat(4096)));
    await makeThrough();
    fireEvent.click(button("reels.publish"));

    await screen.findByText(/3회차/);
    const put = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes("signed"));
    expect((put?.[1]?.body as Blob).size).toBe(4096);   // ②가 구운 그 크기
    const grantCall = vi.mocked(api).mock.calls.find(([p]) => p.includes("/uploads/"));
    expect(JSON.parse(String(grantCall?.[1]?.body)).bytes).toBe(4096);
  });

  it("말한 인물을 함께 보낸다 — 그 인물의 목소리로 읽게", async () => {
    // 목소리 규칙은 서버가 노드에서 읽는다. 여기서는 누가 말했는지만 알려 준다.
    renderPipeline(
      [{ ...SHOTS[0], speaker: "nd_c1" }],
      fastDeps(),
    );
    fireEvent.click(button("reels.makeSound"));
    await screen.findByText(/준비됐습니다|무성으로/);

    const call = vi.mocked(apiBlob).mock.calls[0];
    expect(call[0]).toBe("/api/v1/studio/reels/tts");
    expect(JSON.parse(String(call[1]?.body)).speaker).toBe("nd_c1");
  });

  it("말한 사람이 없는 샷은 화자를 안 보낸다 — 지문이 그렇다", async () => {
    renderPipeline([{ ...SHOTS[0], speaker: null }], fastDeps());
    fireEvent.click(button("reels.makeSound"));
    await screen.findByText(/준비됐습니다|무성으로/);

    const body = JSON.parse(String(vi.mocked(apiBlob).mock.calls[0][1]?.body));
    expect(body.speaker).toBeUndefined();
  });

  it("어느 길로 구웠는지 함께 알린다 — 폴백을 지울지의 근거다", async () => {
    renderPipeline();
    await makeThrough();
    fireEvent.click(button("reels.publish"));

    await screen.findByText(/3회차/);
    const publishCall = vi.mocked(api).mock.calls.find(([p]) => p.includes("/publish/reel"));
    expect(JSON.parse(String(publishCall?.[1]?.body)).encoder).toBe("webcodecs");
  });

  it("소리를 다시 만들면 앞서 구운 영상을 버린다", async () => {
    // 새 소리로 만들지 않은 영상을 「이 소리가 든 영상」이라고 보여 주면 거짓말이다.
    renderPipeline();
    await makeThrough();
    expect(document.querySelector("video.made-reel")).toBeInTheDocument();

    fireEvent.click(button("reels.makeSound"));
    await waitFor(() => expect(document.querySelector("video.made-reel")).toBeNull());
    expect(button("reels.publish")).toBeDisabled();
  });

  it("음성을 껐다 켜면 소리부터 다시 밟아야 한다", async () => {
    renderPipeline();
    await makeThrough();

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(button("reels.make")).toBeDisabled());
    expect(screen.getByText(i18n.t("reels.needSound"))).toBeInTheDocument();
  });

  it("한 번 구우면 버튼이 «다시 만들기»가 된다", async () => {
    renderPipeline();
    await makeThrough();
    expect(button("reels.remake")).toBeEnabled();
  });

  it("소리를 못 만들면 거기서 멈춘다", async () => {
    vi.mocked(apiBlob).mockRejectedValue(new ApiError("TTS_SYNTHESIS_FAILED", 503));
    renderPipeline();
    fireEvent.click(button("reels.makeSound"));

    expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("reels.soundFailed"));
    expect(button("reels.make")).toBeDisabled();
  });

  it("발행이 서버에서 막히면 그 까닭을 옮긴다", async () => {
    renderPipeline();
    await makeThrough();
    vi.mocked(api).mockImplementation(async (path: string) => {
      if (path.includes("/uploads/")) return grant;
      throw new ApiError("UNIVERSE_UPLOAD_TOO_LARGE", 400);
    });
    fireEvent.click(button("reels.publish"));

    expect(await screen.findByRole("alert"))
      .toHaveTextContent(i18n.t("reels.publishError.UNIVERSE_UPLOAD_TOO_LARGE"));
  });

  it("준비한 소리를 못 실으면 그렇다고 말한다 — 무성으로 나가지 않는다", async () => {
    const broken = fastDeps();
    broken.offlineMix.createOfflineContext = () => ({
      sampleRate: 48_000,
      destination: {},
      decodeAudioData: async () => { throw new Error("bad"); },
      createBufferSource: () => ({ buffer: null, loop: false, connect: () => {}, start: () => {} }),
      createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
      startRendering: async () => ({}) as AudioBuffer,
    });
    renderPipeline(SHOTS, broken);
    fireEvent.click(button("reels.makeSound"));
    await screen.findByText(/준비됐습니다|무성으로/);
    fireEvent.click(button("reels.make"));

    expect(await screen.findByRole("alert"))
      .toHaveTextContent(i18n.t("reels.audioUnusable"));
  });

  it("샷이 없으면 첫 걸음부터 못 뗀다", () => {
    renderPipeline([]);
    expect(button("reels.makeSound")).toBeDisabled();
  });
});
