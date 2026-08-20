// 쇼츠 샷 리스트 — 컷에서 샷을 뽑고, 길이를 **추정**한다.
//
// 명세 282줄이 "전자책의 삽화 배치 → 웹툰의 컷 배치 → 쇼츠의 씬 시퀀싱"으로 순서를
// 잡아 뒀다. 그래서 샷의 입력은 씬 본문이 아니라 **컷**이다 — 배경·인물 배치를 이미
// 해 둔 것을 다시 하게 만들 이유가 없다.
//
// **길이는 추정이다.** 최종 길이는 TTS 타임스탬프가 정한다(§8-D12). 여기 숫자는
// "이 씬이 대충 몇 초짜리인가"를 지금 보기 위한 것이고, 렌더가 붙으면 실측이 덮는다.
// 그 말을 화면에서도 한다 — 추정치를 확정처럼 두면 60초에 맞춰 놓은 구성이 렌더에서
// 어긋난다.
import { Cut, CutCharacter } from "../comics/cuts";

export type Camera = "still" | "zoom_in" | "zoom_out" | "pan_left" | "pan_right";
export const CAMERAS: Camera[] = ["still", "zoom_in", "zoom_out", "pan_left", "pan_right"];

export interface Shot {
  shot_id: string;
  /** 어느 컷에서 나왔나. 컷이 바뀌어도 샷은 따라 바뀌지 않는다 — 출처 표시다. */
  cut_id: string | null;
  background: string | null;
  characters: CutCharacter[];
  camera: Camera;
  seconds: number;
  /** 이 대사를 말하는 인물 (TTS 목소리의 근거). 지문은 null. */
  speaker: string | null;
  text: string;
}

/** 한국어 발화 속도 어림값. 실측이 아니라 어림이라는 것이 요점이다. */
const CHARS_PER_SECOND = 5;
const MIN_SECONDS = 2;
/** 명세의 클립 길이는 4~5초다. 한 샷이 이보다 길면 클립 하나로 안 나온다. */
const MAX_SECONDS = 8;
/** 쇼츠 관례 길이. 막는 기준이 아니라 알려 주는 기준이다. */
export const SHORTS_LIMIT_SECONDS = 60;

export function estimateSeconds(text: string): number {
  const raw = text.trim().length / CHARS_PER_SECOND;
  const clamped = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, raw));
  return Math.round(clamped * 10) / 10;
}

/**
 * 컷 → 샷 초벌. **말풍선 하나가 샷 하나**다 — 자막도 TTS도 발화 단위로 끊긴다.
 *
 * 말풍선이 없는 컷도 샷 하나를 낸다. 배경만 보여 주는 호흡이고, 그걸 빼면
 * 컷 구성과 샷 구성의 길이가 조용히 달라진다.
 *
 * 카메라는 전부 `still`로 둔다. 대사에는 줌, 지문에는 팬 같은 규칙을 넣으면
 * 그럴듯해 보이지만 근거가 없고, 작가가 고칠 자리를 가린다.
 */
export function draftShots(cuts: Cut[]): Shot[] {
  const shots: Shot[] = [];
  const push = (cut: Cut, speaker: string | null, text: string) =>
    shots.push({
      shot_id: `shot_${shots.length + 1}`,
      cut_id: cut.cut_id,
      background: cut.background,
      characters: cut.characters,
      camera: "still",
      seconds: estimateSeconds(text),
      speaker,
      text,
    });

  for (const cut of cuts) {
    if (cut.bubbles.length === 0) push(cut, null, "");
    else for (const bubble of cut.bubbles) push(cut, bubble.speaker, bubble.text);
  }
  return shots;
}

export function nextShotId(shots: Shot[]): string {
  const max = shots.reduce((m, s) => {
    const n = Number(/^shot_(\d+)$/.exec(s.shot_id)?.[1]);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `shot_${max + 1}`;
}

export interface TimelineEntry {
  shot: Shot;
  start: number;
}

/** 샷마다 시작 시각을 붙인다. 자막 타이밍이 여기서 나온다(추정 기준). */
export function timeline(shots: Shot[]): { entries: TimelineEntry[]; total: number } {
  let start = 0;
  const entries = shots.map((shot) => {
    const entry = { shot, start };
    start += shot.seconds;
    return entry;
  });
  return { entries, total: Math.round(start * 10) / 10 };
}
