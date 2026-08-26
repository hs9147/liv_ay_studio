import { describe, expect, it } from "vitest";

import chess from "../../contract/examples/chess.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import azul from "../../contract/examples/azul-mini.json";
import type { GameDefinition } from "../../contract/engine/index";
import { rulebookOf } from "./rulebook";

const def = (x: unknown) => x as GameDefinition;

/** 룰북은 **정의가 말하는 것만** 옮긴다. 여기서 규칙을 해석하기 시작하면 엔진이
 * 읽는 것과 다른 말을 하게 되고, 그 순간 작가는 자기 게임을 잘못 이해한다. */
describe("rulebookOf", () => {
  it("모든 수와 승리 조건이 빠짐없이 나온다", () => {
    const book = rulebookOf(def(chess), "ko");
    const actions = book.sections.find((s) => s.key === "actions");
    const ending = book.sections.find((s) => s.key === "ending");
    // 개수가 맞아야 한다 — 하나라도 빠지면 룰북이 조용히 다른 게임을 설명한다.
    expect(actions!.lines.length).toBe((chess as { moves: unknown[] }).moves.length);
    expect(ending!.lines.length).toBe((chess as { winConditions: unknown[] }).winConditions.length);
  });

  it("승리 조건의 파라미터를 흘리지 않는다", () => {
    // 틱택토의 lineOfN은 n=3이다. n이 빠지면 "줄을 만들면 이긴다"가 되어
    // 오목과 구분되지 않는다.
    const book = rulebookOf(def(ticTacToe), "ko");
    const ending = book.sections.find((s) => s.key === "ending")!;
    expect(ending.lines.some((l) => l.text.includes("n=3"))).toBe(true);
  });

  it("점수 절은 objectives가 있을 때만 선다", () => {
    expect(rulebookOf(def(ticTacToe), "ko").sections.some((s) => s.key === "scoring")).toBe(false);
    expect(rulebookOf(def(azul), "ko").sections.some((s) => s.key === "scoring")).toBe(true);
  });

  it("이름은 화면 언어를 따른다", () => {
    expect(rulebookOf(def(ticTacToe), "ko").title).toBe("틱택토");
    expect(rulebookOf(def(ticTacToe), "en").title).toBe("Tic-tac-toe");
  });

  it("비어 있는 정의도 화면을 무너뜨리지 않는다", () => {
    // 깨진 초안도 저장되는 저장소다. 읽을 것이 없으면 절이 없을 뿐이다.
    const book = rulebookOf(def({ id: "x", players: [] }), "ko");
    expect(book.sections).toEqual([]);
    expect(book.title).toBe("x");
  });

  it("수를 쓸 수 있는 사람이 정해져 있으면 그것도 규칙이다", () => {
    const book = rulebookOf(
      def({ id: "x", players: ["A", "B"], moves: [{ id: "m", rule: "place", players: ["A"] }] }),
      "ko",
    );
    const actions = book.sections.find((s) => s.key === "actions")!;
    // 빠지면 모든 수가 모두에게 열린 것처럼 읽힌다.
    expect(actions.lines[0].text).toContain("[A]");
  });
});

describe("수식어 플래그", () => {
  it("켜진 플래그를 규칙 옆에 적는다 — 이름을 열거하지 않고 정의에서 읽는다", () => {
    // 규칙 이름은 수의 종류만 말한다. hitReturn이 빠지면 루도가 그냥 걷기로 읽힌다.
    const r = rulebookOf(
      {
        moves: [
          { id: "walk", rule: "trackMove", hitReturn: true },
          { id: "plain", rule: "trackMove" },
        ],
      } as never,
      "ko",
    );
    const lines = r.sections.flatMap((s) => s.lines.map((l) => l.text));
    expect(lines[0]).toContain("hitReturn");
    expect(lines[1]).not.toContain("hitReturn");
  });

  it("false인 플래그는 켜진 것이 아니다", () => {
    const r = rulebookOf(
      { moves: [{ id: "walk", rule: "trackMove", hitReturn: false }] } as never,
      "ko",
    );
    expect(r.sections.flatMap((s) => s.lines.map((l) => l.text))[0]).not.toContain("hitReturn");
  });
});
