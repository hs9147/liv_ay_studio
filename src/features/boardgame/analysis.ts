// 자동 평가 — 정의를 실제로 플레이해 보고 나오는 것만 보고한다.
//
// 린트(useDefinitionLint)는 정의가 말이 되는지를 본다: 스키마, 존재하지 않는 참조,
// 지원하지 않는 조합. 통과해도 게임이 성립한다는 뜻은 아니다 — 첫 수부터 둘 수 없는
// 게임, 끝나지 않는 게임, 아무도 이길 수 없는 게임은 전부 린트를 통과한다.
//
// 여기서 하는 일은 하나뿐이다: **벤더링된 참조 엔진으로 판을 여러 번 끝까지 둬 보고,
// 그때 실제로 일어난 일을 센다.** 규칙 의미론을 다시 구현하지 않는다 — 그게 B3가
// 막는 것이고, 두 번째 구현은 이미 C# 런타임 하나로 충분하다.
//
// 표본 추출이므로 판정에 한계가 있다. "끝나지 않는다"는 **이 표본에서** 끝나지
// 않았다는 뜻이고, 그래서 결과에 표본 수를 같이 싣는다. 확률적 결론을 단정으로
// 보여주면 작가가 멀쩡한 게임을 고치기 시작한다.
//
// 재미는 여기서 나오지 않는다. 사람이 공개된 게임을 플레이하고 매긴다.
//
// **결과는 작가만 본다.** 전부 브라우저 안에서 끝나고 서버로 보내지 않는다 — 저장하는
// 순간 "공개된 것"과 "작가가 자기 초안을 두들겨 본 것"이 같은 자리에 놓이고, 그건
// 사람 평가가 공개인 것과 정반대의 물건이다. 여기 엔드포인트를 붙이지 마라.

import {
  applyCommand,
  buildBoard,
  createInitialState,
  legalMoves,
  legalMovesFor,
  type GameDefinition,
  type GameState,
  type LegalMove,
} from "../../contract/engine/index";
import { commandFor } from "./playControls";

/** 지금 실제로 낼 수 있는 수.
 *
 * 보통은 `legalMoves()` — 능동 플레이어의 수 — 가 전부다. 그런데 동시 투표
 * 게임(아발론·마피아)에서는 첫 투표자가 표를 낸 뒤 그 목록이 비고, 나머지 투표자는
 * 아직 낼 것이 남아 있다. 빈 목록만 보고 몰면 멀쩡한 게임이 교착으로 보인다.
 *
 * 그렇다고 항상 전원을 열거하면 반대로 틀린다: `legalMovesFor(p)`는 "p의 차례라면"
 * 둘 수 있는 수여서, 체스에서 백 차례에 흑의 수까지 준다. 그걸 두려고 하면 엔진이
 * 거부한다 — 실제로 픽스처 51개 중 40개가 그렇게 없는 결함을 보고했다.
 *
 * 그래서 폴백이다: 능동 목록이 비었을 때만 전원을 본다. 폴백에서 나온 수는 추측이라
 * `fallback`으로 표시한다 — 그게 거부되면 그건 정의의 결함이 아니라 추측이 틀린
 * 것이고, 능동 목록이 빈 채로 남았다는 뜻이므로 교착으로 센다. */
function playableMoves(
  def: GameDefinition,
  state: GameState,
): { moves: LegalMove[]; fallback: boolean } {
  const active = legalMoves(def, state);
  if (active.length > 0) return { moves: active, fallback: false };
  return { moves: def.players.flatMap((p) => legalMovesFor(def, state, p)), fallback: true };
}

export interface AnalysisIssue {
  /** i18n 키의 마지막 조각. UI가 문구를 고르고, 이 모듈은 문구를 만들지 않는다. */
  kind:
    | "noOpeningMoves"
    | "neverEnds"
    | "deadlock"
    | "rejectedMove"
    | "isolatedNodes"
    | "unusedRules"
    | "inconclusive";
  /** 사람이 읽을 보조 정보(노드 id 목록 등). 문장이 아니다. */
  detail?: string;
}

export interface Analysis {
  /** **실제로** 둬 본 판 수와 그중 끝난 판 수. 아래 수치는 전부 이 표본에서 나온다.
   *  요청한 수가 아니다 — 시간 예산이 먼저 끝나면 여기 적힌 만큼만 돌았다. */
  playouts: number;
  finished: number;
  /** 한 번 둘 때 고를 수 있었던 수의 평균 — 분기 계수. */
  branching: number;
  /** 끝난 판의 평균 길이(커맨드 수). 끝난 판이 없으면 0. */
  length: number;
  /** 추정 난이도 1~5. 아래 weightOf의 식이 전부이며, BGG 웨이트가 아니다. */
  weight: number;
  /** 게임이 성립하지 않는다는 신호. */
  faults: AnalysisIssue[];
  /** 성립은 하지만 의심스러운 것. */
  warnings: AnalysisIssue[];
}

const PLAYOUTS = 40;
const MAX_TURNS = 200;
/** 에디터 버튼 뒤에서 도는 것이므로 시간을 정해 둔다. 체스 한 판을 무작위로 두는 데만
 *  2초 가까이 걸리므로, 예산 없이 돌리면 화면이 30초씩 멈춘다. */
const BUDGET_MS = 3000;
/** 이 아래로는 "끝나지 않는다"고 말하지 않는다. 큰 게임은 예산 안에 몇 판 못 두는데,
 *  두 판 무작위로 두고 끝이 없다고 단정하면 작가가 멀쩡한 게임을 뜯어고치게 된다. */
const MIN_FOR_VERDICT = 8;

/** 엔진과 같은 PRNG. 같은 정의는 같은 분석 결과를 내야 한다 — 작가가 고치지도 않았는데
 *  숫자가 흔들리면 그 숫자를 믿을 이유가 없다. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 분기와 길이에서 1~5를 만든다. 임의의 식이고, 그래서 원자료(branching·length)를
 *  결과에 같이 남긴다 — 숫자 하나만 보여주면 어디서 나왔는지 따질 수 없다. */
function weightOf(branching: number, length: number): number {
  if (branching <= 0) return 1;
  const raw = 1 + Math.log2(branching) / 2 + Math.log2(Math.max(length, 1)) / 4;
  return Math.round(Math.min(5, Math.max(1, raw)) * 10) / 10;
}

/** 인접 관계로 연결 요소를 세어, 나머지 판과 이어지지 않은 노드를 찾는다. */
function isolatedNodes(def: GameDefinition): string[] {
  if (!def.board) return [];
  const board = buildBoard(def);
  if (board.nodes.length < 2) return [];

  const seen = new Set<string>([board.nodes[0]]);
  const queue = [board.nodes[0]];
  while (queue.length) {
    for (const next of board.adjacent(queue.pop()!)) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return board.nodes.filter((n) => !seen.has(n));
}

export function analyse(
  def: GameDefinition,
  opts: { playouts?: number; maxTurns?: number; seed?: number; budgetMs?: number; now?: () => number } = {},
): Analysis {
  const playouts = opts.playouts ?? PLAYOUTS;
  const maxTurns = opts.maxTurns ?? MAX_TURNS;
  const budgetMs = opts.budgetMs ?? BUDGET_MS;
  const now = opts.now ?? (() => Date.now());
  const deadline = now() + budgetMs;
  const faults: AnalysisIssue[] = [];
  const warnings: AnalysisIssue[] = [];

  const initial = createInitialState(def);
  if (playableMoves(def, initial).moves.length === 0 && initial.status === "playing") {
    // 여기서 멈춘다: 첫 수가 없으면 표본을 뽑아도 전부 같은 자리에 서 있을 뿐이다.
    return {
      playouts: 0,
      finished: 0,
      branching: 0,
      length: 0,
      weight: 1,
      faults: [{ kind: "noOpeningMoves" }],
      warnings,
    };
  }

  let finished = 0;
  let decisions = 0;
  let choices = 0;
  let finishedLength = 0;
  let deadlock = false;
  let rejected: string | null = null;
  const rulesSeen = new Set<string>();

  let ran = 0;
  for (let p = 0; p < playouts; p++) {
    // 시작한 판은 끝까지 둔다 — 중간에 자른 판을 "끝나지 않은 판"으로 세면 없는
    // 결함이 생긴다. 예산은 다음 판을 시작할지만 정한다.
    if (ran > 0 && now() >= deadline) break;
    ran++;
    const rng = mulberry32((opts.seed ?? 1) + p * 7919);
    let state: GameState = initial;
    let steps = 0;

    for (let turn = 0; turn < maxTurns; turn++) {
      if (state.status !== "playing") break;

      const { moves: legal, fallback } = playableMoves(def, state);
      if (legal.length === 0) {
        // 아무도 낼 수 없다. noLegalMoves 승리 조건이 있는 게임이면 엔진이 이미
        // 끝냈을 것이므로, 여기 온 것은 판이 멈춘 것이다.
        deadlock = true;
        break;
      }

      decisions++;
      choices += legal.length;
      for (const m of legal) rulesSeen.add(m.rule);

      const move = legal[Math.floor(rng() * legal.length)];
      const cmd = commandFor(move);
      let applied = false;
      if (cmd) {
        try {
          state = applyCommand(def, state, cmd);
          steps++;
          applied = true;
        } catch {
          applied = false;
        }
      }
      if (!applied) {
        // 능동 목록에서 나온 수를 엔진이 거부했다면 규칙 조합의 문제다. 폴백에서
        // 나온 것이면 추측이 틀렸을 뿐이고, 능동 목록은 여전히 비어 있다 — 교착이다.
        if (fallback) deadlock = true;
        else rejected = move.rule;
        break;
      }
    }

    if (state.status === "ended") {
      finished++;
      finishedLength += steps;
    }
  }

  const branching = decisions ? choices / decisions : 0;
  const length = finished ? finishedLength / finished : 0;

  if (rejected) faults.push({ kind: "rejectedMove", detail: rejected });
  if (deadlock) faults.push({ kind: "deadlock" });
  if (finished === 0) {
    if (ran >= MIN_FOR_VERDICT) faults.push({ kind: "neverEnds", detail: `${ran}` });
    else warnings.push({ kind: "inconclusive", detail: `${ran}` });
  }

  const isolated = isolatedNodes(def);
  if (isolated.length) warnings.push({ kind: "isolatedNodes", detail: isolated.join(", ") });

  const declared = new Set((def.moves ?? []).map((m) => m.rule));
  const unused = [...declared].filter((r) => !rulesSeen.has(r));
  if (unused.length) warnings.push({ kind: "unusedRules", detail: unused.join(", ") });

  return {
    playouts: ran,
    finished,
    branching: Math.round(branching * 10) / 10,
    length: Math.round(length),
    weight: weightOf(branching, length),
    faults,
    warnings,
  };
}
