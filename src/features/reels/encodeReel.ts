// 샷 → 영상 파일. **굽는 것은 브라우저다** (D-f 해소, 총괄 2026-08).
//
// 캔버스에 샷을 차례로 그리고 그 화면을 `MediaRecorder`로 녹화한다. WebCodecs로
// 프레임을 직접 넣는 길도 있지만 mp4 먹싱 라이브러리를 새로 들여야 하고, 지금 필요한
// 것은 "브라우저가 만들 수 있는 파일"이지 특정 컨테이너가 아니다(스키마 §4 개정).
//
// **형식은 브라우저가 정한다.** mp4를 굽는 브라우저면 mp4, 아니면 webm이다. 하나를
// 고집하면 그걸 못 굽는 브라우저에서 발행 자체가 막히고, 서버에서 변환하면 컴퓨팅을
// 클라이언트에 둔 결정이 무의미해진다.
import { drawCover, wrapLines } from "../comics/renderPage";
import { Shot } from "./shots";

/** 9:16 — 쇼츠 규격. 세로가 기준이다. */
export const FRAME_WIDTH = 720;
export const FRAME_HEIGHT = 1280;
export const FPS = 30;

/** 자막 — 아래가 고정이고 줄이 늘면 **위로** 자란다. 샷마다 오르내리면 읽는 눈이
 *  자막을 따라다녀야 한다. */
const SUBTITLE_FONT = "36px sans-serif";
const SUBTITLE_LINE = 46;
const SUBTITLE_SIDE = 40;
const SUBTITLE_BASELINE = FRAME_HEIGHT - 120;

/** 좋아하는 순서대로 — 앞엣것을 구울 수 있으면 그것으로 간다. */
export const PREFERRED_TYPES = [
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm",
] as const;

export interface EncodeDeps {
  createCanvas: (width: number, height: number) => HTMLCanvasElement;
  /** 지금 이 탭이 숨어 있는가.
   *
   *  숨은 탭에서는 캔버스 프레임 공급이 멎을 수 있고, 그동안 `MediaRecorder`는 벽시계로
   *  계속 녹화한다 — **얼어붙은 영상이 조용히 발행된다.** 서버는 길이도 내용도 검증하지
   *  않으므로(업로드 스키마 §4) 그것을 잡을 자리가 뒤에 없다. 만드는 쪽에서 끊는다.
   *
   *  (숨은 탭에서 무엇이 얼마나 멎는지는 브라우저마다 다르다. 이 가드는 그 답에 기대지
   *  않는다 — 어느 쪽으로 깨지든 중단이 답이다.) */
  isHidden: () => boolean;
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
    // 웹툰과 **같은 규칙**으로 채운다 — 늘리지 않고 자른다. 미리보기(CutFrame)의
    // `object-fit: cover`가 보여 주는 것도 이것이다.
    drawCover(ctx, images.background, { x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT });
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

  ctx.font = SUBTITLE_FONT;
  // 한 줄로 밀어 넣으면 프레임 밖으로 나간다 — 웹툰 쪽이 쓰는 그 줄바꿈을 여기서도 쓴다.
  const lines = wrapLines(shot.text, FRAME_WIDTH - SUBTITLE_SIDE * 2, (t) => ctx.measureText(t).width);
  if (lines.length > 0) {
    const top = SUBTITLE_BASELINE - (lines.length - 1) * SUBTITLE_LINE - 48;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, top, FRAME_WIDTH, lines.length * SUBTITLE_LINE + 24);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    lines.forEach((line, i) => {
      ctx.fillText(line, FRAME_WIDTH / 2, SUBTITLE_BASELINE - (lines.length - 1 - i) * SUBTITLE_LINE);
    });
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

  // 시작부터 숨어 있으면 굽지 않는다 — 첫 프레임부터 얼어붙은 파일을 만들 이유가 없다.
  if (deps.isHidden()) throw new Error("HIDDEN");

  const recorder = deps.createRecorder(canvas.captureStream(FPS), mimeType);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const finished = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
  recorder.start();

  let seconds = 0;
  let hidden = false;
  for (const shot of shots) {
    drawShot(ctx, shot, await imagesFor(shot));
    await deps.wait(shot.seconds * 1000);
    seconds += shot.seconds;
    // 샷 경계에서만 본다 — 샷은 2~8초이므로 늦어야 8초 안에 걸린다. 어차피 버릴
    // 녹화라 늦게 걸리는 것은 시간만 버리지 결과를 바꾸지 않는다.
    if (deps.isHidden()) { hidden = true; break; }
  }

  // 멈추는 것은 어느 쪽이든 먼저 한다 — 던지고 나가면 스트림이 남는다.
  recorder.stop();
  await finished;
  if (hidden) throw new Error("HIDDEN");

  return {
    blob: new Blob(chunks, { type: mimeType }),
    contentType: containerOf(mimeType),
    declaredDurationSeconds: Math.round(seconds * 10) / 10,
  };
}
