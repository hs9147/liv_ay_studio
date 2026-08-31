// 영상 굽기 — 어떤 형식을 고르고, 무엇을 그리고, 무엇을 신고값으로 내놓는가.
import { describe, expect, it, vi } from "vitest";

import { Shot } from "./shots";
import {
  FPS,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  cameraTransform,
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
      save: rec("save"), restore: rec("restore"),
      translate: rec("translate"), scale: rec("scale"),
      // 글자 하나를 20px로 친다 — 줄바꿈 규칙만 보면 되므로 실제 폭은 필요 없다.
      measureText: (t: string) => ({ width: t.length * 20 }),
      fillStyle: "", font: "", textAlign: "start",
    } as unknown as CanvasRenderingContext2D,
  };
}

function fakeDeps(supported: string[], hidden: () => boolean = () => false) {
  const started: string[] = [];
  // 가상 시계 — 기다린 만큼 시간이 간다. 실제로 기다리면 시험이 몇 초씩 걸리고,
  // 시계가 멈춰 있으면 프레임 루프가 끝나지 않는다.
  let clock = 0;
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
      createCanvas: () => ({ getContext: () => fakeCtx().ctx }) as unknown as HTMLCanvasElement,
      captureStream: () => ({}) as MediaStream,
      isTypeSupported: (t: string) => supported.includes(t),
      createRecorder: (_s: MediaStream, type: string) => {
        started.push(type);
        return recorder as unknown as MediaRecorder;
      },
      loadImage: vi.fn(async () => undefined),
      isHidden: hidden,
      now: () => clock,
      wait: async (ms: number) => { clock += ms; },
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

describe("카메라", () => {
  it("정지는 아무것도 하지 않는다", () => {
    expect(cameraTransform("still", 0.5)).toEqual({ scale: 1, dx: 0 });
  });

  it("줌인은 커지고 줌아웃은 작아진다 — 서로 반대다", () => {
    const inStart = cameraTransform("zoom_in", 0);
    const inEnd = cameraTransform("zoom_in", 1);
    const outStart = cameraTransform("zoom_out", 0);
    const outEnd = cameraTransform("zoom_out", 1);

    expect(inEnd.scale).toBeGreaterThan(inStart.scale);
    expect(outEnd.scale).toBeLessThan(outStart.scale);
    expect(inStart.scale).toBeCloseTo(outEnd.scale);   // 같은 자리에서 시작하고 끝난다
  });

  it("팬은 좌우가 반대로 흐른다", () => {
    const left = cameraTransform("pan_left", 1).dx - cameraTransform("pan_left", 0).dx;
    const right = cameraTransform("pan_right", 1).dx - cameraTransform("pan_right", 0).dx;
    expect(left).toBeGreaterThan(0);      // 카메라가 왼쪽 → 내용은 오른쪽
    expect(right).toBeCloseTo(-left);
  });

  it("팬은 가장자리에 빈 자리를 남기지 않는다", () => {
    // 미는 폭만큼은 확대해 둬야 프레임 밖이 안으로 들어오지 않는다.
    for (const p of [0, 0.5, 1]) {
      const { scale, dx } = cameraTransform("pan_left", p);
      expect((scale - 1) / 2).toBeGreaterThanOrEqual(Math.abs(dx));
    }
  });

  it("진행도가 범위를 벗어나도 끝 값에서 멈춘다", () => {
    expect(cameraTransform("zoom_in", 2)).toEqual(cameraTransform("zoom_in", 1));
    expect(cameraTransform("zoom_in", -1)).toEqual(cameraTransform("zoom_in", 0));
  });

  it("카메라는 배경·인물에 걸고 자막에는 걸지 않는다", () => {
    // 자막까지 따라 움직이면 읽는 중에 글자가 흔들린다.
    const { ctx, calls } = fakeCtx();
    drawShot(ctx, shot({ camera: "zoom_in", text: "안녕" }), { actors: new Map() }, 1);
    const restore = calls.findIndex((c) => c.fn === "restore");
    const subtitle = calls.findIndex((c) => c.fn === "fillText");
    expect(restore).toBeGreaterThan(-1);
    expect(subtitle).toBeGreaterThan(restore);   // 자막은 변환 밖에서 그린다
  });

  it("정지 샷도 같은 자리에서 그린다 — 확대 1, 이동 0", () => {
    const { ctx, calls } = fakeCtx();
    drawShot(ctx, shot({ camera: "still" }), { actors: new Map() }, 0.5);
    expect(calls.find((c) => c.fn === "scale")?.args).toEqual([1, 1]);
  });
});

describe("프레임 루프", () => {
  it("그림은 녹화가 시작되기 전에 다 받는다", async () => {
    // 샷마다 받으면 그 기다림이 녹화 안에 들어가 파일이 신고값보다 길어진다.
    const { deps, started } = fakeDeps(["video/mp4"]);
    const order: string[] = [];
    const recorderMade = () => order.push("record");
    const inner = deps.createRecorder;
    deps.createRecorder = (stream, type) => { recorderMade(); return inner(stream, type); };

    await encodeReel([shot({ shot_id: "a" }), shot({ shot_id: "b" })], async () => {
      order.push("load");
      return { actors: new Map() };
    }, deps);

    expect(order).toEqual(["load", "load", "record"]);
    expect(started).toHaveLength(1);
  });

  it("같은 샷 그림을 두 번 받지 않는다", async () => {
    const { deps } = fakeDeps(["video/mp4"]);
    let loads = 0;
    await encodeReel([shot({ shot_id: "a" }), shot({ shot_id: "a" })], async () => {
      loads++;
      return { actors: new Map() };
    }, deps);
    expect(loads).toBe(1);
  });

  it("벽시계로 길이를 지킨다 — 프레임을 세지 않는다", async () => {
    // 느린 기기에서 프레임을 세면 그린 것과 녹화된 것의 길이가 어긋난다.
    const { deps } = fakeDeps(["video/mp4"]);
    const seconds = 2;
    const reel = await encodeReel([shot({ seconds })], noImages, deps);
    expect(reel.declaredDurationSeconds).toBe(seconds);
  });

  it("시계가 멈춰 있어도 끝난다", async () => {
    // 폭주 막이가 없으면 여기서 시험이 영원히 돈다.
    const { deps } = fakeDeps(["video/mp4"]);
    deps.now = () => 0;
    deps.wait = async () => {};
    const reel = await encodeReel([shot({ seconds: 1 })], noImages, deps);
    expect(reel.declaredDurationSeconds).toBe(1);
  });

  it("프레임 간격이 초당 FPS장을 넘지 않는다", async () => {
    const waits: number[] = [];
    const { deps } = fakeDeps(["video/mp4"]);
    const inner = deps.wait;
    deps.wait = async (ms: number) => { waits.push(ms); await inner(ms); };
    await encodeReel([shot({ seconds: 1 })], noImages, deps);
    expect(Math.max(...waits)).toBeLessThanOrEqual(1000 / FPS);
  });
});
