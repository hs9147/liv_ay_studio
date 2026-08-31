// 인물 노드 → 그림에 적을 말.
//
// 스튜디오는 인물 노드를 **이름표로만** 쓰고 있었다. 구역 그림 프롬프트에 적히는 것이
// 「리나」였는데, 모델은 리나를 모른다 — 인물 묘사가 사실상 비어 있는 채로 그려졌다.
//
// 그런데 노드는 이미 알고 있다. 스튜디오 인물 `static`은 VN의 `CharacterStatic`과 같은
// 스키마다(같은 추출기가 낳는다). **무엇을 그림에 먹일지도 VN이 이미 정해 뒀다** —
// `prompt_gen_service.character_prompt`가 고르는 그 여섯이고, 순서까지 그대로 옮긴다.
// 여기서 다시 고르면 같은 규칙의 사본이 하나 더 생긴다.
import { StudioNode } from "./useNodes";

/** VN이 인물 그림에 먹이는 필드와 그 순서(`character_prompt`). */
const TRAIT_FIELDS = ["age_group", "race", "appearance", "body_type", "skin_tone", "atmosphere"] as const;

/**
 * 그림 프롬프트에 넣을 인물 묘사. 없는 필드는 **조용히 뺀다.**
 *
 * 추출기가 채우지 못한 자리가 흔하다(실측: `body_type`·`skin_tone`은 36명 전원 비어
 * 있었다). 빈 값을 「없음」이라고 적어 넣으면 그게 그대로 그림에 들어간다.
 */
export function characterTraits(node: StudioNode | undefined): string[] {
  const uc = node?.static as Record<string, unknown> | undefined;
  if (!uc) return [];
  return TRAIT_FIELDS
    .map((field) => uc[field])
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());
}

/**
 * 이름 + 묘사. 묘사가 없으면 이름만 — 그때는 지금까지와 같다.
 *
 * 이름을 남기는 까닭은 작가가 프롬프트를 읽고 고칠 때 **누구를 말하는지** 알아야
 * 하기 때문이다. 모델에게는 쓸모없어도 작가에게는 그것이 손잡이다.
 */
export function describeCharacter(node: StudioNode | undefined, name: string): string {
  const traits = characterTraits(node);
  return traits.length > 0 ? `${name}(${traits.join(", ")})` : name;
}
