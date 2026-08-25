// 영상 굽기 — 어떤 형식을 고르고, 무엇을 그리고, 무엇을 신고값으로 내놓는가.
import { describe, expect, it, vi } from "vitest";

import { Shot } from "./shots";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  containerOf,
  drawShot,
  encodeReel,
  pickType,
} from "./encodeReel";

function shot(over: Partial<Shot> = {}): Shot {
  return {
    shot_id: "s1", cut_id: null, background: null, characters: [],
    camera: "still", seconds: 3, speaker: null, text: "", ...over,
  };
}

function fakeCtx() {
  const calls: { fn: string; args: unknown[] }[] = [];
  const rec = (fn: string) => (...args: unknown[]) => { calls.push({ fn, args }); };
  return {
    calls,
    ctx: {
      fillRect: rec("fillRect"), drawImage: rec("drawImage"), fillText: rec("fillText"),
      fillStyle: "", font: "", textAlign: "start",
    } as unknown as CanvasRenderingContext2D,
  };
}

function fakeDeps(supported: string[]) {
  const started: string[] = [];
  const recorder = {
    ondataavailable: null as ((e: { data: Blob }) => void) | null,
    onstop: null as (() => void) | null,
    start() {
      this.ondataavailable?.({ data: new Blob(["frame"]) });
    },
    stop() { this.onstop?.(); },
  };
  return {
    started,
    deps: {
      createCanvas: () => ({
        getContext: () => fakeCtx().ctx,
        captureStream: () => ({}) as MediaStream,
      }) as unknown as HTMLCanvasElement,
      isTypeSupported: (t: string) => supported.includes(t),
      createRecorder: (_s: MediaStream, type: string) => {
        started.push(type);
        return recorder as unknown as MediaRecorder;
      },
      loadImage: vi.fn(async () => undefined),
      wait: async () => {},   // 실제로 기다리면 시험이 몇 초씩 걸린다
    },
  };
}

const noImages = async () => ({ actors: new Map() });

describe("형식 고르기", () => {
  it("구울 수 있으면 mp4를 고른다", () => {
    expect(pickType((t) => t.startsWith("video/mp4"))).toContain("video/mp4");
  });

  it("mp4를 못 구우면 webm으로 간다", () => {
    // 하나를 고집하면 그 브라우저에서 발행 자체가 막힌다.
    expect(pickType((t) => t.startsWith("video/webm"))).toContain("video/webm");
  });

  it("하나도 못 구우면 그렇다고 말한다", () => {
    expect(pickType(() => false)).toBeNull();
  });

  it("서버에는 코덱 꼬리표를 떼고 말한다", () => {
    // 서버가 받는 것은 컨테이너 이름이다 — 코덱까지 붙으면 타입 검사에서 걸린다.
    expect(containerOf("video/mp4;codecs=avc1")).toBe("video/mp4");
    expect(containerOf("video/webm;codecs=vp9")).toBe("video/webm");
  });
});

describe("샷 그리기", () => {
  it("자막이 있으면 적는다", () => {
    const { ctx, calls } = fakeCtx();
    drawShot(ctx, shot({ text: "안녕" }), { actors: new Map() });
    expect(calls.some((c) => c.fn === "fillText" && c.args[0] === "안녕")).toBe(true);
  });

  it("자막이 없으면 빈 띠를 얹지 않는다", () => {
    const { ctx, calls } = fakeCtx();
    drawShot(ctx, shot({ text: "" }), { actors: new Map() });
    expect(calls.some((c) => c.fn === "fillText")).toBe(false);
  });

  it("배경을 프레임 가득 그린다", () => {
    const { ctx, calls } = fakeCtx();
    const bg = {} as CanvasImageSource;
    drawShot(ctx, shot(), { background: bg, actors: new Map() });
    expect(calls.find((c) => c.fn === "drawImage")?.args)
      .toEqual([bg, 0, 0, FRAME_WIDTH, FRAME_HEIGHT]);
  });
});

describe("영상 굽기", () => {
  it("고른 형식으로 녹화하고 그 형식을 알려 준다", async () => {
    const { deps, started } = fakeDeps(["video/webm"]);
    const out = await encodeReel([shot()], noImages, deps);
    expect(started).toEqual(["video/webm"]);
    expect(out.contentType).toBe("video/webm");
    expect(out.blob.size).toBeGreaterThan(0);
  });

  it("길이는 샷을 더한 값이고, 잰 값이 아니다", async () => {
    const { deps } = fakeDeps(["video/webm"]);
    const out = await encodeReel([shot({ seconds: 3 }), shot({ seconds: 4.5 })], noImages, deps);
    expect(out.declaredDurationSeconds).toBe(7.5);
  });

  it("샷이 없으면 굽지 않는다", async () => {
    const { deps } = fakeDeps(["video/webm"]);
    await expect(encodeReel([], noImages, deps)).rejects.toThrow("EMPTY");
  });

  it("브라우저가 아무 형식도 못 구우면 멈춘다", async () => {
    // 조용히 빈 파일을 올리는 것보다 못 한다고 말하는 쪽이 낫다.
    const { deps } = fakeDeps([]);
    await expect(encodeReel([shot()], noImages, deps)).rejects.toThrow("UNSUPPORTED");
  });
});
