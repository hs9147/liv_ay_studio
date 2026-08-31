// 계층이 있는 세계 — 매체 목록 검사들이 함께 쓴다.
//
// 회차를 도입했을 때 검사 475개가 전부 통과했는데도 목록 넷은 시리즈를 섞어 보여 주고
// 있었다. 각 목록의 fixture가 **평평한 세계**였기 때문이다 — 새 화면만 계층을 알았다.
//
// 그래서 관계를 한 벌 만들어 나눠 쓴다. 목록에 시리즈가 서면, 회차에 작품 이름이 안
// 붙으면, 이걸 쓰는 검사가 빨개진다.
import { StudioNode } from "../features/nodes/useNodes";

const node = (over: Partial<StudioNode> & Pick<StudioNode, "type" | "node_id">) =>
  ({ owner_uid: "u", version: 1, order: 0, updated_at: "2026-08-31T00:00:00Z", ...over }) as StudioNode;

/** 담는 그릇 — 씬도 컷도 없다. 목록에 서면 안 된다. */
export const SERIES = node({
  node_id: "nd_series", type: "work", order: 10, title: "은하수 연대기",
  refs: [{ node_id: "nd_ep1" }],
});

/** 회차 — 이것이 발행 단위다. 목록에 「은하수 연대기 · 1화」로 서야 한다. */
export const EPISODE = node({
  node_id: "nd_ep1", type: "work", order: 0, title: "1화",
  refs: [{ node_id: "nd_ep_scene" }],
});

export const EPISODE_SCENE = node({
  node_id: "nd_ep_scene", type: "scene", order: 0, title: "회차 씬",
  cuts: [{ cut_id: "c1", background: null, characters: [], bubbles: [] }],
  shots: [{
    shot_id: "s1", cut_id: "c1", background: null, characters: [],
    camera: "still", seconds: 3, speaker: null, text: "회차 대사",
  }],
});

/** 이 셋을 기존 fixture에 이어 붙이면 그 세계에 계층이 생긴다. */
export const HIERARCHY = [SERIES, EPISODE, EPISODE_SCENE];

/** 목록에 서야 하는 이름. */
export const EPISODE_LABEL = "은하수 연대기 · 1화";
/** 담는 작품의 이름 — 목록에 서면 안 된다. */
export const SERIES_LABEL = "은하수 연대기";
