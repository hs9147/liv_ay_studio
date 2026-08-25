// 샷 → 영상 파일. **굽는 것은 브라우저다** (D-f 해소, 총괄 2026-08).
//
// 캔버스에 샷을 차례로 그리고 그 화면을 `MediaRecorder`로 녹화한다. WebCodecs로
// 프레임을 직접 넣는 길도 있지만 mp4 먹싱 라이브러리를 새로 들여야 하고, 지금 필요한
// 것은 "브라우저가 만들 수 있는 파일"이지 특정 컨테이너가 아니다(스키마 §4 개정).
//
// **형식은 브라우저가 정한다.** mp4를 굽는 브라우저면 mp4, 아니면 webm이다. 하나를
// 고집하면 그걸 못 굽는 브라우저에서 발행 자체가 막히고, 서버에서 변환하면 컴퓨팅을
// 클라이언트에 둔 결정이 무의미해진다.
import { Shot } from "./shots";

/** 9:16 — 쇼츠 규격. 세로가 기준이다. */
export const FRAME_WIDTH = 720;
export const FRAME_HEIGHT = 1280;
export const FPS = 30;

/** 좋아하는 순서대로 — 앞엣것을 구울 수 있으면 그것으로 간다. */
export const PREFERRED_TYPES = [
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm",
] as const;

export interface EncodeDeps {
  createCanvas: (width: number, height: number) => HTMLCanvasElement;
  /** 이 브라우저가 구울 수 있는가. */
  isTypeSupported: (type: string) => boolean;
  createRecorder: (stream: MediaStream, type: string) => MediaRecorder;
  loadImage: (url: string) => Promise<CanvasImageSource | undefined>;
  /** 샷 하나를 그린 뒤 다음까지 기다리는 시간. 테스트가 즉시 지나가게 바꾼다. */
  wait: (ms: number) => Promise<void>;
}

/** 서버에 말할 타입 — 코덱 꼬리표를 뗀 컨테이너 이름이다. */
export function containerOf(mimeType: string): "video/mp4" | "video/webm" {
  return mimeType.startsWith("video/mp4") ? "video/mp4" : "video/webm";
}

/** 이 브라우저가 구울 수 있는 첫 형식. 하나도 없으면 null — 발행을 막아야 한다. */
export function pickType(isSupported: (t: string) => boolean): string | null {
  return PREFERRED_TYPES.find((t) => isSupported(t)) ?? null;
}

export interface ShotImages {
  background?: CanvasImageSource;
  actors: Map<string, { image?: CanvasImageSource; name: string }>;
}

/** 샷 하나를 프레임 가득 그린다. 자막은 아래쪽에 얹는다. */
export function drawShot(
  ctx: CanvasRenderingContext2D,
  shot: Shot,
  images: ShotImages,
): void {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);

  if (images.background) {
    ctx.drawImage(images.background, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  }

  for (const placed of shot.characters) {
    const actor = images.actors.get(placed.node_id);
    const cx = placed.x * FRAME_WIDTH;
    if (actor?.image) {
      const w = FRAME_WIDTH * 0.5;
      const h = FRAME_HEIGHT * 0.6;
      ctx.drawImage(actor.image, cx - w / 2, FRAME_HEIGHT * 0.25, w, h);
    }
  }

  if (shot.text) {
    // 자막은 늘 같은 자리다 — 샷마다 옮기면 읽는 눈이 따라다녀야 한다.
    ctx.font = "36px sans-serif";
    ctx.textAlign = "center";
    const y = FRAME_HEIGHT - 120;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, y - 48, FRAME_WIDTH, 72);
    ctx.fillStyle = "#fff";
    ctx.fillText(shot.text, FRAME_WIDTH / 2, y);
    ctx.textAlign = "start";
  }
}

export interface EncodedReel {
  blob: Blob;
  /** 서버에 말할 컨테이너. */
  contentType: "video/mp4" | "video/webm";
  /** 샷 길이를 더한 값 — **잰 것이 아니라 신고값이다**(스키마 §4). */
  declaredDurationSeconds: number;
}

/** 샷 목록 → 영상 한 편. */
export async function encodeReel(
  shots: Shot[],
  imagesFor: (shot: Shot) => Promise<ShotImages>,
  deps: EncodeDeps,
): Promise<EncodedReel> {
  if (shots.length === 0) throw new Error("EMPTY");
  const mimeType = pickType(deps.isTypeSupported);
  if (!mimeType) throw new Error("UNSUPPORTED");

  const canvas = deps.createCanvas(FRAME_WIDTH, FRAME_HEIGHT);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context unavailable");

  const recorder = deps.createRecorder(canvas.captureStream(FPS), mimeType);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const finished = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
  recorder.start();

  let seconds = 0;
  for (const shot of shots) {
    drawShot(ctx, shot, await imagesFor(shot));
    await deps.wait(shot.seconds * 1000);
    seconds += shot.seconds;
  }

  recorder.stop();
  await finished;

  return {
    blob: new Blob(chunks, { type: mimeType }),
    contentType: containerOf(mimeType),
    declaredDurationSeconds: Math.round(seconds * 10) / 10,
  };
}
