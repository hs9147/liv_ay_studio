// 컷 초벌 — 무엇을 끊고, 무엇을 **찍지 않는가**.
//
// 초벌이 틀린 화자를 찍으면 작가는 그걸 찾아 지워야 한다. 빈 화자보다 나쁘다.
// 여기 검사의 절반은 "안 하는 것"에 대한 것이다.
import { describe, expect, it } from "vitest";

import { MAX_BUBBLES_PER_CUT, cutPrompt, draftCuts, layoutOf, nextCutId } from "./cuts";

const CHARS = [
  { node_id: "nd_c1", name: "리나" },
  { node_id: "nd_c2", name: "세라" },
];

describe("컷 초벌", () => {
  it("문단 하나가 컷 하나가 된다", () => {
    const cuts = draftCuts("비가 내렸다.\n\n문이 열렸다.", CHARS);
    expect(cuts).toHaveLength(2);
    expect(cuts.map((c) => c.bubbles[0].text)).toEqual(["비가 내렸다.", "문이 열렸다."]);
  });

  it("`이름: 대사`는 그 인물의 말풍선이 된다", () => {
    const [cut] = draftCuts("리나: 늦었어.", CHARS);
    expect(cut.bubbles[0]).toEqual({ speaker: "nd_c1", text: "늦었어.", kind: "speech" });
  });

  it("아는 인물이 아니면 대사로 보지 않는다", () => {
    // "그날 밤: 비가 내렸다"를 대사로 만들면 지문이 통째로 말풍선이 된다.
    const [cut] = draftCuts("그날 밤: 비가 내렸다.", CHARS);
    expect(cut.bubbles[0]).toEqual({
      speaker: null, text: "그날 밤: 비가 내렸다.", kind: "narration",
    });
  });

  it("따옴표만 있는 대사는 화자를 비운다 — 찍지 않는다", () => {
    const [cut] = draftCuts("“누구세요?”", CHARS);
    expect(cut.bubbles[0].kind).toBe("speech");
    expect(cut.bubbles[0].speaker).toBeNull();
    expect(cut.bubbles[0].text).toBe("누구세요?");
  });

  it("말한 인물을 컷에 균등 간격으로 세운다", () => {
    const [cut] = draftCuts("리나: 늦었어.\n세라: 미안.", CHARS);
    expect(cut.characters).toEqual([
      { node_id: "nd_c1", x: 1 / 3 },
      { node_id: "nd_c2", x: 2 / 3 },
    ]);
  });

  it("같은 인물이 두 번 말해도 한 번만 세운다", () => {
    const [cut] = draftCuts("리나: 늦었어.\n리나: 정말로.", CHARS);
    expect(cut.characters).toEqual([{ node_id: "nd_c1", x: 0.5 }]);
  });

  it("말풍선이 넘치면 다음 컷으로 흘린다", () => {
    const lines = Array.from({ length: MAX_BUBBLES_PER_CUT + 1 }, (_, i) => `리나: ${i}`).join("\n");
    const cuts = draftCuts(lines, CHARS);
    expect(cuts).toHaveLength(2);
    expect(cuts[0].bubbles).toHaveLength(MAX_BUBBLES_PER_CUT);
    expect(cuts[1].bubbles).toHaveLength(1);
    expect(cuts.map((c) => c.cut_id)).toEqual(["cut_1", "cut_2"]);
  });

  it("배경은 비워 둔다 — 고르는 것은 작가다", () => {
    expect(draftCuts("비가 내렸다.", CHARS)[0].background).toBeNull();
  });

  it("본문이 없으면 컷도 없다", () => {
    expect(draftCuts("", CHARS)).toEqual([]);
    expect(draftCuts("\n\n   \n\n", CHARS)).toEqual([]);
  });
});

describe("컷 id", () => {
  it("지웠다 더해도 번호가 되돌아가지 않는다", () => {
    const cuts = draftCuts("가.\n\n나.\n\n다.", CHARS);      // cut_1..cut_3
    const afterDelete = [cuts[0], cuts[2]];                   // cut_2를 지움
    expect(nextCutId(afterDelete)).toBe("cut_4");
  });

  it("컷이 없으면 첫 번호", () => {
    expect(nextCutId([])).toBe("cut_1");
  });
});

describe("구역 그림 설명", () => {
  it("지문이 장면을 말하고 인물 묘사가 뒤를 잇는다", () => {
    const [cut] = draftCuts("비가 내렸다.\n리나: 늦었어.", CHARS);
    expect(cut.prompt).toBe("비가 내렸다., 리나");
  });

  it("묘사가 있으면 이름 대신 묘사를 적는다 — 모델은 이름을 모른다", () => {
    const described = [{ node_id: "nd_c1", name: "리나", describe: "리나(인간, 붉은 머리)" }];
    const [cut] = draftCuts("리나: 늦었어.", described);
    expect(cut.prompt).toBe("리나(인간, 붉은 머리)");
  });

  it("대사는 넣지 않는다 — 그림에 글자가 박혀 나온다", () => {
    const [cut] = draftCuts("리나: 늦었어.", CHARS);
    expect(cut.prompt).toBe("리나");
    expect(cut.prompt).not.toContain("늦었어");
  });

  it("모르는 인물은 이름 대신 아무것도 적지 않는다", () => {
    // node_id를 프롬프트에 흘리면 그림 설명에 정체불명의 식별자가 섞인다.
    const cut = {
      cut_id: "cut_1", background: null,
      characters: [{ node_id: "nd_zzz", x: 0.5 }], bubbles: [],
    };
    expect(cutPrompt(cut, CHARS)).toBe("");
  });
});

describe("레이아웃", () => {
  it("고른 값을 그대로 쓴다", () => {
    expect(layoutOf({ publish_settings: { comic_layout: "comics" } })).toBe("comics");
  });

  it("모르는 값·빈 값은 세로 스크롤", () => {
    expect(layoutOf({})).toBe("webtoon");
    expect(layoutOf({ publish_settings: { comic_layout: "flipbook" } })).toBe("webtoon");
  });
});
