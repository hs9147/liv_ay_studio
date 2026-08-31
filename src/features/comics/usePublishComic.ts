// 웹툰 발행 — 브라우저가 굽고, 올리고, 서버에 알린다 (업로드 스키마 v1 §2).
//
// 세 걸음이 한 동작이다. 중간에서 끊기면 올라간 객체는 남지만 발행 문서는 서지 않는다 —
// 고아 객체 청소는 아직 정해지지 않았다(스키마 U-3). 그래서 여기서는 **적어도 화면이
// 어디서 멈췄는지는 말한다.**
import { useMutation } from "@tanstack/react-query";

import { ApiError, api } from "../../shared/api/client";
import { characterImage } from "./ComicsPreview";
import { StudioNode } from "../nodes/useNodes";
import { ComicLayout, Cut } from "./cuts";
import { pagesOf } from "./panels";
import { CutImages, RenderDeps, renderPages } from "./renderPage";

export interface GrantItem {
  page_no: number;
  path: string;
  url: string;
  bytes: number;
}

export interface Grant {
  session: string;
  content_type: string;
  expires_in_seconds: number;
  items: GrantItem[];
}

/** 업로드 스키마 v1 §4가 받는 장수. 서버도 같은 값으로 거절하는데(`grant_comic_pages`),
 *  그 거절은 **다 구운 뒤에** 온다 — 백 장을 굽는 시간과 메모리를 버리고 나서. */
const PAGES_MAX = 200;

/** 지금 어디까지 왔는가 — 굽기는 길어서 진행을 말하지 않으면 멈춘 것처럼 보인다. */
export type PublishPhase = "rendering" | "uploading" | "publishing";

function assetUrl(nodeId: string | null | undefined, byId: Map<string, StudioNode>): string {
  const asset = nodeId ? byId.get(nodeId) : undefined;
  return typeof asset?.gcs_url === "string" ? asset.gcs_url : "";
}

/** 컷이 쓰는 그림들을 모은다. 미리보기와 같은 자리에서 같은 규칙으로 고른다. */
export function imagesForCut(
  cut: Cut,
  byId: Map<string, StudioNode>,
  loadImage: RenderDeps["loadImage"],
): Promise<CutImages> {
  return (async () => {
    const backgroundUrl = assetUrl(cut.background, byId);
    const actors = new Map<string, { image?: CanvasImageSource; name: string }>();
    for (const placed of cut.characters) {
      const character = byId.get(placed.node_id);
      const name = (character?.static as { name?: string } | undefined)?.name ?? placed.node_id;
      // 미리보기와 **같은 자리에서 같은 규칙으로** 고른다(이관해 온 URL까지).
      const url = characterImage(character, byId);
      actors.set(placed.node_id, {
        image: url ? await loadImage(url) : undefined,
        name,
      });
    }
    return {
      background: backgroundUrl ? await loadImage(backgroundUrl) : undefined,
      actors,
    };
  })();
}

/** 브라우저 기본 구현 — 테스트는 이걸 쓰지 않는다. */
export const browserDeps: RenderDeps = {
  createCanvas: (width, height) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  },
  loadImage: (url) =>
    new Promise((resolve) => {
      if (!url) return resolve(undefined);
      const img = new Image();
      // 이게 없으면 캔버스가 오염되어 굽는 순간 예외가 난다(버킷 CORS도 함께 필요).
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      // 그림 하나 때문에 발행 전체를 멈추지 않는다 — 그 자리는 비워 그린다.
      img.onerror = () => resolve(undefined);
      img.src = url;
    }),
};

export interface PublishComicInput {
  workNodeId: string;
  cuts: Cut[];
  layout: ComicLayout;
  byId: Map<string, StudioNode>;
}

export function usePublishComic(
  deps: RenderDeps = browserDeps,
  onPhase?: (phase: PublishPhase) => void,
) {
  return useMutation({
    mutationFn: async ({ workNodeId, cuts, layout, byId }: PublishComicInput) => {
      // 굽기 전에 장수부터 본다. 총 바이트는 WebP 인코딩 결과라 여기서 알 수 없고,
      // 그건 서버가 거절한다 — 미리 알 수 있는 것만 미리 막는다.
      const pageCount = pagesOf(cuts, layout).length;
      if (pageCount === 0 || pageCount > PAGES_MAX) {
        throw new ApiError("UNIVERSE_UPLOAD_COUNT", 0, {
          max_pages: PAGES_MAX,
          given: pageCount,
        });
      }

      onPhase?.("rendering");
      const pages = await renderPages(
        cuts, layout, (cut) => imagesForCut(cut, byId, deps.loadImage), deps);

      // 자리를 먼저 받는다. 서명이 크기를 품으므로 구운 뒤라야 크기를 말할 수 있다.
      const grant = await api<Grant>(
        `/api/v1/studio/nodes/${workNodeId}/uploads/comic-pages`,
        { method: "POST", body: JSON.stringify({ sizes: pages.map((p) => p.size) }) },
      );

      onPhase?.("uploading");
      // 바이트는 서버를 지나지 않는다 — 서명 URL로 GCS에 곧장 간다.
      //
      // 짝은 **`page_no`로** 짓는다. 배열 순서가 곧 장 번호라고 가정하면, 서버가 순서를
      // 바꿔 돌려주는 날 장이 뒤섞인 웹툰이 조용히 발행된다.
      await Promise.all(grant.items.map(async (item) => {
        const page = pages[item.page_no - 1];
        if (!page) throw new Error(`PAGE_${item.page_no}`);
        const res = await fetch(item.url, {
          method: "PUT",
          body: page,
          headers: {
            "Content-Type": grant.content_type,
            "x-goog-content-length-range": `${item.bytes},${item.bytes}`,
          },
        });
        if (!res.ok) throw new Error(`UPLOAD_${res.status}`);
      }));

      onPhase?.("publishing");
      return api<{ content_id: string; publish_no: number; page_count: number }>(
        `/api/v1/studio/nodes/${workNodeId}/publish/comic`,
        {
          method: "POST",
          body: JSON.stringify({ session: grant.session, page_count: grant.items.length }),
        },
      );
    },
  });
}
