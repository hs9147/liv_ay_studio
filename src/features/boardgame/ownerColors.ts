/**
 * 판 위에서 플레이어를 가르는 색.
 *
 * **정의가 정하는 값이 아니다.** GameDefinition에는 색이 없다 — 이건 studio가
 * "누구의 말인가"를 눈으로 가르려고 붙이는 것이고, Unity 런타임은 자기 팔레트를
 * 따로 쓴다(BoardRenderer). 그래서 계약이 아니라 이 파일이 정본이다.
 *
 * 전에는 StructurePanel과 PlayPanel에 같은 배열이 각각 있었다. 구조 편집기와
 * 검증용 판은 같은 게임의 같은 말을 그리므로, 한쪽만 고치면 편집기에서 파란
 * 말이 플레이에서 빨갛게 나온다(결정 32 — 사본을 만들지 않는다).
 *
 * 값이 토큰이 아닌 이유: 판은 --paper 위에 선다(index.css). 크롬 테마가
 * 무엇이든 배경은 흰 면이므로, 말의 색도 흰 면에서 서로 갈리는 값으로 고정한다.
 * 넷 다 흰 배경에서 WCAG AA를 넘는다.
 */
export const OWNER_COLORS = ["#2563eb", "#dc2626", "#059669", "#d97706"];

/** 이 플레이어의 말 색. 플레이어가 넷을 넘으면 처음부터 다시 돈다. */
export function ownerColor(players: readonly string[], owner: string): string | undefined {
  const i = players.indexOf(owner);
  return i < 0 ? undefined : OWNER_COLORS[i % OWNER_COLORS.length];
}
