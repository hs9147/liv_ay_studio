// 자동 평가 — 무엇을 말하고, 무엇을 말하지 않는가.
//
// 이 모듈에서 가장 위험한 실패는 틀린 결함을 보고하는 쪽이다. 멀쩡한 게임에 "끝나지
// 않는다"가 뜨면 작가는 멀쩡한 규칙을 뜯어고친다. 그래서 검사의 절반은 "계약 픽스처
// 에서 나온 정의에는 결함이 없다고 말하는가"이다.

import { describe, expect, it } from "vitest";

import { assertDefinition } from "../../contract/engine/index";
import avalon from "../../contract/examples/avalon-mini.json";
import checkers from "../../contract/examples/checkers.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import { analyse } from "./analysis";

const def = (raw: unknown) => assertDefinition(raw);

describe("자동 평가", () => {
  it("멀쩡한 게임에는 결함을 보고하지 않는다", () => {
    for (const raw of [ticTacToe, checkers]) {
      const result = analyse(def(raw), { playouts: 10 });
      expect(result.faults).toEqual([]);
      expect(result.finished).toBeGreaterThan(0);
    }
  });

  it("동시 투표 게임을 교착으로 보지 않는다", () => {
    // legalMoves()는 능동 플레이어 것만 준다. 첫 투표자가 표를 내면 그 목록이 비지만
    // 나머지 투표자는 아직 낼 것이 남아 있다 — 그걸 교착으로 세면 아발론·마피아가
    // 전부 깨진 게임으로 보고된다.
    const result = analyse(def(avalon), { playouts: 10 });
    expect(result.faults).toEqual([]);
    expect(result.finished).toBe(10);
  });

  it("같은 정의는 같은 결과를 낸다", () => {
    // 고치지도 않았는데 숫자가 흔들리면 그 숫자를 믿을 이유가 없다.
    const first = analyse(def(ticTacToe), { playouts: 10 });
    const second = analyse(def(ticTacToe), { playouts: 10 });
    expect(second).toEqual(first);
  });

  it("표본이 모자라면 끝나지 않는다고 단정하지 않는다", () => {
    // 예산이 먼저 끝나 두 판밖에 못 둔 큰 게임과, 정말 끝이 없는 게임은 다르다.
    const result = analyse(def(ticTacToe), { playouts: 10, maxTurns: 1, budgetMs: 0 });
    expect(result.playouts).toBe(1);
    expect(result.finished).toBe(0);
    expect(result.faults.map((f) => f.kind)).not.toContain("neverEnds");
    expect(result.warnings.map((w) => w.kind)).toContain("inconclusive");
  });

  it("표본이 충분한데 아무 판도 끝나지 않으면 결함이다", () => {
    const result = analyse(def(ticTacToe), { playouts: 10, maxTurns: 1, budgetMs: 60_000 });
    // maxTurns 1이면 어느 판도 못 끝낸다. 표본은 10판이므로 이번엔 단정한다.
    expect(result.playouts).toBe(10);
    expect(result.faults.map((f) => f.kind)).toContain("neverEnds");
  });

  it("예산이 끝나면 시작한 판만 세고 그만둔다", () => {
    // 예산 밖의 판을 "끝나지 않은 판"으로 세면 없는 결함이 생긴다.
    const result = analyse(def(ticTacToe), { playouts: 40, budgetMs: 0 });
    expect(result.playouts).toBe(1);
    expect(result.finished).toBe(1);
  });

  it("난이도는 분기와 길이에서 나오고 원자료를 같이 남긴다", () => {
    const result = analyse(def(ticTacToe), { playouts: 10 });
    expect(result.branching).toBeGreaterThan(1);
    expect(result.length).toBeGreaterThan(0);
    expect(result.weight).toBeGreaterThanOrEqual(1);
    expect(result.weight).toBeLessThanOrEqual(5);
  });
});
