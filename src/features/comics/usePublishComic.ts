// 웹툰 발행 — 브라우저가 굽고, 올리고, 서버에 알린다 (업로드 스키마 v1 §2).
//
// 세 걸음이 한 동작이다. 중간에서 끊기면 올라간 객체는 남지만 발행 문서는 서지 않는다 —
// 고아 객체 청소는 아직 정해지지 않았다(스키마 U-3). 그래서 여기서는 **적어도 화면이
// 어디서 멈췄는지는 말한다.**
import { useMutation } from "@tanstack/react-query";

import { api } from "../../shared/api/client";
import { StudioNode } from "../nodes/useNodes";
import { ComicLayout, Cut } from "./cuts";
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
      const ref = (character?.static as { base_image?: string } | undefined)?.base_image;
      actors.set(placed.node_id, {
        image: ref ? await loadImage(assetUrl(ref, byId)) : undefined,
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
      onPhase?.("rendering");
      const pages = await renderPages(
        cuts, layout, (cut) => imagesForCut(cut, byId, deps.loadImage), deps);
      if (pages.length === 0) throw new Error("EMPTY");

      // 자리를 먼저 받는다. 서명이 크기를 품으므로 구운 뒤라야 크기를 말할 수 있다.
      const grant = await api<Grant>(
        `/api/v1/studio/nodes/${workNodeId}/uploads/comic-pages`,
        { method: "POST", body: JSON.stringify({ sizes: pages.map((p) => p.size) }) },
      );

      onPhase?.("uploading");
      // 바이트는 서버를 지나지 않는다 — 서명 URL로 GCS에 곧장 간다.
      await Promise.all(grant.items.map(async (item, i) => {
        const res = await fetch(item.url, {
          method: "PUT",
          body: pages[i],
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
