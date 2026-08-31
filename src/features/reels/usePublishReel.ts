// 쇼츠 발행 — 브라우저가 굽고, 올리고, 서버에 알린다. 웹툰과 같은 세 걸음이고
// 산출물이 파일 하나일 뿐이다(업로드 스키마 v1 §2).
import { useMutation } from "@tanstack/react-query";

import { api, apiBlob } from "../../shared/api/client";
import { themeBgmOf } from "../nodes/AudioPanel";
import { browserDeps as comicBrowserDeps } from "../comics/usePublishComic";
import { StudioNode } from "../nodes/useNodes";
import { EncodeDeps, FPS, FRAME_HEIGHT, FRAME_WIDTH, ShotImages, encodeReel } from "./encodeReel";
import { WebCodecsDeps, encodeShotsToMp4 } from "./encodeWebCodecs";
import {
  BGM_ID, MixContext, MixDeps, OfflineContext, OfflineMixDeps,
  buildMix, canVoice, planMix, renderMixdown,
} from "./mixReel";
import { canUseWebCodecs, createBrowserSink } from "./webCodecsSink";
import { Shot } from "./shots";

export type PublishPhase = "voicing" | "encoding" | "uploading" | "publishing";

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
  captureStream: (canvas, fps, audio) => {
    const stream = canvas.captureStream(fps);
    if (audio) stream.addTrack(audio);
    return stream;
  },
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => performance.now(),
};

export const browserWebCodecsDeps: WebCodecsDeps = {
  createCanvas: comicBrowserDeps.createCanvas,
  createSink: createBrowserSink,
  // 큐가 빌 틈을 준다. 다음 대기열까지 미루면 인코더가 그 사이에 삼킨다.
  idle: () => new Promise((resolve) => setTimeout(resolve, 0)),
};

export const browserMixDeps: MixDeps = {
  createContext: () => new AudioContext() as unknown as MixContext,
};

export const browserOfflineMixDeps: OfflineMixDeps = {
  createOfflineContext: (channels, frames, sampleRate) => {
    const ctx = new OfflineAudioContext(channels, frames, sampleRate);
    // `gain.connect(ctx)`로 받으므로 컨텍스트 자신이 종착지 노릇을 한다.
    return new Proxy(ctx, {
      get: (target, key) => (key === "connect" ? undefined : Reflect.get(target, key)),
    }) as unknown as OfflineContext;
  },
};

/** 작품이 고른 테마 BGM의 바이트.
 *
 *  못 받으면 `undefined`다 — **소리 하나 때문에 발행을 멈추지 않는다.** 트랙 CDN에
 *  CORS가 없으면 여기서 조용히 비고, 영상은 음성만 싣고 나간다. */
async function fetchBgm(work: StudioNode): Promise<ArrayBuffer | undefined> {
  const track = themeBgmOf(work);
  if (!track?.url) return undefined;
  try {
    const res = await fetch(track.url);
    return res.ok ? await res.arrayBuffer() : undefined;
  } catch {
    return undefined;
  }
}

/** 작품의 언어 — TTS가 어느 말로 읽을지의 근거. */
function localeOf(work: StudioNode): string {
  return typeof work.primary_locale === "string" ? work.primary_locale : "ko";
}

/**
 * 샷별 음성. **과금하지 않는 경로다** — `/audio/tts`(앱의 대사 듣기, 코인)가 아니라
 * `/studio/reels/tts`를 부른다. 과금은 AI 호출 비용에 붙는데 브라우저가 굽는 쇼츠에는
 * 영상 모델 호출이 없다.
 *
 * 한 건씩 부른다 — 실패했을 때 어느 대사에서 멈췄는지가 그래야 남는다. 굽기가 어차피
 * 실시간이라 여기서 아끼는 몇 초는 큰 값이 아니다.
 */
async function synthesizeVoices(shots: Shot[], language: string): Promise<Map<string, ArrayBuffer>> {
  const voices = new Map<string, ArrayBuffer>();
  for (const shot of shots) {
    if (!canVoice(shot)) continue;
    const wav = await apiBlob("/api/v1/studio/reels/tts", {
      method: "POST",
      body: JSON.stringify({ text: shot.text.trim(), language }),
    });
    voices.set(shot.shot_id, await wav.arrayBuffer());
  }
  return voices;
}

export interface PublishReelInput {
  work: StudioNode;
  shots: Shot[];
  byId: Map<string, StudioNode>;
  /** 음성을 넣는가. 코인이 들기 때문에 **작가가 켠다**. */
  voice: boolean;
}

export interface ReelDeps {
  encode: EncodeDeps;
  mix: MixDeps;
  webCodecs: WebCodecsDeps;
  offlineMix: OfflineMixDeps;
}

export const browserReelDeps: ReelDeps = {
  encode: browserEncodeDeps,
  mix: browserMixDeps,
  webCodecs: browserWebCodecsDeps,
  offlineMix: browserOfflineMixDeps,
};

export interface BuiltReel {
  blob: Blob;
  contentType: "video/mp4" | "video/webm";
  /** 새 경로에서는 잰 값이 아니라 만든 값이다(스키마 §4 개정). */
  durationSeconds: number;
  /** 프레임을 직접 넣는 길로 구웠는가 — 실기 확인이 이 값을 본다(D-o). */
  fast: boolean;
}

/**
 * 소리를 모으고 영상을 굽는다 — **여기까지가 «만들기»다.**
 *
 * 발행과 미리 만들어 보기가 이 함수를 나눠 쓴다. 굽는 자리가 둘이면 미리 본 것과
 * 올라간 것이 달라질 수 있고, 그건 이 저장소가 계속 없애 온 종류의 어긋남이다.
 */
export async function buildReel(
  { work, shots, byId, voice }: PublishReelInput,
  deps: ReelDeps,
  onPhase?: (phase: PublishPhase) => void,
): Promise<BuiltReel> {
  // 소리를 먼저 모은다 — 굽기가 시작되면 기다릴 자리가 없다.
  const bytes = new Map<string, ArrayBuffer>();
  const bgm = await fetchBgm(work);
  if (bgm) bytes.set(BGM_ID, bgm);
  if (voice) {
    onPhase?.("voicing");
    for (const [id, wav] of await synthesizeVoices(shots, localeOf(work))) bytes.set(id, wav);
  }
  const plan = planMix(shots, bytes.has(BGM_ID), [...bytes.keys()].filter((k) => k !== BGM_ID));
  const seconds = shots.reduce((sum, s) => sum + s.seconds, 0);

  onPhase?.("encoding");
  // 프레임을 직접 넣는 길이 되는 브라우저면 그쪽으로 간다 — 실시간을 벗어난다.
  // 소리도 그 길에서는 «제때 울리는» 것이 아니라 미리 섞어 둔 한 덩이다.
  const images = (s: Shot) => imagesForShot(s, byId, deps.encode.loadImage);
  const fast = await canUseWebCodecs(FRAME_WIDTH, FRAME_HEIGHT, FPS);

  if (fast) {
    const sound = await renderMixdown(plan, bytes, seconds, deps.offlineMix);
    const out = await encodeShotsToMp4(shots, images, deps.webCodecs, sound);
    return { blob: out.blob, contentType: out.contentType, durationSeconds: out.durationSeconds, fast };
  }
  const mix = await buildMix(plan, bytes, deps.mix);
  const out = await encodeReel(shots, images, deps.encode, mix).finally(() => mix?.close());
  return {
    blob: out.blob,
    contentType: out.contentType,
    durationSeconds: out.declaredDurationSeconds,
    fast,
  };
}

/** 만들어만 본다 — 올리지도 발행하지도 않는다. */
export function useBuildReel(
  deps: ReelDeps = browserReelDeps,
  onPhase?: (phase: PublishPhase) => void,
) {
  return useMutation({ mutationFn: (input: PublishReelInput) => buildReel(input, deps, onPhase) });
}

export function usePublishReel(
  deps: EncodeDeps = browserEncodeDeps,
  onPhase?: (phase: PublishPhase) => void,
  mixDeps: MixDeps = browserMixDeps,
  webCodecsDeps: WebCodecsDeps = browserWebCodecsDeps,
  offlineMixDeps: OfflineMixDeps = browserOfflineMixDeps,
) {
  return useMutation({
    mutationFn: async (input: PublishReelInput) => {
      const workNodeId = input.work.node_id;
      const reel = await buildReel(
        input,
        { encode: deps, mix: mixDeps, webCodecs: webCodecsDeps, offlineMix: offlineMixDeps },
        onPhase,
      );
      const declaredDurationSeconds = reel.durationSeconds;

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
            declared_duration_seconds: declaredDurationSeconds,
          }),
        },
      );
    },
  });
}
