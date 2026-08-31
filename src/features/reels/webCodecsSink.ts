// `FrameSink`의 브라우저 구현 — `VideoEncoder` + mp4 먹서.
//
// 이 파일만 브라우저를 안다. 시험이 여기까지 들어오지 않는 이유는 WebCodecs가 jsdom에
// 없어서고, 그래서 **판단이 들어가는 계산은 전부 `encodeWebCodecs.ts`에 두었다.**
// 여기 있는 것은 배선뿐이다.
import { ArrayBufferTarget, Muxer } from "mp4-muxer";

import { FrameSink } from "./encodeWebCodecs";

/** H.264 baseline 3.1 — 720×1280@30이 이 레벨 안에 든다. 넓게 지원된다. */
export const CODEC = "avc1.42001f";
const BITRATE = 2_500_000;

function configOf(width: number, height: number, fps: number): VideoEncoderConfig {
  return { codec: CODEC, width, height, framerate: fps, bitrate: BITRATE };
}

/**
 * 이 브라우저가 이 설정으로 구울 수 있는가.
 *
 * `VideoEncoder`가 아예 없는 브라우저도 있으므로 존재부터 본다. 못 구우면 부르는 쪽이
 * 옛 경로(`MediaRecorder`)로 간다 — 폴백을 없앨지는 실기 확인 뒤에 정한다(D-o).
 */
export async function canUseWebCodecs(
  width: number, height: number, fps: number,
): Promise<boolean> {
  if (typeof VideoEncoder === "undefined") return false;
  try {
    const { supported } = await VideoEncoder.isConfigSupported(configOf(width, height, fps));
    return supported === true;
  } catch {
    return false;
  }
}

export async function createBrowserSink(
  width: number, height: number, fps: number,
): Promise<FrameSink> {
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    // `avc`는 먹서 쪽 이름이다 — 인코더의 `avc1.42001f`와 같은 것을 가리킨다.
    video: { codec: "avc", width, height, frameRate: fps },
    // 재생기가 파일 앞에서 색인을 찾는다. 뒤에 두면 통째로 받아야 재생이 시작된다.
    fastStart: "in-memory",
  });

  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    // 인코더 오류는 여기로만 온다 — 삼키면 빈 파일이 조용히 발행된다.
    error: (e) => { failure = e instanceof Error ? e : new Error(String(e)); },
  });
  encoder.configure(configOf(width, height, fps));

  const durationUs = Math.round(1_000_000 / fps);

  return {
    queued: () => encoder.encodeQueueSize,
    add: (canvas, timestampUs, keyFrame) => {
      if (failure) throw failure;
      const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
      try {
        encoder.encode(frame, { keyFrame });
      } finally {
        // 프레임은 GC를 기다리지 않는다 — 안 닫으면 몇 초 만에 메모리가 찬다.
        frame.close();
      }
    },
    finish: async () => {
      await encoder.flush();
      if (failure) throw failure;
      encoder.close();
      muxer.finalize();
      return new Blob([target.buffer], { type: "video/mp4" });
    },
  };
}
