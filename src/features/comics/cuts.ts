// 웹툰(세로 스크롤)·코믹스(장별) 컷 구성 — 씬 본문에서 **초벌**을 뽑는 자리.
//
// 명세 §5.3이 "초벌 + 수동 보정"으로 못 박아 둔 그대로다. 여기서 하는 일은 자동 연출이
// 아니라 **문단을 컷으로 끊고 대사를 말풍선으로 옮기는 것**뿐이고, 누가 어디 서는지·
// 어떤 배경인지는 작가가 고친다. 자동 배치가 그럴듯해 보일수록 고칠 자리를 못 찾으니
// 초벌은 단순하고 예측 가능해야 한다 — **한 문단이 한 컷**, 그게 전부다.
//
// 이 파일에 화면은 없다. 순수 함수만 두는 이유는 끊는 규칙이 바뀔 때 검사가 화면을
// 거치지 않고 바로 닿게 하기 위해서다.

export interface CutCharacter {
  node_id: string;
  /** 컷 안 가로 위치 0(왼쪽)~1(오른쪽). 세로는 컷 바닥 기준 — 축을 하나만 둔다. */
  x: number;
}

export interface CutBubble {
  /** 말한 인물 node_id. 지문·나레이션은 null. */
  speaker: string | null;
  text: string;
  kind: "speech" | "narration";
}

export interface Cut {
  cut_id: string;
  /** 이 구역에 깔리는 그림의 에셋 node_id. 초벌은 비운다 — 고르는 것은 작가 몫이다.
   *  (필드 이름은 저장된 데이터와 맞추려고 그대로 둔다.) */
  background: string | null;
  characters: CutCharacter[];
  bubbles: CutBubble[];
  /** 장별에서 이 컷이 한 행을 통으로 쓰는가. 세로 스크롤은 어차피 한 컷이 한 행이라
   *  이 값을 보지 않는다. 구역 나누기는 `panels.ts`가 한다. */
  wide?: boolean;
  /** 이 구역 그림을 만들 때 쓸 설명. 초벌이 채우고 작가가 고친다. */
  prompt?: string;
}

export type ComicLayout = "webtoon" | "comics";
export const LAYOUTS: ComicLayout[] = ["webtoon", "comics"];
export const DEFAULT_LAYOUT: ComicLayout = "webtoon";

/** 한 컷에 말풍선 넷이 들어가면 읽을 수 없다. 넘치면 다음 컷으로 흘린다. */
export const MAX_BUBBLES_PER_CUT = 3;

const SPEAKER_LINE = /^([^:：]{1,20})\s*[:：]\s*(.+)$/;
const QUOTED_LINE = /^["'“”「『](.+)["'“”」』]$/;

export interface NamedCharacter {
  node_id: string;
  name: string;
  /** 그림에 적을 묘사(`characterTraits`). 초벌 프롬프트가 이름 대신 이것을 쓴다. */
  describe?: string;
}

/** `이름: 대사` — 이름이 **아는 인물일 때만** 대사로 본다.
 *  아니면 "그날 밤: 비가 내렸다" 같은 지문이 통째로 대사가 된다. */
function speakerOf(line: string, characters: NamedCharacter[]): { speaker: string; text: string } | null {
  const m = SPEAKER_LINE.exec(line);
  if (!m) return null;
  const name = m[1].trim();
  const hit = characters.find((c) => c.name && c.name === name);
  return hit ? { speaker: hit.node_id, text: m[2].trim() } : null;
}

function toBubble(line: string, characters: NamedCharacter[]): CutBubble {
  const named = speakerOf(line, characters);
  if (named) return { speaker: named.speaker, text: named.text, kind: "speech" };
  const quoted = QUOTED_LINE.exec(line);
  // 따옴표만 있고 이름이 없는 대사 — 대사인 것은 알지만 누구인지는 모른다.
  // 화자를 찍어 주지 않는다. 틀린 화자는 빈 화자보다 고치기 어렵다.
  if (quoted) return { speaker: null, text: quoted[1].trim(), kind: "speech" };
  return { speaker: null, text: line.trim(), kind: "narration" };
}

/** 컷에 말한 인물들을 균등 간격으로 세운다 — 초벌 배치. */
function placeSpeakers(bubbles: CutBubble[]): CutCharacter[] {
  const ids: string[] = [];
  for (const b of bubbles) {
    if (b.speaker && !ids.includes(b.speaker)) ids.push(b.speaker);
  }
  return ids.map((node_id, i) => ({ node_id, x: (i + 1) / (ids.length + 1) }));
}

/**
 * 컷 → 그 구역 그림을 만들 설명(초벌).
 *
 * 지문이 장면을 말하고 **인물 묘사가 누가 서 있는지**를 말한다. 전에는 이름만 적었는데
 * 모델은 「리나」를 모른다 — 인물이 빈 채로 그려졌다. 묘사는 노드가 이미 갖고 있고,
 * 무엇을 먹일지는 VN이 정해 뒀다(`characterTraits`).
 *
 * **대사는 넣지 않는다** — 넣으면 그림 안에 글자가 박혀 나오고, 그 위에 말풍선이 또
 * 얹힌다. 접속사도 두지 않는다. 여기 들어가는 말은 작품의 언어이고, 우리가 끼워 넣는
 * 단어는 화면 언어다 — 섞이면 작가가 못 고친다. 쉼표로만 잇는다.
 */
export function cutPrompt(cut: Cut, characters: NamedCharacter[]): string {
  const scene = cut.bubbles.filter((b) => b.kind === "narration").map((b) => b.text);
  const who = cut.characters
    .map((placed) => {
      const known = characters.find((c) => c.node_id === placed.node_id);
      return known?.describe || known?.name;
    })
    .filter((text): text is string => Boolean(text));
  return [...scene, ...who].join(", ");
}

/**
 * 씬 본문 → 컷 초벌. 문단(`\n\n`)이 컷, 문단 안의 줄이 말풍선.
 *
 * 본문이 비어 있으면 컷도 없다. 빈 컷을 만들어 두면 미리보기가 빈 칸을 그리는데,
 * 그건 "아직 안 그렸다"와 "여기는 배경만 있는 컷이다"를 구분할 수 없게 만든다.
 */
export function draftCuts(text: string, characters: NamedCharacter[]): Cut[] {
  const cuts: Cut[] = [];
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  for (const para of paragraphs) {
    const bubbles = para
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => toBubble(l, characters));

    for (let i = 0; i < bubbles.length; i += MAX_BUBBLES_PER_CUT) {
      const slice = bubbles.slice(i, i + MAX_BUBBLES_PER_CUT);
      const cut: Cut = {
        cut_id: `cut_${cuts.length + 1}`,
        background: null,
        characters: placeSpeakers(slice),
        bubbles: slice,
      };
      cuts.push({ ...cut, prompt: cutPrompt(cut, characters) });
    }
  }
  return cuts;
}

/** 새 컷 id — 기존 번호와 겹치지 않게. 지웠다 더해도 되돌아가지 않는다. */
export function nextCutId(cuts: Cut[]): string {
  const max = cuts.reduce((m, c) => {
    const n = Number(/^cut_(\d+)$/.exec(c.cut_id)?.[1]);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `cut_${max + 1}`;
}

/** work 노드가 고른 레이아웃. 모르는 값은 기본으로 — 저장된 쓰레기가 화면을 깨지 않게. */
export function layoutOf(work: Record<string, unknown>): ComicLayout {
  const settings = work.publish_settings as { comic_layout?: unknown } | undefined;
  const value = settings?.comic_layout;
  return LAYOUTS.includes(value as ComicLayout) ? (value as ComicLayout) : DEFAULT_LAYOUT;
}
