// 쇼츠에 소리를 얹는다 — 테마 BGM을 밑에 깔고, 샷마다 음성을 제자리에 놓는다.
//
// **놓는 규칙과 놓는 일을 나눈다.** 어느 소리가 몇 초에 어떤 크기로 들어가는지는 순수
// 함수(`planMix`)가 정하고, WebAudio는 그 계획을 걷기만 한다(`buildMix`). 브라우저
// 오디오는 시험에서 흉내내기 어려운 물건이라, 규칙이 그 뒤에 숨으면 아무도 못 본다.
//
// 시각의 기준은 **영상 시작**이다. 샷의 시작 시각은 이미 `timeline()`이 알고 있으므로
// 여기서 다시 세지 않는다 — 두 번 세면 자막과 음성이 어긋난다.
import { Shot, timeline } from "./shots";

/** BGM은 대사 밑에 깔린다. 같은 크기로 두면 무엇을 들으라는 것인지 알 수 없다. */
export const BGM_GAIN = 0.25;
export const VOICE_GAIN = 1;
/** 계획 안에서 BGM을 가리키는 이름. 샷 id와 겹치지 않는다. */
export const BGM_ID = "bgm";
/** 서버 TTS가 한 번에 받는 글자 수. 과금이 아니라 합성기의 한계다. */
export const VOICE_MAX_CHARS = 500;

export interface MixItem {
  kind: "bgm" | "voice";
  /** 소리 바이트를 찾는 열쇠 — BGM은 `BGM_ID`, 음성은 `shot_id`. */
  id: string;
  /** 영상 시작으로부터 몇 초에 놓는가. */
  atSeconds: number;
  gain: number;
  loop: boolean;
}

/** 음성을 붙일 수 있는 샷인가 — 말이 있어야 하고, 서버가 받는 길이여야 한다. */
export function canVoice(shot: Shot): boolean {
  const text = shot.text.trim();
  return text.length > 0 && text.length <= VOICE_MAX_CHARS;
}

/**
 * 무엇을 언제 놓을 것인가.
 *
 * 음성이 샷보다 길면 다음 샷 위로 흘러간다 — **자르지 않는다.** 말을 자르는 것은
 * 길이를 맞추는 것보다 나쁘고, 길이는 어차피 작가가 고칠 수 있는 값이다.
 */
export function planMix(shots: Shot[], hasBgm: boolean, voiced: Iterable<string>): MixItem[] {
  const items: MixItem[] = [];
  if (hasBgm) {
    // 영상보다 짧은 트랙이 흔하다. 반복해서 끝까지 채운다.
    items.push({ kind: "bgm", id: BGM_ID, atSeconds: 0, gain: BGM_GAIN, loop: true });
  }
  const has = new Set(voiced);
  for (const { shot, start } of timeline(shots).entries) {
    if (has.has(shot.shot_id)) {
      items.push({ kind: "voice", id: shot.shot_id, atSeconds: start, gain: VOICE_GAIN, loop: false });
    }
  }
  return items;
}

// ── 여기서부터가 브라우저 몫 ──────────────────────────────────────────────
// 필요한 만큼만 적는다. lib.dom의 AudioContext를 그대로 요구하면 시험이 그것을
// 통째로 흉내내야 한다.

export interface MixSource {
  buffer: AudioBuffer | null;
  loop: boolean;
  connect(target: unknown): void;
  start(when: number): void;
}

export interface MixGain {
  gain: { value: number };
  connect(target: unknown): void;
}

export interface MixContext {
  currentTime: number;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer>;
  createBufferSource(): MixSource;
  createGain(): MixGain;
  createMediaStreamDestination(): { stream: MediaStream };
  close(): Promise<void>;
}

export interface MixDeps {
  createContext: () => MixContext;
}

export interface Mix {
  track: MediaStreamTrack;
  /** 녹화가 시작된 **뒤에** 부른다 — 먼저 울리면 그만큼이 영상에서 잘린다. */
  play: () => void;
  close: () => Promise<void>;
}

/**
 * 계획 + 소리 바이트 → 녹화에 얹을 오디오 트랙 하나.
 *
 * 못 읽는 소리 하나가 발행 전체를 막지 않는다 — 그것만 빼고 나머지를 얹는다.
 * 얹을 것이 하나도 없으면 `undefined`이고, 그때 영상은 무성으로 나간다.
 */
export async function buildMix(
  items: MixItem[],
  bytes: Map<string, ArrayBuffer>,
  deps: MixDeps,
): Promise<Mix | undefined> {
  if (items.length === 0) return undefined;

  const ctx = deps.createContext();
  const destination = ctx.createMediaStreamDestination();
  const scheduled: { source: MixSource; at: number }[] = [];

  for (const item of items) {
    const data = bytes.get(item.id);
    if (!data) continue;
    let buffer: AudioBuffer;
    try {
      buffer = await ctx.decodeAudioData(data);
    } catch {
      continue;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = item.loop;
    const gain = ctx.createGain();
    gain.gain.value = item.gain;
    source.connect(gain);
    gain.connect(destination);
    scheduled.push({ source, at: item.atSeconds });
  }

  if (scheduled.length === 0) {
    // 실시간 경로도 같은 규칙이다 — 얹을 것이 있었는데 하나도 못 얹었으면 배선 문제다.
    await ctx.close();
    throw new Error("AUDIO_UNUSABLE");
  }

  return {
    track: destination.stream.getAudioTracks()[0],
    play: () => {
      // 기준 시각을 한 번만 읽는다 — 소리마다 다시 읽으면 그 사이가 어긋난다.
      const base = ctx.currentTime;
      for (const { source, at } of scheduled) source.start(base + at);
    },
    close: () => ctx.close(),
  };
}

// ── 프레임을 직접 넣는 길의 소리 ──────────────────────────────────────────
// 실시간 녹화에서는 소리를 «제때 울려» 섞었다. 프레임을 우리가 만들어 넣는 길에서는
// 울릴 시각이 없다 — 대신 **미리 다 섞어 둔다.** 싱크가 타이밍이 아니라 계산이 된다.

export interface OfflineContext {
  sampleRate: number;
  /** 소리가 모이는 곳. **컨텍스트 자신이 아니다** — `connect()`는 AudioNode만 받는다. */
  destination: unknown;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer>;
  createBufferSource(): MixSource;
  createGain(): MixGain;
  startRendering(): Promise<AudioBuffer>;
}

export interface OfflineMixDeps {
  /** 채널 수·길이(프레임)·표본율로 오프라인 컨텍스트를 연다. */
  createOfflineContext: (channels: number, frames: number, sampleRate: number) => OfflineContext;
}

/** 섞어 둘 표본율·채널. 스테레오 48k — TTS(모노)도 BGM(스테레오)도 여기로 맞춰진다. */
export const MIX_SAMPLE_RATE = 48_000;
export const MIX_CHANNELS = 2;

/**
 * 계획 + 소리 바이트 → 영상 길이만큼 미리 섞은 소리 한 덩이.
 *
 * 얹을 것이 없으면 `undefined`이고, 그때 영상은 무성으로 나간다. 못 읽는 소리 하나가
 * 발행을 막지 않는 것은 실시간 쪽과 같다.
 */
export async function renderMixdown(
  items: MixItem[],
  bytes: Map<string, ArrayBuffer>,
  seconds: number,
  deps: OfflineMixDeps,
): Promise<AudioBuffer | undefined> {
  if (items.length === 0 || seconds <= 0) return undefined;

  const frames = Math.ceil(seconds * MIX_SAMPLE_RATE);
  const ctx = deps.createOfflineContext(MIX_CHANNELS, frames, MIX_SAMPLE_RATE);
  let placed = 0;

  for (const item of items) {
    const data = bytes.get(item.id);
    if (!data) continue;
    let buffer: AudioBuffer;
    try {
      buffer = await ctx.decodeAudioData(data);
    } catch {
      continue;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = item.loop;
    const gain = ctx.createGain();
    gain.gain.value = item.gain;
    source.connect(gain);
    gain.connect(ctx.destination);
    // 오프라인에는 «지금»이 없다. 시각이 곧 위치다.
    source.start(item.atSeconds);
    placed++;
  }

  // **하나도 못 얹었으면 던진다.** 「못 읽는 소리 하나가 발행을 막지 않는다」는
  // 하나가 빠지는 경우를 위한 것이지, 전부 빠지는 경우를 위한 것이 아니다 — 전부
  // 빠졌다면 소리가 아니라 배선이 틀린 것이고, 그때 무성으로 조용히 나가면 작가는
  // 「BGM 1 · 음성 12개 준비됐습니다」를 보고도 무성인 영상을 발행하게 된다.
  // (실기에서 그렇게 나갔다: 컨텍스트를 감싼 Proxy 때문에 decode가 전부 실패했는데,
  //  한 항목용 catch가 그것을 통째로 삼켰다.)
  if (placed === 0) throw new Error("AUDIO_UNUSABLE");
  return await ctx.startRendering();
}
