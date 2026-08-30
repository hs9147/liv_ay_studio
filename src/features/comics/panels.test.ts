// 구역 나누기 — 한 장에 무엇이 들어가고, 각 컷이 어디를 차지하는가.
//
// 여기가 틀리면 미리보기와 굽기가 **함께** 틀린다(둘 다 이 함수를 쓴다). 그래서
// 검사는 화면이 아니라 비율을 본다.
import { describe, expect, it } from "vitest";

import { Cut } from "./cuts";
import { MAX_CUTS_PER_ROW, ROWS_PER_PAGE, pagesOf, panelsOf, rowsOf } from "./panels";

function cut(id: string, over: Partial<Cut> = {}): Cut {
  return { cut_id: id, background: null, characters: [], bubbles: [], ...over };
}

const ids = (rows: Cut[][]) => rows.map((row) => row.map((c) => c.cut_id));

describe("행 나누기", () => {
  it("세로 스크롤은 한 컷이 한 행이다 — 반쪽 컷은 스크롤을 끊는다", () => {
    expect(ids(rowsOf([cut("a"), cut("b")], "webtoon"))).toEqual([["a"], ["b"]]);
  });

  it("세로 스크롤에서는 wide를 보지 않는다", () => {
    expect(ids(rowsOf([cut("a", { wide: true }), cut("b")], "webtoon"))).toEqual([["a"], ["b"]]);
  });

  it("장별은 둘씩 한 행에 앉힌다", () => {
    expect(ids(rowsOf([cut("a"), cut("b"), cut("c")], "comics")))
      .toEqual([["a", "b"], ["c"]]);
  });

  it("wide 컷은 행을 혼자 쓴다", () => {
    expect(ids(rowsOf([cut("a"), cut("b", { wide: true }), cut("c")], "comics")))
      .toEqual([["a"], ["b"], ["c"]]);
  });

  it("wide 다음 컷이 그 행에 끼어들지 않는다", () => {
    expect(ids(rowsOf([cut("a", { wide: true }), cut("b"), cut("c")], "comics")))
      .toEqual([["a"], ["b", "c"]]);
  });
});

describe("장 나누기", () => {
  it("장별 한 장은 두 행 — 기본 폭이면 넉 장까지 든다", () => {
    const cuts = [1, 2, 3, 4, 5].map((n) => cut(`c${n}`));
    expect(pagesOf(cuts, "comics").map((p) => p.length)).toEqual([4, 1]);
  });

  it("wide가 섞이면 한 장이 세 컷이 된다", () => {
    // 기획서 §5.3의 "페이지당 3~5컷"이 이 조합에서 나온다.
    const cuts = [cut("a", { wide: true }), cut("b"), cut("c"), cut("d")];
    expect(pagesOf(cuts, "comics").map((p) => p.map((x) => x.cut_id)))
      .toEqual([["a", "b", "c"], ["d"]]);
  });

  it("장 경계는 행을 자르지 않는다", () => {
    // 한 줄로 짠 연출이 두 장에 걸치면 반으로 잘린다.
    const cuts = [1, 2, 3, 4, 5, 6].map((n) => cut(`c${n}`));
    for (const page of pagesOf(cuts, "comics")) {
      expect(rowsOf(page, "comics").length).toBeLessThanOrEqual(ROWS_PER_PAGE);
      for (const row of rowsOf(page, "comics")) {
        expect(row.length).toBeLessThanOrEqual(MAX_CUTS_PER_ROW);
      }
    }
  });

  it("세로 스크롤은 컷 하나가 한 장이다", () => {
    expect(pagesOf([cut("a"), cut("b"), cut("c")], "webtoon")).toHaveLength(3);
  });

  it("컷이 없으면 장도 없다", () => {
    expect(pagesOf([], "comics")).toEqual([]);
    expect(pagesOf([], "webtoon")).toEqual([]);
  });
});

describe("구역", () => {
  it("한 컷짜리 장은 구역이 장 전체다", () => {
    expect(panelsOf([cut("a")], "webtoon"))
      .toEqual([{ cut: cut("a"), x: 0, y: 0, w: 1, h: 1 }]);
  });

  it("나란한 두 컷은 폭을 반씩 나눈다", () => {
    const panels = panelsOf([cut("a"), cut("b")], "comics");
    expect(panels.map((p) => [p.x, p.w])).toEqual([[0, 0.5], [0.5, 0.5]]);
    expect(panels.every((p) => p.h === 1)).toBe(true);
  });

  it("두 행이면 높이를 반씩 나눈다", () => {
    const panels = panelsOf([1, 2, 3, 4].map((n) => cut(`c${n}`)), "comics");
    expect(panels.map((p) => p.y)).toEqual([0, 0, 0.5, 0.5]);
    expect(panels.every((p) => p.h === 0.5)).toBe(true);
  });

  it("wide 컷은 그 행의 폭을 통으로 쓴다", () => {
    const panels = panelsOf([cut("a", { wide: true }), cut("b"), cut("c")], "comics");
    expect(panels[0]).toMatchObject({ x: 0, w: 1, h: 0.5 });
    expect(panels[1]).toMatchObject({ x: 0, w: 0.5, y: 0.5 });
  });

  it("구역이 겹치지 않고 장을 다 덮는다", () => {
    const panels = panelsOf([cut("a", { wide: true }), cut("b"), cut("c")], "comics");
    const area = panels.reduce((sum, p) => sum + p.w * p.h, 0);
    expect(area).toBeCloseTo(1);
  });
});
