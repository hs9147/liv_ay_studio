// 굽기 → 올리기 순서가 지켜지는가, 그리고 실패가 조용히 지나가지 않는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import { StudioNode } from "../nodes/useNodes";
import { Cut } from "./cuts";
import { RenderDeps } from "./renderPage";
import { imagesForCut, usePublishComic } from "./usePublishComic";

const CUTS: Cut[] = [
  { cut_id: "cut_1", background: null, characters: [], bubbles: [] },
  { cut_id: "cut_2", background: null, characters: [], bubbles: [] },
];

/** 장마다 다른 바이트를 굽는다 — 어느 장이 어디로 올라갔는지 보려면 구분이 되어야 한다. */
function numberedDeps(): RenderDeps {
  let page = 0;
  const d = deps();
  d.createCanvas = () => {
    // 크기로 구분한다 — jsdom의 Blob에는 text()가 없다.
    const body = "x".repeat(++page);
    return {
      getContext: () => ({
        save: () => {}, restore: () => {}, beginPath: () => {}, rect: () => {},
        clip: () => {}, fillRect: () => {}, drawImage: () => {}, fillText: () => {},
        measureText: (t: string) => ({ width: t.length * 10 }),
        fillStyle: "", font: "", textAlign: "start",
      }),
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob([body], { type: "image/webp" })),
    } as unknown as HTMLCanvasElement;
  };
  return d;
}

function deps(): RenderDeps {
  return {
    createCanvas: () => ({
      getContext: () => ({
        save: () => {}, restore: () => {}, beginPath: () => {}, rect: () => {},
        clip: () => {}, fillRect: () => {}, drawImage: () => {}, fillText: () => {},
        measureText: (s: string) => ({ width: s.length * 10 }),
        fillStyle: "", font: "", textAlign: "start",
      }),
      toBlob: (cb: (b: Blob | null) => void) =>
        cb(new Blob(["0123456789"], { type: "image/webp" })),
    }) as unknown as HTMLCanvasElement,
    loadImage: vi.fn(async () => undefined),
  };
}

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

function grantFor(count: number) {
  return {
    session: "sess1",
    content_type: "image/webp",
    expires_in_seconds: 900,
    items: Array.from({ length: count }, (_, i) => ({
      page_no: i + 1, path: `comics/u/w/sess1/p${i + 1}.webp`,
      url: `https://signed.example/p${i + 1}`, bytes: 10,
    })),
  };
}

describe("웹툰 발행", () => {
  let puts: { url: string; headers: Record<string, string>; body: Blob }[];

  beforeEach(() => {
    vi.restoreAllMocks();
    puts = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      puts.push({ url, headers: init.headers as Record<string, string>, body: init.body as Blob });
      return { ok: true, status: 200 } as Response;
    }));
  });

  /** 자리 요청에는 grant를, 발행에는 발행 결과를 돌려준다. */
  function server(count: number) {
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/comic-pages")
        ? grantFor(count)
        : { content_id: "comic_1", publish_no: 1, page_count: count });
  }

  it("장수만큼 자리를 청하고 그만큼 올린다", async () => {
    server(2);
    const { result } = renderHook(() => usePublishComic(deps()), { wrapper });

    result.current.mutate({ workNodeId: "nd_w", cuts: CUTS, layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [, init] = vi.mocked(api).mock.calls[0];
    expect(JSON.parse(String(init?.body)).sizes).toEqual([10, 10]);
    expect(puts).toHaveLength(2);
  });

  it("장은 page_no로 짝짓는다 — 응답 순서를 믿지 않는다", async () => {
    // 배열 순서를 장 번호로 가정하면, 서버가 순서를 바꿔 돌려주는 날 장이 뒤섞인
    // 웹툰이 조용히 발행된다.
    const reversed = grantFor(2);
    reversed.items.reverse();
    vi.mocked(api).mockImplementation(async (path: string) =>
      path.includes("/uploads/comic-pages")
        ? reversed
        : { content_id: "comic_1", publish_no: 1, page_count: 2 });

    const { result } = renderHook(() => usePublishComic(numberedDeps()), { wrapper });
    result.current.mutate({ workNodeId: "nd_w", cuts: CUTS, layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const sent = new Map(puts.map((p) => [p.url, p.body.size]));
    expect(sent.get("https://signed.example/p1")).toBe(1);   // 1장
    expect(sent.get("https://signed.example/p2")).toBe(2);   // 2장
  });

  it("올린 자리를 발행에 그대로 넘긴다", async () => {
    // 세션이 어긋나면 서버는 올라온 페이지를 못 찾는다.
    server(2);
    const { result } = renderHook(() => usePublishComic(deps()), { wrapper });
    result.current.mutate({ workNodeId: "nd_w", cuts: CUTS, layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const publishCall = vi.mocked(api).mock.calls.find(([p]) => p.includes("/publish/comic"));
    expect(JSON.parse(String(publishCall?.[1]?.body)))
      .toEqual({ session: "sess1", page_count: 2 });
    expect(result.current.data).toEqual({ content_id: "comic_1", publish_no: 1, page_count: 2 });
  });

  it("올리다 실패하면 발행까지 가지 않는다", async () => {
    server(1);
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403 }) as Response));
    const { result } = renderHook(() => usePublishComic(deps()), { wrapper });
    result.current.mutate({ workNodeId: "nd_w", cuts: [CUTS[0]], layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(vi.mocked(api).mock.calls.some(([p]) => p.includes("/publish/comic"))).toBe(false);
  });

  it("서명이 요구하는 헤더를 그대로 실어 보낸다", async () => {
    // 빠뜨리면 GCS가 403으로 돌려보낸다 — 서명에 박힌 값이라 바꿀 수도 없다.
    vi.mocked(api).mockResolvedValue(grantFor(1));
    const { result } = renderHook(() => usePublishComic(deps()), { wrapper });
    result.current.mutate({ workNodeId: "nd_w", cuts: [CUTS[0]], layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(puts[0].headers["Content-Type"]).toBe("image/webp");
    expect(puts[0].headers["x-goog-content-length-range"]).toBe("10,10");
  });

  it("업로드가 거절되면 성공으로 넘어가지 않는다", async () => {
    vi.mocked(api).mockResolvedValue(grantFor(1));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403 }) as Response));
    const { result } = renderHook(() => usePublishComic(deps()), { wrapper });
    result.current.mutate({ workNodeId: "nd_w", cuts: [CUTS[0]], layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it("컷이 없으면 자리를 청하지도 않는다", async () => {
    vi.mocked(api).mockResolvedValue(grantFor(0));
    const { result } = renderHook(() => usePublishComic(deps()), { wrapper });
    result.current.mutate({ workNodeId: "nd_w", cuts: [], layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api).not.toHaveBeenCalled();
  });

  it("장수가 규격을 넘으면 굽기도 전에 멈춘다", async () => {
    // 서버도 같은 값으로 거절하지만 그 거절은 다 구운 뒤에 온다 — 백 장을 굽는
    // 시간과 메모리를 버리고 나서.
    const many: Cut[] = Array.from({ length: 201 }, (_, i) => ({
      cut_id: `cut_${i}`, background: null, characters: [], bubbles: [],
    }));
    const canvas = vi.fn();
    const { result } = renderHook(() => usePublishComic({ ...deps(), createCanvas: canvas }), {
      wrapper,
    });
    result.current.mutate({ workNodeId: "nd_w", cuts: many, layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(canvas).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
  });

  it("어디까지 왔는지 알린다", async () => {
    // 굽기가 길어서 진행을 안 말하면 멈춘 것처럼 보인다.
    vi.mocked(api).mockResolvedValue(grantFor(1));
    const phases: string[] = [];
    const { result } = renderHook(
      () => usePublishComic(deps(), (p) => phases.push(p)), { wrapper });
    result.current.mutate({ workNodeId: "nd_w", cuts: [CUTS[0]], layout: "webtoon", byId: new Map() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(phases).toEqual(["rendering", "uploading", "publishing"]);
  });
});

describe("컷이 쓰는 그림 모으기", () => {
  const asset = (id: string, url: string): StudioNode => ({
    node_id: id, type: "asset", owner_uid: "u", version: 1, order: 0,
    updated_at: "", gcs_url: url,
  });

  it("배경과 인물 그림을 찾아온다", async () => {
    const byId = new Map<string, StudioNode>([
      ["nd_bg", asset("nd_bg", "https://x/bg.webp")],
      ["nd_face", asset("nd_face", "https://x/face.webp")],
      ["nd_c", { node_id: "nd_c", type: "character", owner_uid: "u", version: 1, order: 0,
                 updated_at: "", static: { name: "리나", base_image: "nd_face" } }],
    ]);
    const seen: string[] = [];
    const load = vi.fn(async (url: string) => { seen.push(url); return {} as CanvasImageSource; });

    const out = await imagesForCut(
      { cut_id: "c", background: "nd_bg", characters: [{ node_id: "nd_c", x: 0.5 }], bubbles: [] },
      byId, load);

    // 받아오는 순서는 정하지 않는다 — 무엇을 받아오는가만 요구사항이다.
    expect(seen.sort()).toEqual(["https://x/bg.webp", "https://x/face.webp"]);
    expect(out.actors.get("nd_c")?.name).toBe("리나");
    expect(out.background).toBeDefined();
  });

  it("그림이 없는 인물도 이름은 남긴다", async () => {
    const byId = new Map<string, StudioNode>([
      ["nd_c", { node_id: "nd_c", type: "character", owner_uid: "u", version: 1, order: 0,
                 updated_at: "", static: { name: "세라" } }],
    ]);
    const out = await imagesForCut(
      { cut_id: "c", background: null, characters: [{ node_id: "nd_c", x: 0.5 }], bubbles: [] },
      byId, vi.fn(async () => undefined));
    expect(out.actors.get("nd_c")).toEqual({ image: undefined, name: "세라" });
  });
});
