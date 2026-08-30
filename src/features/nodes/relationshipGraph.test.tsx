// 관계도 — 인물이 작품별 집합으로 앉고, 집합이 자기 이름을 말한다.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { RelationshipGraph } from "./RelationshipGraph";

const RINA = {
  node_id: "nd_c1", type: "character", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", static: { name: "리나" },
  variables: [{ order: 0, delta: { relationships: { nd_c2: { hostility: 2 } } } }],
};
const SERA = {
  node_id: "nd_c2", type: "character", owner_uid: "u", version: 1, order: 1,
  updated_at: "t", static: { name: "세라" },
};
const LOOSE = {
  node_id: "nd_c3", type: "character", owner_uid: "u", version: 1, order: 2,
  updated_at: "t", static: { name: "떠도는 인물" },
};
const FACE = {
  node_id: "nd_face", type: "asset", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", kind: "character_closeup", gcs_url: "https://x/rina-face.png",
};
const WORK = {
  node_id: "nd_w", type: "work", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", title: "달빛 아래", refs: [{ node_id: "nd_c1" }, { node_id: "nd_c2" }],
};

function renderGraph(nodes: unknown[]) {
  vi.mocked(api).mockImplementation((path: string) => {
    if (path.includes("/studio/nodes?type=")) {
      const type = path.split("type=")[1];
      return Promise.resolve((nodes as { type: string }[]).filter((n) => n.type === type));
    }
    return Promise.resolve(nodes);
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RelationshipGraph />
    </QueryClientProvider>,
  );
}

describe("캐릭터 관계도", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("집합이 작품 이름을 달고 선다", async () => {
    renderGraph([RINA, SERA, WORK]);
    expect(await screen.findByText("달빛 아래")).toBeInTheDocument();
  });

  it("어느 작품에도 안 묶인 인물은 그렇다고 말하는 집합에 모인다", async () => {
    // 이름 없는 집합에 넣으면 작가는 그 인물이 어느 작품 것인지 물을 데가 없다.
    renderGraph([RINA, SERA, LOOSE, WORK]);
    expect(await screen.findByText(i18n.t("graph.noWork"))).toBeInTheDocument();
  });

  it("집합이 늘면 그리는 판도 넓어진다", async () => {
    const { container, rerender } = renderGraph([RINA, SERA, WORK]);
    await screen.findByText("달빛 아래");
    const one = container.querySelector("svg")!.getAttribute("viewBox");

    renderGraph([RINA, SERA, LOOSE, WORK]);
    await screen.findByText(i18n.t("graph.noWork"));
    const two = screen.getAllByRole("img")[1].getAttribute("viewBox");

    expect(two).not.toBe(one);
    rerender(<div />);
  });

  it("작품을 가로지르는 관계선도 그린다", async () => {
    // 인물이 두 집합에 나뉘어도 둘 사이의 선은 남아야 한다 — 그게 정보다.
    const { container } = renderGraph([RINA, SERA, WORK]);
    await screen.findByText("달빛 아래");
    expect(container.querySelectorAll("line.edge-hostile")).toHaveLength(1);
  });

  it("클로즈업이 있으면 노드에 얼굴을 세운다", async () => {
    const withFace = { ...RINA, static: { ...RINA.static, closeup_image: "nd_face" } };
    const { container } = renderGraph([withFace, SERA, FACE, WORK]);
    await screen.findByText("달빛 아래");

    const faces = container.querySelectorAll("image");
    expect(faces).toHaveLength(1);
    expect(faces[0].getAttribute("href")).toBe("https://x/rina-face.png");
  });

  it("얼굴이 있어도 이름은 남는다", async () => {
    // 얼굴만으로는 누구인지 말하지 못하고, 그림이 없는 인물과 나란히 읽혀야 한다.
    const withFace = { ...RINA, static: { ...RINA.static, closeup_image: "nd_face" } };
    renderGraph([withFace, SERA, FACE, WORK]);
    expect(await screen.findByText("리나")).toBeInTheDocument();
    expect(screen.getByText("세라")).toBeInTheDocument();
  });

  it("클로즈업이 없으면 노드는 그냥 원이다", async () => {
    const { container } = renderGraph([RINA, SERA, WORK]);
    await screen.findByText("달빛 아래");
    expect(container.querySelectorAll("image")).toHaveLength(0);
    expect(container.querySelectorAll("circle.graph-node")).toHaveLength(2);
  });

  it("가리키는 에셋이 사라졌으면 이름만 남는다", async () => {
    // 에셋을 지운 뒤에도 인물에는 참조가 남는다 — 깨진 그림을 세우지 않는다.
    const dangling = { ...RINA, static: { ...RINA.static, closeup_image: "nd_gone" } };
    const { container } = renderGraph([dangling, SERA, WORK]);
    await screen.findByText("달빛 아래");
    expect(container.querySelectorAll("image")).toHaveLength(0);
    expect(screen.getByText("리나")).toBeInTheDocument();
  });

  it("인물이 둘 미만이면 관계도 대신 그렇다고 말한다", async () => {
    renderGraph([RINA, WORK]);
    expect(await screen.findByText(i18n.t("graph.needCharacters"))).toBeInTheDocument();
  });
});
