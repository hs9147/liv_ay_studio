// 쇼츠 발행 — 브라우저가 굽고, 올리고, 서버에 알린다. 웹툰과 같은 세 걸음이고
// 산출물이 파일 하나일 뿐이다(업로드 스키마 v1 §2).
import { useMutation } from "@tanstack/react-query";

import { api } from "../../shared/api/client";
import { browserDeps as comicBrowserDeps } from "../comics/usePublishComic";
import { StudioNode } from "../nodes/useNodes";
import { EncodeDeps, ShotImages, encodeReel } from "./encodeReel";
import { Shot } from "./shots";

export type PublishPhase = "encoding" | "uploading" | "publishing";

interface Grant {
  session: string;
  content_type: string;
  item: { path: string; url: string; bytes: number };
}

function assetUrl(nodeId: string | null | undefined, byId: Map<string, StudioNode>): string {
  const asset = nodeId ? byId.get(nodeId) : undefined;
  return typeof asset?.gcs_url === "string" ? asset.gcs_url : "";
}

/** 샷이 쓰는 그림들. 컷과 같은 자리에서 같은 규칙으로 고른다. */
export async function imagesForShot(
  shot: Shot,
  byId: Map<string, StudioNode>,
  loadImage: EncodeDeps["loadImage"],
): Promise<ShotImages> {
  const actors = new Map<string, { image?: CanvasImageSource; name: string }>();
  for (const placed of shot.characters) {
    const character = byId.get(placed.node_id);
    const name = (character?.static as { name?: string } | undefined)?.name ?? placed.node_id;
    const ref = (character?.static as { base_image?: string } | undefined)?.base_image;
    actors.set(placed.node_id, {
      image: ref ? await loadImage(assetUrl(ref, byId)) : undefined,
      name,
    });
  }
  const background = assetUrl(shot.background, byId);
  return { background: background ? await loadImage(background) : undefined, actors };
}

export const browserEncodeDeps: EncodeDeps = {
  createCanvas: comicBrowserDeps.createCanvas,
  loadImage: comicBrowserDeps.loadImage,
  isTypeSupported: (type) => MediaRecorder.isTypeSupported(type),
  isHidden: () => document.hidden,
  createRecorder: (stream, mimeType) => new MediaRecorder(stream, { mimeType }),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => performance.now(),
};

export interface PublishReelInput {
  workNodeId: string;
  shots: Shot[];
  byId: Map<string, StudioNode>;
}

export function usePublishReel(
  deps: EncodeDeps = browserEncodeDeps,
  onPhase?: (phase: PublishPhase) => void,
) {
  return useMutation({
    mutationFn: async ({ workNodeId, shots, byId }: PublishReelInput) => {
      onPhase?.("encoding");
      // 굽는 데 실제 시간이 든다 — 샷 길이를 다 합친 만큼 화면 앞에서 기다린다.
      const reel = await encodeReel(shots, (s) => imagesForShot(s, byId, deps.loadImage), deps);

      const grant = await api<Grant>(
        `/api/v1/studio/nodes/${workNodeId}/uploads/reel-video`,
        {
          method: "POST",
          body: JSON.stringify({ bytes: reel.blob.size, content_type: reel.contentType }),
        },
      );

      onPhase?.("uploading");
      const res = await fetch(grant.item.url, {
        method: "PUT",
        body: reel.blob,
        headers: {
          "Content-Type": reel.contentType,
          "x-goog-content-length-range": `${grant.item.bytes},${grant.item.bytes}`,
        },
      });
      if (!res.ok) throw new Error(`UPLOAD_${res.status}`);

      onPhase?.("publishing");
      return api<{ content_id: string; publish_no: number }>(
        `/api/v1/studio/nodes/${workNodeId}/publish/reel`,
        {
          method: "POST",
          body: JSON.stringify({
            session: grant.session,
            content_type: reel.contentType,
            declared_duration_seconds: reel.declaredDurationSeconds,
          }),
        },
      );
    },
  });
}
