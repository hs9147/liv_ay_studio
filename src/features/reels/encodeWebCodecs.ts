// 프레임을 직접 만들어 넣는 길 (D-l 번복, 2026-08-31).
//
// `MediaRecorder`는 「지금 화면」을 벽시계로 받아 적는다. 그래서 60초짜리는 60초가
// 걸리고, 탭이 가려지면 얼어붙고, 느린 기기에서는 프레임이 빠졌다. 여기서는
// **몇 번째 프레임인지를 우리가 말해 준다** — 그러면 그 셋이 한꺼번에 사라진다.
//
// 이 파일에 브라우저는 없다. `FrameSink` 뒤에 인코더와 먹서를 두고, 여기서는
// **언제 어떤 그림을 몇 번째 프레임으로 넣는가**만 정한다. 그 계산이 틀리면 길이가
// 틀리는데, 길이는 서버가 재지 않으므로(업로드 스키마 §4) 아무도 못 잡는다.
import { FPS, FRAME_HEIGHT, FRAME_WIDTH, ShotImages, drawShot } from "./encodeReel";
import { Shot } from "./shots";

/** 한 프레임의 길이(마이크로초). 타임스탬프의 단위가 마이크로초다. */
export const FRAME_US = 1_000_000 / FPS;
/** 키프레임 간격 — 2초. 짧으면 파일이 커지고 길면 탐색이 뻑뻑하다. */
export const KEYFRAME_EVERY = FPS * 2;
/** 인코더 큐가 이만큼 밀리면 프레임 공급을 멈춘다. 안 멈추면 메모리가 튄다. */
export const MAX_QUEUE = 8;
/** 오디오를 인코더에 넣는 단위(표본 수). 너무 잘게 넣으면 호출이, 크게 넣으면
 *  메모리가 는다 — 한 조각이 대략 0.1초쯤 되는 자리. */
export const AUDIO_CHUNK_FRAMES = 4096;

export interface AudioChunkPlan {
  /** 버퍼 안에서의 시작 표본. */
  offset: number;
  frames: number;
  timestampUs: number;
}

/**
 * 섞어 둔 소리를 인코더가 삼킬 크기로 자른다.
 *
 * 마지막 조각은 남는 만큼이다 — 채워 넣으면 영상 끝에 없는 소리가 붙는다.
 */
export function audioChunks(totalFrames: number, sampleRate: number): AudioChunkPlan[] {
  const chunks: AudioChunkPlan[] = [];
  for (let offset = 0; offset < totalFrames; offset += AUDIO_CHUNK_FRAMES) {
    chunks.push({
      offset,
      frames: Math.min(AUDIO_CHUNK_FRAMES, totalFrames - offset),
      timestampUs: Math.round((offset / sampleRate) * 1_000_000),
    });
  }
  return chunks;
}

export interface FrameSink {
  /** 인코더가 아직 못 삼킨 프레임 수. */
  queued(): number;
  add(canvas: HTMLCanvasElement, timestampUs: number, keyFrame: boolean): void;
  /** 미리 섞어 둔 소리를 통째로 넘긴다. 소리가 없으면 부르지 않는다. */
  addAudio(buffer: AudioBuffer): Promise<void>;
  /** 남은 것을 다 밀어내고 파일로 만든다. */
  finish(): Promise<Blob>;
}

export interface WebCodecsDeps {
  createCanvas: (width: number, height: number) => HTMLCanvasElement;
  /** 소리가 있으면 그 규격을 미리 말해 준다 — 먹서가 트랙을 만들 때 알아야 한다. */
  createSink: (
    width: number, height: number, fps: number,
    audio?: { sampleRate: number; numberOfChannels: number },
  ) => Promise<FrameSink>;
  /** 큐가 찰 때 숨 돌리기. 시험은 즉시 지나간다. */
  idle: () => Promise<void>;
}

export interface EncodedVideo {
  blob: Blob;
  contentType: "video/mp4";
  /** **잰 값이 아니라 만든 값이다.** 프레임 수를 우리가 정했으므로 길이도 정확하다. */
  durationSeconds: number;
  frames: number;
}

/** 이 샷이 몇 프레임인가. 최소 한 장 — 0프레임 샷은 없느니만 못하다. */
export function framesOf(shot: Shot): number {
  return Math.max(1, Math.round(shot.seconds * FPS));
}

/**
 * 샷 목록 → mp4 한 편.
 *
 * 그림은 **첫 프레임을 만들기 전에** 다 받는다 — 중간에 기다리면 그만큼 인코더가
 * 논다(실시간 경로에서는 그 기다림이 파일 길이로 새어 나갔다).
 */
export async function encodeShotsToMp4(
  shots: Shot[],
  imagesFor: (shot: Shot) => Promise<ShotImages>,
  deps: WebCodecsDeps,
  audio?: AudioBuffer,
): Promise<EncodedVideo> {
  if (shots.length === 0) throw new Error("EMPTY");

  const images = new Map<string, ShotImages>();
  for (const shot of shots) {
    if (!images.has(shot.shot_id)) images.set(shot.shot_id, await imagesFor(shot));
  }

  const canvas = deps.createCanvas(FRAME_WIDTH, FRAME_HEIGHT);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context unavailable");

  const sink = await deps.createSink(
    FRAME_WIDTH, FRAME_HEIGHT, FPS,
    audio && { sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels },
  );
  let frame = 0;

  for (const shot of shots) {
    const total = framesOf(shot);
    const shotImages = images.get(shot.shot_id)!;
    for (let f = 0; f < total; f++) {
      // 한 장짜리 샷은 «끝난 상태»로 그린다 — 0으로 두면 줌인이 시작만 하고 만다.
      drawShot(ctx, shot, shotImages, total === 1 ? 1 : f / (total - 1));
      sink.add(canvas, Math.round(frame * FRAME_US), frame % KEYFRAME_EVERY === 0);
      frame++;
      // 백프레셔 — 큐가 빌 때까지 공급을 멈춘다.
      while (sink.queued() > MAX_QUEUE) await deps.idle();
    }
  }

  // 소리는 프레임을 다 넣은 뒤에 한 번에. 먹서가 섞어 준다.
  if (audio) await sink.addAudio(audio);

  return {
    blob: await sink.finish(),
    contentType: "video/mp4",
    durationSeconds: Math.round((frame / FPS) * 10) / 10,
    frames: frame,
  };
}
