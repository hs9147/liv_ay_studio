// 화면을 구역으로 나눈다 — 한 장 안에서 어느 컷이 어디를 차지하는가.
//
// 이 규칙은 여태 두 곳에 있었다: 미리보기의 CSS 그리드와 굽기의 상자 계산. 컷마다
// 폭이 같을 때는 두 벌이 우연히 맞았지만, 한 줄을 통으로 쓰는 컷이 생기면 반드시
// 어긋난다 — 그리고 **어긋난 것을 작가는 발행하고 나서야 본다.** 그래서 비율만
// 돌려주는 순수 함수로 한 곳에 둔다. 픽셀로 바꾸는 것은 부르는 쪽 몫이다.
import { ComicLayout, Cut } from "./cuts";

/** 한 행에 나란히 놓는 컷 수 상한(장별). */
export const MAX_CUTS_PER_ROW = 2;
/** 장별 한 장에 담는 행 수. 행마다 1~2컷이므로 한 장은 2~4컷이 된다. */
export const ROWS_PER_PAGE = 2;

/**
 * 컷을 행으로 묶는다.
 *
 * 세로 스크롤은 **언제나 한 컷이 한 행**이다 — 스크롤로 읽는 화면에서 반쪽 컷은
 * 읽는 리듬을 끊는다. 장별만 `wide`가 의미를 갖는다: 켜면 그 컷이 행을 혼자 쓴다.
 */
export function rowsOf(cuts: Cut[], layout: ComicLayout): Cut[][] {
  if (layout === "webtoon") return cuts.map((cut) => [cut]);

  const rows: Cut[][] = [];
  for (const cut of cuts) {
    const last = rows[rows.length - 1];
    const joins = last && !cut.wide && !last[0].wide && last.length < MAX_CUTS_PER_ROW;
    if (joins) last.push(cut);
    else rows.push([cut]);
  }
  return rows;
}

/** 한 장에 무엇이 들어가는가. 장 경계는 **행 경계에 걸린다** — 행이 두 장에 걸치면
 *  한 줄로 짠 연출이 반으로 잘린다. */
export function pagesOf(cuts: Cut[], layout: ComicLayout): Cut[][] {
  const rows = rowsOf(cuts, layout);
  if (layout === "webtoon") return rows;

  const pages: Cut[][] = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) {
    pages.push(rows.slice(i, i + ROWS_PER_PAGE).flat());
  }
  return pages;
}

export interface Panel {
  cut: Cut;
  /** 장 안에서 차지하는 구역 — 0~1 비율. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 한 장의 컷들 → 각자의 구역. 행은 높이를 균등하게 나누고, 행 안에서 폭을 나눈다. */
export function panelsOf(pageCuts: Cut[], layout: ComicLayout): Panel[] {
  const rows = rowsOf(pageCuts, layout);
  const h = 1 / rows.length;
  return rows.flatMap((row, r) =>
    row.map((cut, c) => ({ cut, x: c / row.length, y: r * h, w: 1 / row.length, h })),
  );
}
