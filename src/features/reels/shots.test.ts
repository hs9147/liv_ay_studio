// 샷 초벌 — 컷에서 무엇을 그대로 들고 오고, 길이는 어디까지 말할 수 있는가.
import { describe, expect, it } from "vitest";

import { Cut } from "../comics/cuts";
import { SHORTS_LIMIT_SECONDS, draftShots, estimateSeconds, nextShotId, timeline } from "./shots";

function cut(id: string, bubbles: Cut["bubbles"]): Cut {
  return {
    cut_id: id,
    background: "nd_bg",
    characters: [{ node_id: "nd_c1", x: 0.25 }],
    bubbles,
  };
}

describe("샷 초벌", () => {
  it("말풍선 하나가 샷 하나가 된다", () => {
    const shots = draftShots([
      cut("cut_1", [
        { speaker: "nd_c1", text: "늦었어.", kind: "speech" },
        { speaker: null, text: "문이 닫혔다.", kind: "narration" },
      ]),
    ]);
    expect(shots.map((s) => s.text)).toEqual(["늦었어.", "문이 닫혔다."]);
    expect(shots.map((s) => s.speaker)).toEqual(["nd_c1", null]);
    expect(shots.map((s) => s.shot_id)).toEqual(["shot_1", "shot_2"]);
  });

  it("배경·인물 배치를 컷에서 그대로 들고 온다 — 다시 시키지 않는다", () => {
    const [shot] = draftShots([cut("cut_1", [{ speaker: null, text: "비.", kind: "narration" }])]);
    expect(shot.background).toBe("nd_bg");
    expect(shot.characters).toEqual([{ node_id: "nd_c1", x: 0.25 }]);
    expect(shot.cut_id).toBe("cut_1");
  });

  it("말풍선 없는 컷도 샷 하나를 낸다", () => {
    // 빼면 컷 수와 샷 수가 조용히 어긋난다 — 배경만 보여 주는 호흡이 사라진다.
    const shots = draftShots([cut("cut_1", []), cut("cut_2", [{ speaker: null, text: "그리고.", kind: "narration" }])]);
    expect(shots).toHaveLength(2);
    expect(shots[0].text).toBe("");
  });

  it("카메라는 전부 still — 초벌이 연출을 찍지 않는다", () => {
    const shots = draftShots([cut("cut_1", [
      { speaker: "nd_c1", text: "늦었어.", kind: "speech" },
      { speaker: null, text: "비가 내렸다.", kind: "narration" },
    ])]);
    expect(shots.every((s) => s.camera === "still")).toBe(true);
  });

  it("컷이 없으면 샷도 없다", () => {
    expect(draftShots([])).toEqual([]);
  });
});

describe("길이 추정", () => {
  it("글자 수에 비례한다", () => {
    expect(estimateSeconds("가".repeat(25))).toBe(5);
  });

  it("짧은 대사도 최소 길이는 준다", () => {
    // 0초짜리 샷은 렌더에서 사라진다.
    expect(estimateSeconds("응")).toBe(2);
    expect(estimateSeconds("")).toBe(2);
  });

  it("한 샷이 무한정 길어지지 않는다", () => {
    // 명세의 클립은 4~5초다 — 한 샷이 그보다 훨씬 길면 클립 하나로 안 나온다.
    expect(estimateSeconds("가".repeat(500))).toBe(8);
  });
});

describe("타임라인", () => {
  it("샷마다 시작 시각을 붙이고 총 길이를 낸다", () => {
    const shots = draftShots([cut("cut_1", [
      { speaker: null, text: "가".repeat(25), kind: "narration" },   // 5초
      { speaker: null, text: "응", kind: "narration" },              // 2초
    ])]);
    const { entries, total } = timeline(shots);
    expect(entries.map((e) => e.start)).toEqual([0, 5]);
    expect(total).toBe(7);
  });

  it("샷이 없으면 0초", () => {
    expect(timeline([])).toEqual({ entries: [], total: 0 });
  });

  it("쇼츠 관례 길이는 상수로 둔다", () => {
    expect(SHORTS_LIMIT_SECONDS).toBe(60);
  });
});

describe("샷 id", () => {
  it("지웠다 더해도 번호가 되돌아가지 않는다", () => {
    const shots = draftShots([cut("cut_1", [
      { speaker: null, text: "가", kind: "narration" },
      { speaker: null, text: "나", kind: "narration" },
    ])]);
    expect(nextShotId([shots[0]])).toBe("shot_2");
    expect(nextShotId(shots)).toBe("shot_3");
    expect(nextShotId([])).toBe("shot_1");
  });
});
