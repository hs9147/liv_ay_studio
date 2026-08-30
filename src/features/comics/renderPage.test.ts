// 페이지 굽기 — 무엇이 한 장이 되고, 그 안에 무엇이 어디 그려지는가.
//
// jsdom에 캔버스는 없다. 그래서 컨텍스트를 가짜로 두고 **부른 순서와 좌표**를 본다 —
// 픽셀을 검사하는 것이 아니라 배치 규칙이 지켜지는지를 검사한다.
import { describe, expect, it, vi } from "vitest";

import { Cut } from "./cuts";
import {
  CUT_HEIGHT,
  COMICS_WIDTH,
  WEBTOON_WIDTH,
  drawCut,
  pageSize,
  renderPages,
  wrapLines,
} from "./renderPage";

function cut(id: string, over: Partial<Cut> = {}): Cut {
  return { cut_id: id, background: null, characters: [], bubbles: [], ...over };
}

/** 부른 것을 다 적어 두는 가짜 2D 컨텍스트. */
function fakeCtx() {
  const calls: { fn: string; args: unknown[] }[] = [];
  const rec = (fn: string) => (...args: unknown[]) => { calls.push({ fn, args }); };
  return {
    calls,
    ctx: {
      save: rec("save"), restore: rec("restore"), beginPath: rec("beginPath"),
      rect: rec("rect"), clip: rec("clip"), fillRect: rec("fillRect"),
      drawImage: rec("drawImage"), fillText: rec("fillText"),
      // 글자 하나를 10px로 친다 — 줄바꿈 규칙만 보면 되므로 실제 폭은 필요 없다.
      measureText: (s: string) => ({ width: s.length * 10 }),
      fillStyle: "", font: "", textAlign: "start",
    } as unknown as CanvasRenderingContext2D,
  };
}

function fakeDeps(blob = new Blob(["x"], { type: "image/webp" })) {
  const sizes: { width: number; height: number }[] = [];
  return {
    sizes,
    deps: {
      createCanvas: (width: number, height: number) => {
        sizes.push({ width, height });
        const { ctx } = fakeCtx();
        return {
          width, height,
          getContext: () => ctx,
          toBlob: (cb: (b: Blob | null) => void) => cb(blob),
        } as unknown as HTMLCanvasElement;
      },
      loadImage: vi.fn(async () => undefined),
    },
  };
}

const noImages = async () => ({ actors: new Map() });

describe("장 크기", () => {
  it("장별 마지막 장이 덜 찼으면 높이도 그만큼이다", () => {
    // 한 줄만 쓰는 장을 두 줄 높이로 구우면 아래가 빈 채로 올라간다.
    expect(pageSize("comics", [cut("a"), cut("b")]).height).toBe(CUT_HEIGHT);
    expect(pageSize("comics", [1, 2, 3, 4].map((n) => cut(`c${n}`))).height).toBe(CUT_HEIGHT * 2);
  });

  it("wide 컷은 한 행을 쓰므로 높이가 그만큼 늘어난다", () => {
    expect(pageSize("comics", [cut("a", { wide: true }), cut("b")]).height).toBe(CUT_HEIGHT * 2);
  });

  it("업로드가 받는 폭 안에 있다", () => {
    // 스키마 v1 §4: 690~1600px.
    for (const w of [WEBTOON_WIDTH, COMICS_WIDTH]) {
      expect(w).toBeGreaterThanOrEqual(690);
      expect(w).toBeLessThanOrEqual(1600);
    }
  });
});

describe("줄바꿈", () => {
  const measure = (s: string) => s.length * 10;

  it("폭을 넘으면 다음 줄로 넘긴다", () => {
    expect(wrapLines("aaa bbb ccc", 70, measure)).toEqual(["aaa bbb", "ccc"]);
  });

  it("한 단어가 폭보다 길어도 버리지 않는다", () => {
    expect(wrapLines("aaaaaaaaaa", 30, measure)).toEqual(["aaaaaaaaaa"]);
  });

  it("빈 글은 빈 목록이다", () => {
    expect(wrapLines("   ", 100, measure)).toEqual([]);
  });
});

describe("컷 그리기", () => {
  const box = { x: 0, y: 0, width: 800, height: 600 };

  it("배경이 없으면 빈 칸이 아니라 판을 남긴다", () => {
    const { ctx, calls } = fakeCtx();
    drawCut(ctx, cut("a"), { actors: new Map() }, box);
    expect(calls.some((c) => c.fn === "fillRect")).toBe(true);
    expect(calls.some((c) => c.fn === "drawImage")).toBe(false);
  });

  it("배경이 있으면 상자에 맞춰 그린다", () => {
    const { ctx, calls } = fakeCtx();
    const bg = {} as CanvasImageSource;
    drawCut(ctx, cut("a", { background: "nd_bg" }), { background: bg, actors: new Map() }, box);
    const drawn = calls.find((c) => c.fn === "drawImage");
    expect(drawn?.args).toEqual([bg, 0, 0, 800, 600]);
  });

  it("구역보다 넓은 그림은 늘리지 않고 잘라 채운다", () => {
    // 늘리면 인물이 찌그러지고, 미리보기(object-fit: cover)와 다른 것이 올라간다.
    const { ctx, calls } = fakeCtx();
    const bg = { naturalWidth: 1600, naturalHeight: 600 } as unknown as CanvasImageSource;
    drawCut(ctx, cut("a", { background: "nd_bg" }), { background: bg, actors: new Map() }, box);
    const [, x, y, w, h] = calls.find((c) => c.fn === "drawImage")!.args as number[];
    // 높이를 맞추고(600→600) 남는 폭은 가운데를 두고 양쪽으로 넘긴다.
    expect(h).toBeCloseTo(600);
    expect(w).toBeCloseTo(1600);
    expect(x).toBeCloseTo((800 - 1600) / 2);
    expect(y).toBeCloseTo(0);
  });

  it("인물을 지정한 가로 위치에 세운다", () => {
    const { ctx, calls } = fakeCtx();
    const actor = {} as CanvasImageSource;
    drawCut(
      ctx,
      cut("a", { characters: [{ node_id: "nd_c", x: 0.5 }] }),
      { actors: new Map([["nd_c", { image: actor, name: "리나" }]]) },
      box,
    );
    const drawn = calls.find((c) => c.fn === "drawImage" && c.args[0] === actor);
    // 가운데(0.5) — 폭 800의 1/3을 차지하므로 왼쪽 끝은 400 - 133
    expect(drawn?.args[1]).toBeCloseTo(400 - 800 / 3 / 2);
  });

  it("그림이 없는 인물은 이름을 세운다", () => {
    const { ctx, calls } = fakeCtx();
    drawCut(
      ctx,
      cut("a", { characters: [{ node_id: "nd_c", x: 0.5 }] }),
      { actors: new Map([["nd_c", { name: "리나" }]]) },
      box,
    );
    expect(calls.some((c) => c.fn === "fillText" && c.args[0] === "리나")).toBe(true);
  });

  it("말풍선 글을 적는다", () => {
    const { ctx, calls } = fakeCtx();
    drawCut(
      ctx,
      cut("a", { bubbles: [{ speaker: null, text: "안녕", kind: "speech" }] }),
      { actors: new Map() },
      box,
    );
    expect(calls.some((c) => c.fn === "fillText" && c.args[0] === "안녕")).toBe(true);
  });

  it("컷 밖으로 넘치지 않게 자른다", () => {
    // 인물 그림이 상자보다 크면 옆 컷을 침범한다 — 장별에서 특히.
    const { ctx, calls } = fakeCtx();
    drawCut(ctx, cut("a"), { actors: new Map() }, box);
    expect(calls.some((c) => c.fn === "clip")).toBe(true);
  });
});

describe("페이지 굽기", () => {
  it("장마다 한 장씩 돌려준다", async () => {
    const { deps } = fakeDeps();
    const blobs = await renderPages([cut("a"), cut("b")], "webtoon", noImages, deps);
    expect(blobs).toHaveLength(2);
  });

  it("웹툰과 장별은 캔버스 크기가 다르다", async () => {
    const { deps: w, sizes: ws } = fakeDeps();
    await renderPages([cut("a")], "webtoon", noImages, w);
    const { deps: c, sizes: cs } = fakeDeps();
    await renderPages([cut("a")], "comics", noImages, c);
    expect(ws[0].width).toBe(WEBTOON_WIDTH);
    expect(cs[0].width).toBe(COMICS_WIDTH);
  });

  it("굽지 못하면 조용히 넘어가지 않는다", async () => {
    const deps = {
      createCanvas: () => ({
        getContext: () => fakeCtx().ctx,
        toBlob: (cb: (b: Blob | null) => void) => cb(null),
      }) as unknown as HTMLCanvasElement,
      loadImage: vi.fn(async () => undefined),
    };
    await expect(renderPages([cut("a")], "webtoon", noImages, deps)).rejects.toThrow();
  });

  it("컷이 없으면 장도 없다", async () => {
    const { deps } = fakeDeps();
    expect(await renderPages([], "webtoon", noImages, deps)).toEqual([]);
  });
});
