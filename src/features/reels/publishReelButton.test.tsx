// 쇼츠 발행 버튼 — 기다림을 미리 말하는가, 못 굽는 브라우저를 알아보는가.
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
import { EncodeDeps } from "./encodeReel";
import { WebCodecsDeps } from "./encodeWebCodecs";
import { MixDeps, MixContext, OfflineMixDeps } from "./mixReel";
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
    }) as unknown as HTMLCanvasElement,
    captureStream: () => ({}) as MediaStream,
    isTypeSupported: (t) => supported.includes(t),
    createRecorder: () => recorder as unknown as MediaRecorder,
    loadImage: vi.fn(async () => undefined),
    isHidden: () => false,
    now: () => clock,
    wait: async (ms: number) => { clock += ms; },
  };
}

/** 소리 계획을 받아 적는 가짜 믹서 — 브라우저 오디오는 jsdom에 없다. */
function mixDeps(): MixDeps & { starts: number[] } {
  const starts: number[] = [];
  return {
    starts,
    createContext: () => ({
      currentTime: 0,
      decodeAudioData: async () => ({}) as AudioBuffer,
      createBufferSource: () => ({
        buffer: null, loop: false, connect: () => {},
        start: (when: number) => { starts.push(when); },
      }),
      createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
      createMediaStreamDestination: () => ({
        stream: { getAudioTracks: () => [{} as MediaStreamTrack] } as unknown as MediaStream,
      }),
      close: async () => {},
    }) as MixContext,
  };
}

function renderButton(shots = SHOTS, d = deps(), m: MixDeps = mixDeps()) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PublishReelButton work={WORK} shots={shots} byId={new Map()} deps={d} mixDeps={m} />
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
    // 음성은 기본으로 켜져 있다 — 부르지 않는 시험에서도 길은 열어 둔다.
    vi.mocked(apiBlob).mockResolvedValue(
      { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Blob);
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

describe("쇼츠 음성", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 }) as Response));
    vi.mocked(apiBlob).mockResolvedValue(
      { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Blob);
  });

  it("음성은 켜고 끌 수 있다 — 값은 붙지 않는다", () => {
    // 과금이 없으므로 값을 말할 것이 없다. 고르개를 남긴 것은 자막만으로 내보내는
    // 것도 작가가 고를 수 있는 모양이기 때문이다.
    renderButton();
    expect(screen.getByText(i18n.t("reels.voice"))).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("과금하지 않는 경로로 청한다 — 앱의 코인 라우트가 아니다", async () => {
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/") ? grant : { content_id: "reel_1", publish_no: 1 });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.publish") }));

    await screen.findByText(/universe/);
    expect(vi.mocked(apiBlob).mock.calls[0][0]).toBe("/api/v1/studio/reels/tts");
  });

  it("말이 있는 샷마다 음성을 청한다", async () => {
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/") ? grant : { content_id: "reel_1", publish_no: 1 });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.publish") }));

    await screen.findByText(/universe/);
    const calls = vi.mocked(apiBlob).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("/api/v1/studio/reels/tts");
    expect(JSON.parse(String(calls[0][1]?.body)).text).toBe("안녕");
  });

  it("음성을 끄면 코인을 쓰지 않는다", async () => {
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/") ? grant : { content_id: "reel_1", publish_no: 1 });
    renderButton();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.publish") }));

    await screen.findByText(/universe/);
    expect(apiBlob).not.toHaveBeenCalled();
  });

  it("합성이 실패하면 그 까닭을 옮긴다", async () => {
    vi.mocked(apiBlob).mockRejectedValue(new ApiError("TTS_SYNTHESIS_FAILED", 503));
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.publish") }));

    expect(await screen.findByRole("alert"))
      .toHaveTextContent(i18n.t("reels.publishError.TTS_SYNTHESIS_FAILED"));
  });

  it("너무 긴 대사는 음성 없이 나간다고 미리 말한다", () => {
    const long = [{ ...SHOTS[0], text: "가".repeat(501) }];
    renderButton(long);
    expect(screen.getByText(i18n.t("reels.voiceTooLong", { count: 1, max: 500 })))
      .toBeInTheDocument();
  });

  it("말이 하나도 없으면 음성 고르개를 두지 않는다", () => {
    renderButton([{ ...SHOTS[0], text: "" }]);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("프레임을 직접 넣는 길", () => {
  /** WebCodecs가 있는 브라우저 흉내 — jsdom에는 없다. */
  function withVideoEncoder(supported: boolean) {
    vi.stubGlobal("VideoEncoder", {
      isConfigSupported: async () => ({ supported }),
    });
  }

  function fastDeps() {
    const added: number[] = [];
    const sounds: unknown[] = [];
    const webCodecsDeps: WebCodecsDeps = {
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
        add: (_c, at) => { added.push(at); },
        addAudio: async (b) => { sounds.push(b); },
        finish: async () => new Blob(["mp4"], { type: "video/mp4" }),
      }),
      idle: async () => {},
    };
    const offlineMixDeps: OfflineMixDeps = {
      createOfflineContext: () => ({
        sampleRate: 48_000,
        decodeAudioData: async () => ({}) as AudioBuffer,
        createBufferSource: () => ({ buffer: null, loop: false, connect: () => {}, start: () => {} }),
        createGain: () => ({ gain: { value: 1 }, connect: () => {} }),
        startRendering: async () =>
          ({ sampleRate: 48_000, numberOfChannels: 2, length: 100 }) as AudioBuffer,
      }),
    };
    return { added, sounds, webCodecsDeps, offlineMixDeps };
  }

  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 }) as Response));
    vi.mocked(apiBlob).mockResolvedValue(
      { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Blob);
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/") ? grant : { content_id: "reel_1", publish_no: 1 });
  });

  it("구울 수 있는 브라우저면 프레임을 직접 넣고 mp4로 올린다", async () => {
    withVideoEncoder(true);
    const { added, webCodecsDeps, offlineMixDeps } = fastDeps();
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PublishReelButton
          work={WORK} shots={SHOTS} byId={new Map()}
          deps={deps()} mixDeps={mixDeps()}
          webCodecsDeps={webCodecsDeps} offlineMixDeps={offlineMixDeps}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.publish") }));

    await screen.findByText(/universe/);
    // 5초짜리 샷 하나 = 150프레임. 실시간이라면 5초를 기다렸어야 한다.
    expect(added).toHaveLength(150);

    const publishCall = vi.mocked(api).mock.calls.find(([p]) => p.includes("/publish/reel"));
    const body = JSON.parse(String(publishCall?.[1]?.body));
    expect(body.content_type).toBe("video/mp4");
    expect(body.declared_duration_seconds).toBe(5);
  });

  it("음성을 새 경로에도 싣는다 — 미리 섞어서", async () => {
    withVideoEncoder(true);
    const { sounds, webCodecsDeps, offlineMixDeps } = fastDeps();
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PublishReelButton
          work={WORK} shots={SHOTS} byId={new Map()}
          deps={deps()} mixDeps={mixDeps()}
          webCodecsDeps={webCodecsDeps} offlineMixDeps={offlineMixDeps}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.publish") }));

    await screen.findByText(/universe/);
    expect(sounds).toHaveLength(1);
  });

  it("못 구우면 옛 경로로 간다 — 발행이 막히지 않는다", async () => {
    withVideoEncoder(false);
    const { added, webCodecsDeps, offlineMixDeps } = fastDeps();
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PublishReelButton
          work={WORK} shots={SHOTS} byId={new Map()}
          deps={deps()} mixDeps={mixDeps()}
          webCodecsDeps={webCodecsDeps} offlineMixDeps={offlineMixDeps}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: i18n.t("reels.publish") }));

    await screen.findByText(/universe/);
    expect(added).toHaveLength(0);
  });
});
