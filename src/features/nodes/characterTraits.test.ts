// 인물 묘사 — 무엇을 그림에 먹이고, 무엇을 빼는가.
import { describe, expect, it } from "vitest";

import { characterTraits, describeCharacter } from "./characterTraits";
import { StudioNode } from "./useNodes";

const character = (staticFields: Record<string, unknown>) =>
  ({
    node_id: "nd_c", type: "character", owner_uid: "u", version: 1, order: 0,
    updated_at: "t", static: staticFields,
  }) as StudioNode;

describe("인물 묘사", () => {
  it("VN이 그림에 먹이는 여섯을 그 순서로 잇는다", () => {
    // 순서까지 VN의 character_prompt를 따른다 — 다시 고르면 사본이 하나 더 생긴다.
    expect(characterTraits(character({
      atmosphere: "쓸쓸한", skin_tone: "창백한", body_type: "마른",
      appearance: "처진 눈고리", race: "인간", age_group: "청년",
      // 그림과 무관한 것은 안 넣는다.
      personality: "다정함", job: "기사", speech_style: "존댓말",
    }))).toEqual(["청년", "인간", "처진 눈고리", "마른", "창백한", "쓸쓸한"]);
  });

  it("비어 있는 필드는 조용히 뺀다", () => {
    // 실측에서 body_type·skin_tone은 36명 전원 비어 있었다. 「없음」이라고 적어 넣으면
    // 그게 그대로 그림에 들어간다.
    expect(characterTraits(character({
      race: "인간", appearance: "", body_type: "   ", skin_tone: undefined,
    }))).toEqual(["인간"]);
  });

  it("문자열이 아닌 값은 먹이지 않는다", () => {
    expect(characterTraits(character({ race: 3, appearance: { a: 1 }, atmosphere: "고요한" })))
      .toEqual(["고요한"]);
  });

  it("static이 없어도 깨지지 않는다", () => {
    expect(characterTraits(undefined)).toEqual([]);
    expect(characterTraits({ node_id: "x" } as StudioNode)).toEqual([]);
  });
});

describe("프롬프트에 적는 꼴", () => {
  it("이름 뒤에 묘사를 괄호로 — 작가가 누구인지 알아야 고친다", () => {
    expect(describeCharacter(character({ race: "인간", appearance: "붉은 머리" }), "리나"))
      .toBe("리나(인간, 붉은 머리)");
  });

  it("묘사가 없으면 이름만 — 여태까지와 같다", () => {
    expect(describeCharacter(character({}), "리나")).toBe("리나");
  });
});
