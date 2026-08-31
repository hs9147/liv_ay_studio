// 프레임을 직접 넣는 길 — 몇 번째 프레임에 무엇을 언제로 넣는가.
//
// 여기가 틀리면 **길이가 틀리고, 길이는 서버가 재지 않는다**(업로드 스키마 §4).
// 그래서 검사는 파일이 아니라 타임스탬프와 프레임 수를 본다.
import { describe, expect, it, vi } from "vitest";

import { FPS } from "./encodeReel";
import {
  AUDIO_CHUNK_FRAMES,
  FRAME_US,
  KEYFRAME_EVERY,
  MAX_QUEUE,
  audioChunks,
  encodeShotsToMp4,
  framesOf,
} from "./encodeWebCodecs";
import { Shot } from "./shots";

function shot(over: Partial<Shot> = {}): Shot {
  return {
    shot_id: "s1", cut_id: null, background: null, characters: [],
    camera: "still", seconds: 1, speaker: null, text: "", ...over,
  };
}

/** 넣은 것을 받아 적는 가짜 인코더. 큐 길이를 시험이 조종한다. */
function fakeSink(queue: () => number = () => 0) {
  const added: { at: number; keyFrame: boolean }[] = [];
  const audios: AudioBuffer[] = [];
  return {
    added,
    audios,
    sink: {
      queued: queue,
      add: (_c: HTMLCanvasElement, at: number, keyFrame: boolean) => { added.push({ at, keyFrame }); },
      addAudio: async (buffer: AudioBuffer) => { audios.push(buffer); },
      finish: async () => new Blob(["mp4"], { type: "video/mp4" }),
    },
  };
}

function fakeDeps(sink: ReturnType<typeof fakeSink>["sink"]) {
  const idles = { count: 0 };
  const drawn: number[] = [];
  const sinkArgs: unknown[] = [];
  return {
    idles,
    drawn,
    sinkArgs,
    deps: {
      createCanvas: () => ({
        getContext: () => ({
          fillRect: () => {}, drawImage: () => {}, fillText: () => {},
          save: () => {}, restore: () => {},
          translate: () => {}, scale: (s: number) => drawn.push(s),
          measureText: (t: string) => ({ width: t.length * 20 }),
          fillStyle: "", font: "", textAlign: "start",
        }),
      }) as unknown as HTMLCanvasElement,
      createSink: async (...args: unknown[]) => { sinkArgs.push(args); return sink; },
      idle: async () => { idles.count++; },
    },
  };
}

const noImages = async () => ({ actors: new Map() });

describe("프레임 수", () => {
  it("샷 길이 × 초당 장수", () => {
    expect(framesOf(shot({ seconds: 2 }))).toBe(FPS * 2);
    expect(framesOf(shot({ seconds: 0.5 }))).toBe(FPS / 2);
  });

  it("0초짜리도 한 장은 나온다 — 없느니만 못하다", () => {
    expect(framesOf(shot({ seconds: 0 }))).toBe(1);
  });
});

describe("굽기", () => {
  it("타임스탬프가 한 프레임 간격으로 고르게 간다", async () => {
    const { sink, added } = fakeSink();
    const { deps } = fakeDeps(sink);
    await encodeShotsToMp4([shot({ seconds: 1 })], noImages, deps);

    expect(added).toHaveLength(FPS);
    expect(added[0].at).toBe(0);
    expect(added[1].at).toBe(Math.round(FRAME_US));
    expect(added.at(-1)!.at).toBe(Math.round((FPS - 1) * FRAME_US));
  });

  it("샷이 이어져도 타임스탬프는 이어진다 — 샷마다 0으로 돌아가지 않는다", async () => {
    const { sink, added } = fakeSink();
    const { deps } = fakeDeps(sink);
    await encodeShotsToMp4(
      [shot({ shot_id: "a", seconds: 1 }), shot({ shot_id: "b", seconds: 1 })], noImages, deps);

    expect(added).toHaveLength(FPS * 2);
    expect(added.map((a) => a.at)).toEqual([...added.map((a) => a.at)].sort((x, y) => x - y));
    expect(new Set(added.map((a) => a.at)).size).toBe(FPS * 2);
  });

  it("길이는 잰 값이 아니라 만든 값이다", async () => {
    const { sink } = fakeSink();
    const { deps } = fakeDeps(sink);
    const out = await encodeShotsToMp4(
      [shot({ shot_id: "a", seconds: 2 }), shot({ shot_id: "b", seconds: 3 })], noImages, deps);

    expect(out.frames).toBe(FPS * 5);
    expect(out.durationSeconds).toBe(5);
    expect(out.contentType).toBe("video/mp4");
  });

  it("키프레임을 주기로 넣는다 — 첫 장은 반드시", async () => {
    const { sink, added } = fakeSink();
    const { deps } = fakeDeps(sink);
    await encodeShotsToMp4([shot({ seconds: 5 })], noImages, deps);   // 150장

    expect(added[0].keyFrame).toBe(true);
    const keys = added.map((a, i) => (a.keyFrame ? i : -1)).filter((i) => i >= 0);
    expect(keys).toEqual([0, KEYFRAME_EVERY, KEYFRAME_EVERY * 2]);
  });

  it("큐가 밀리면 공급을 멈춘다 — 안 멈추면 메모리가 튄다", async () => {
    // 처음 몇 번은 큐가 찬 것으로 답하고, 그다음부터 비운다.
    let full = 3;
    const { sink } = fakeSink(() => (full-- > 0 ? MAX_QUEUE + 1 : 0));
    const { deps, idles } = fakeDeps(sink);
    await encodeShotsToMp4([shot({ seconds: 1 })], noImages, deps);

    expect(idles.count).toBe(3);
  });

  it("그림은 첫 프레임 전에 다 받고, 같은 샷을 두 번 받지 않는다", async () => {
    const { sink } = fakeSink();
    const { deps } = fakeDeps(sink);
    const loads: string[] = [];
    await encodeShotsToMp4(
      [shot({ shot_id: "a" }), shot({ shot_id: "a" }), shot({ shot_id: "b" })],
      async (s) => { loads.push(s.shot_id); return { actors: new Map() }; },
      deps,
    );
    expect(loads).toEqual(["a", "b"]);
  });

  it("한 장짜리 샷은 카메라를 끝난 자리에서 그린다", async () => {
    // 0으로 두면 줌인이 시작만 하고 만다.
    const { sink } = fakeSink();
    const { deps, drawn } = fakeDeps(sink);
    await encodeShotsToMp4([shot({ seconds: 0, camera: "zoom_in" })], noImages, deps);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toBeGreaterThan(1);   // 확대가 끝까지 간 값
  });

  it("샷이 없으면 굽지 않는다", async () => {
    const { sink } = fakeSink();
    const { deps } = fakeDeps(sink);
    await expect(encodeShotsToMp4([], noImages, deps)).rejects.toThrow("EMPTY");
  });

  it("싱크를 못 만들면 조용히 넘어가지 않는다", async () => {
    const { deps } = fakeDeps(fakeSink().sink);
    deps.createSink = vi.fn(async () => { throw new Error("UNSUPPORTED"); });
    await expect(encodeShotsToMp4([shot()], noImages, deps)).rejects.toThrow("UNSUPPORTED");
  });
});

describe("소리 조각내기", () => {
  it("전부 덮고, 마지막은 남는 만큼이다", () => {
    // 채워 넣으면 영상 끝에 없는 소리가 붙는다.
    const chunks = audioChunks(AUDIO_CHUNK_FRAMES * 2 + 100, 48_000);
    expect(chunks).toHaveLength(3);
    expect(chunks.at(-1)!.frames).toBe(100);
    expect(chunks.reduce((n, c) => n + c.frames, 0)).toBe(AUDIO_CHUNK_FRAMES * 2 + 100);
  });

  it("시각이 표본 위치에서 나온다", () => {
    const [first, second] = audioChunks(AUDIO_CHUNK_FRAMES * 2, 48_000);
    expect(first.timestampUs).toBe(0);
    expect(second.timestampUs).toBe(Math.round((AUDIO_CHUNK_FRAMES / 48_000) * 1_000_000));
  });

  it("소리가 없으면 조각도 없다", () => {
    expect(audioChunks(0, 48_000)).toEqual([]);
  });
});

describe("소리 얹기", () => {
  const buffer = { sampleRate: 48_000, numberOfChannels: 2, length: 4800 } as AudioBuffer;

  it("소리가 있으면 먹서에 규격을 미리 말한다", async () => {
    const { sink, audios } = fakeSink();
    const { deps, sinkArgs } = fakeDeps(sink);
    await encodeShotsToMp4([shot()], noImages, deps, buffer);

    expect((sinkArgs[0] as unknown[])[3]).toEqual({ sampleRate: 48_000, numberOfChannels: 2 });
    expect(audios).toEqual([buffer]);
  });

  it("소리가 없으면 트랙을 열지 않는다", async () => {
    const { sink, audios } = fakeSink();
    const { deps, sinkArgs } = fakeDeps(sink);
    await encodeShotsToMp4([shot()], noImages, deps);

    expect((sinkArgs[0] as unknown[])[3]).toBeUndefined();
    expect(audios).toEqual([]);
  });
});
