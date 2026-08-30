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
      // 글자 하나를 20px로 친다 — 줄바꿈 규칙만 보면 되므로 실제 폭은 필요 없다.
      measureText: (t: string) => ({ width: t.length * 20 }),
      fillStyle: "", font: "", textAlign: "start",
    } as unknown as CanvasRenderingContext2D,
  };
}

function fakeDeps(supported: string[], hidden: () => boolean = () => false) {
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
      isHidden: hidden,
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

  it("배경을 늘리지 않고 잘라 채운다 — 웹툰과 같은 규칙", () => {
    const { ctx, calls } = fakeCtx();
    // 가로로 넓은 그림을 9:16 프레임에 — 늘리면 인물이 찌그러진다.
    const wide = { naturalWidth: 1600, naturalHeight: 900 } as unknown as CanvasImageSource;
    drawShot(ctx, shot(), { background: wide, actors: new Map() });
    const [, x, y, w, h] = calls.find((c) => c.fn === "drawImage")!.args as number[];
    expect(h).toBeCloseTo(FRAME_HEIGHT);                 // 세로를 채우고
    expect(w).toBeCloseTo(FRAME_HEIGHT * 1600 / 900);    // 남는 폭은 잘라 낸다
    expect(x).toBeCloseTo((FRAME_WIDTH - w) / 2);
    expect(y).toBeCloseTo(0);
  });

  it("긴 자막을 접는다 — 프레임 밖으로 내보내지 않는다", () => {
    const { ctx, calls } = fakeCtx();
    // 글자당 20px · 좌우 여백 40px → 한 줄에 32자. 그보다 길면 접혀야 한다.
    drawShot(ctx, shot({ text: "가 나 다 라 마 바 사 아 자 차 카 타 파 하 거 너 더 러" }), 
      { actors: new Map() });
    const drawn = calls.filter((c) => c.fn === "fillText");
    expect(drawn.length).toBeGreaterThan(1);
    for (const call of drawn) {
      expect((call.args[0] as string).length * 20).toBeLessThanOrEqual(FRAME_WIDTH - 80);
    }
  });

  it("자막이 늘어도 아래가 고정이다 — 읽는 눈이 따라다니지 않게", () => {
    const one = fakeCtx();
    drawShot(one.ctx, shot({ text: "한 줄" }), { actors: new Map() });
    const two = fakeCtx();
    drawShot(two.ctx, shot({ text: "가 나 다 라 마 바 사 아 자 차 카 타 파 하 거 너 더 러" }),
      { actors: new Map() });

    const lastY = (c: typeof one) =>
      (c.calls.filter((x) => x.fn === "fillText").at(-1)!.args[2] as number);
    expect(lastY(two)).toBeCloseTo(lastY(one));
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

  it("탭이 숨으면 녹화를 버리고 그렇다고 말한다", async () => {
    // 숨은 탭에서 나온 파일은 얼어붙어 있을 수 있고, 서버는 그것을 못 잡는다.
    const { deps } = fakeDeps(["video/mp4"], () => true);
    await expect(encodeReel([shot()], noImages, deps)).rejects.toThrow("HIDDEN");
  });

  it("숨은 채로 시작하면 아예 굽지 않는다", async () => {
    const { deps, started } = fakeDeps(["video/mp4"], () => true);
    await expect(encodeReel([shot()], noImages, deps)).rejects.toThrow("HIDDEN");
    expect(started).toEqual([]);   // 녹화기를 만들지도 않는다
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
