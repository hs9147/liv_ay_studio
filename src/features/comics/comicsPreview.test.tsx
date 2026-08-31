// 미리보기 — 같은 컷이 두 레이아웃에서 어떻게 앉는가.
//
// 요점은 **레이아웃이 데이터를 바꾸지 않는다**는 것이다. 세로 스크롤에서 본 컷과
// 장별에서 본 컷이 다르면 그건 미리보기가 아니라 변환이다.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import i18n from "../../i18n";
import { StudioNode } from "../nodes/useNodes";
import { ComicsPreview } from "./ComicsPreview";
import { Cut } from "./cuts";

const BG = {
  node_id: "nd_bg", type: "asset", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", kind: "background", gcs_url: "https://x/bg.png",
} as StudioNode;
const FACE = {
  node_id: "nd_face", type: "asset", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", kind: "character_base", gcs_url: "https://x/rina.png",
} as StudioNode;
const RINA = {
  node_id: "nd_c1", type: "character", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", static: { name: "리나", base_image: "nd_face" },
} as StudioNode;
const NO_IMAGE = {
  node_id: "nd_c2", type: "character", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", static: { name: "세라" },
} as StudioNode;

const byId = new Map([BG, FACE, RINA, NO_IMAGE].map((n) => [n.node_id, n]));

function cut(i: number, over: Partial<Cut> = {}): Cut {
  return {
    cut_id: `cut_${i}`,
    background: "nd_bg",
    characters: [{ node_id: "nd_c1", x: 0.25 }],
    bubbles: [{ speaker: "nd_c1", text: `${i}번 대사`, kind: "speech" }],
    ...over,
  };
}

describe("컷 미리보기", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
  });

  it("세로 스크롤은 컷을 한 줄로 죽 잇는다 — 장이 없다", () => {
    const { container } = render(
      <ComicsPreview cuts={[cut(1), cut(2), cut(3)]} layout="webtoon" byId={byId} />,
    );
    expect(container.querySelectorAll(".cut-frame")).toHaveLength(3);
    expect(container.querySelectorAll(".comic-page")).toHaveLength(0);
  });

  it("장별은 넷씩 끊고 장 번호를 붙인다", () => {
    const cuts = Array.from({ length: 5 }, (_, i) => cut(i + 1));
    const { container } = render(<ComicsPreview cuts={cuts} layout="comics" byId={byId} />);

    expect(container.querySelectorAll(".comic-page")).toHaveLength(2);
    expect(screen.getByText(i18n.t("comics.page", { page: 2 }))).toBeInTheDocument();
    // 끊었다고 컷이 늘거나 줄지 않는다.
    expect(container.querySelectorAll(".cut-frame")).toHaveLength(5);
  });

  it("장별은 한 행에 둘씩 앉힌다", () => {
    const { container } = render(
      <ComicsPreview cuts={[cut(1), cut(2), cut(3)]} layout="comics" byId={byId} />,
    );
    const rows = [...container.querySelectorAll(".cut-row")];
    expect(rows.map((r) => r.querySelectorAll(".cut-frame").length)).toEqual([2, 1]);
  });

  it("한 줄을 통으로 쓰는 컷은 그 행을 혼자 쓴다", () => {
    const { container } = render(
      <ComicsPreview
        cuts={[cut(1, { wide: true }), cut(2), cut(3)]}
        layout="comics"
        byId={byId}
      />,
    );
    const rows = [...container.querySelectorAll(".cut-row")];
    expect(rows.map((r) => r.querySelectorAll(".cut-frame").length)).toEqual([1, 2]);
  });

  it("장 비율은 굽는 크기에서 온다 — 화면이 따로 정하지 않는다", () => {
    const { container } = render(
      <ComicsPreview cuts={[cut(1), cut(2), cut(3), cut(4)]} layout="comics" byId={byId} />,
    );
    // 1200 × (600×2) — 두 행짜리 장.
    expect(container.querySelector<HTMLElement>(".comic-sheet")?.style.aspectRatio)
      .toBe("1200 / 1200");
  });

  it("두 레이아웃이 같은 대사를 보여준다", () => {
    const cuts = [cut(1), cut(2)];
    const strip = render(<ComicsPreview cuts={cuts} layout="webtoon" byId={byId} />);
    const lines = [...strip.container.querySelectorAll(".cut-lines")].map((n) => n.textContent);
    strip.unmount();

    const pages = render(<ComicsPreview cuts={cuts} layout="comics" byId={byId} />);
    expect([...pages.container.querySelectorAll(".cut-lines")].map((n) => n.textContent)).toEqual(lines);
  });

  it("인물을 x 위치에 세운다", () => {
    const { container } = render(
      <ComicsPreview cuts={[cut(1, { characters: [{ node_id: "nd_c1", x: 0.75 }] })]}
        layout="webtoon" byId={byId} />,
    );
    expect(container.querySelector<HTMLElement>(".cut-actor")?.style.left).toBe("75%");
    expect(screen.getByAltText("리나")).toHaveAttribute("src", "https://x/rina.png");
  });

  it("이관해 온 인물은 base_image_url로 선다 — asset 노드가 돌아오지 않는다", () => {
    // 발행이 asset 노드를 되돌려 주지 않아, 이관한 인물은 URL만 들고 온다.
    const imported = {
      node_id: "nd_c3", type: "character", owner_uid: "u", version: 1, order: 0,
      updated_at: "t", static: { name: "이관된 인물", base_image_url: "https://x/imported.png" },
    } as StudioNode;
    render(
      <ComicsPreview
        cuts={[cut(1, { characters: [{ node_id: "nd_c3", x: 0.5 }] })]}
        layout="webtoon"
        byId={new Map([...byId, [imported.node_id, imported]])}
      />,
    );
    expect(screen.getByAltText("이관된 인물")).toHaveAttribute("src", "https://x/imported.png");
  });

  it("그림이 없는 인물은 이름으로 세운다 — 조용히 빠지지 않는다", () => {
    render(
      <ComicsPreview cuts={[cut(1, { characters: [{ node_id: "nd_c2", x: 0.5 }] })]}
        layout="webtoon" byId={byId} />,
    );
    expect(screen.getByText("세라")).toBeInTheDocument();
  });

  it("배경이 없으면 없다고 말한다", () => {
    render(<ComicsPreview cuts={[cut(1, { background: null })]} layout="webtoon" byId={byId} />);
    expect(screen.getByText(i18n.t("cuts.noBackground"))).toBeInTheDocument();
  });

  it("지문과 대사를 다르게 그린다", () => {
    const { container } = render(
      <ComicsPreview
        cuts={[cut(1, { bubbles: [
          { speaker: null, text: "비가 내렸다", kind: "narration" },
          { speaker: null, text: "누구세요?", kind: "speech" },
        ] })]}
        layout="webtoon"
        byId={byId}
      />,
    );
    expect(container.querySelector(".cut-narration")?.textContent).toBe("비가 내렸다");
    // 화자를 못 정한 대사도 말풍선이다 — 지문으로 접히면 초벌이 안 것을 잃는다.
    expect(container.querySelector(".cut-bubble-view")?.textContent).toBe("누구세요?");
  });

  it("컷이 없으면 그렇다고 말한다", () => {
    render(<ComicsPreview cuts={[]} layout="comics" byId={byId} />);
    expect(screen.getByText(i18n.t("comics.noCuts"))).toBeInTheDocument();
  });
});
