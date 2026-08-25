// 평가 → 등록 — 발행 다음 관문이 스튜디오 안에서 끝나는가.
//
// 여기서 확인하지 않는 것이 하나 있다: **몇 점이면 등록되는가.** 그 기준은 서버에만
// 있고, 화면이 그것을 알면 서버가 바꿨을 때 스튜디오만 옛 기준으로 말한다. 그래서
// 화면은 등록을 늘 보내 보고 서버의 답(거절 코드)을 옮긴다.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { ApiError, api } from "../../shared/api/client";
import i18n from "../../i18n";
import { NodeEditor } from "./NodeEditor";

const WORK = {
  node_id: "nd_w",
  type: "work",
  owner_uid: "u",
  version: 2,
  order: 0,
  updated_at: "2026-08-18T00:00:00Z",
  title: "달빛 아래",
  refs: [],
  studio: { published: [{ content_id: "cnt_1", publish_no: 1 }] },
};

type Reply = { eval?: unknown; register?: unknown; release?: unknown; diff?: unknown };

function server(work: Record<string, unknown> = WORK, reply: Reply = {}) {
  const calls: string[] = [];
  vi.mocked(api).mockImplementation((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path.endsWith("/publish/diff")) {
      return Promise.resolve(reply.diff ?? { first_publish: false, changes: [] });
    }
    if (path.endsWith("/publish/evaluate")) {
      const r = reply.eval ?? { total: 72, originality: 18, immersion: 18,
                                character_appeal: 18, interactivity: 18, message: "등록 가능합니다" };
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    }
    if (path.endsWith("/publish/register")) {
      const r = reply.register ?? { status: "registered" };
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    }
    if (path.endsWith("/publish/release")) {
      const r = reply.release ?? { released: ["cnt_1"] };
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    }
    if (path.startsWith("/api/v1/audio/catalog")) return Promise.resolve({ items: [] });
    if (path.endsWith("/versions")) return Promise.resolve([]);
    if (path.endsWith("/ref-updates")) return Promise.resolve([]);
    if (path.includes("type=")) return Promise.resolve([]);
    return Promise.resolve(work);
  });
  return calls;
}

function renderEditor() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/nodes/nd_w"]}>
        <Routes>
          <Route path="/nodes/:nodeId" element={<NodeEditor />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("평가·등록", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("점수와 항목별 점수를 보여준다", async () => {
    const calls = server();
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("eval.title"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("eval.run")));

    await waitFor(() =>
      expect(screen.getByText(i18n.t("eval.score", { total: 72 }))).toBeInTheDocument(),
    );
    expect(screen.getByText(i18n.t("eval.axis.originality", { score: 18 }))).toBeInTheDocument();
    expect(screen.getByText("등록 가능합니다")).toBeInTheDocument();
    expect(calls).toContain("POST /api/v1/studio/nodes/nd_w/publish/evaluate");
  });

  it("발행 전에는 아무것도 보내지 않는다", async () => {
    const calls = server({ ...WORK, studio: {} });
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("eval.notPublished"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("eval.run")));
    fireEvent.click(screen.getByText(i18n.t("eval.register")));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.filter((c) => c.includes("/publish/"))).toEqual([]);
  });

  it("쿨다운은 지난 점수와 함께 답으로 보여준다", async () => {
    // 재평가 제한은 실패가 아니다 — 작가가 알아야 하는 것은 다시 되는 시각이다.
    server(WORK, {
      eval: { cooldown: true, next_evaluation_at: "2026-08-18T09:00:00Z", total: 58,
              originality: 14, reason: "인물 묘사가 얕다" },
    });
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("eval.title"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("eval.run")));

    await waitFor(() =>
      expect(
        screen.getByText(i18n.t("eval.cooldown", { at: "2026-08-18T09:00:00Z" })),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText(i18n.t("eval.score", { total: 58 }))).toBeInTheDocument();
    expect(screen.getByText("인물 묘사가 얕다")).toBeInTheDocument();
  });

  it("점수 미달은 서버의 거절을 그대로 옮긴다", async () => {
    // 60점이라는 숫자가 화면에 없다는 것이 요점이다.
    server(WORK, { register: new ApiError("EVAL_SCORE_INSUFFICIENT", 400, { score: 41 }) });
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("eval.register"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("eval.register")));

    await waitFor(() =>
      expect(screen.getByText(i18n.t("eval.error.EVAL_SCORE_INSUFFICIENT"))).toBeInTheDocument(),
    );
  });

  it("등록되면 공개는 앱에서 한다고 말한다", async () => {
    // 발행 ≠ 공개(결정 28). 등록으로 공개된 것처럼 말하면 안 된다.
    server();
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("eval.register"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("eval.register")));

    await waitFor(() => expect(screen.getByText(i18n.t("eval.registered"))).toBeInTheDocument());
  });

  it("해제는 확인을 받고 나서 보낸다", async () => {
    // 되돌리는 동작이 아니다: 앱이 그 발행물을 편집하기 시작하고, 다음 발행은 새 작품이
    // 된다(결정 5). 실수로 눌러 일어날 일이 아니다.
    const calls = server();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("release.run"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("release.run")));

    expect(confirm).toHaveBeenCalled();
    await waitFor(() =>
      expect(calls).toContain("POST /api/v1/studio/nodes/nd_w/publish/release"),
    );
    expect(screen.getByText(i18n.t("release.done"))).toBeInTheDocument();
  });

  it("해제를 취소하면 아무것도 보내지 않는다", async () => {
    const calls = server();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("release.run"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("release.run")));

    // mutate()는 비동기다 — 큐가 비워질 때까지 기다린 뒤에 봐야 "안 보냈다"가 검사된다.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.filter((c) => c.includes("/release"))).toEqual([]);
  });

  it("발행 전에는 해제할 것도 없다", async () => {
    const calls = server({ ...WORK, studio: {} });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("release.run"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("release.run")));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.filter((c) => c.includes("/release"))).toEqual([]);
  });

  it("바뀐 것이 없으면 없다고 말한다", async () => {
    server();
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("diff.none"))).toBeInTheDocument());
  });

  it("바뀐 것을 항목마다 다른 말로 보여준다", async () => {
    // 이름이 오간 것과 문장이 고쳐진 것을 같은 문장으로 말하면 무엇을 확인해야 하는지
    // 알 수 없다.
    server(WORK, {
      diff: {
        first_publish: false,
        changes: [
          { field: "title", from: "달빛", to: "달빛 아래" },
          { field: "characters", added: ["하나"], removed: ["세라"] },
          { field: "scenes", before: 2, after: 3, changed: 1 },
        ],
      },
    });
    renderEditor();

    await waitFor(() =>
      expect(screen.getByText(i18n.t("diff.replaced", {
        label: i18n.t("diff.field.title"), from: "달빛", to: "달빛 아래" }))).toBeInTheDocument(),
    );
    expect(screen.getByText(i18n.t("diff.members", {
      label: i18n.t("diff.field.characters"), added: "하나", removed: "세라" }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("diff.scenes", {
      label: i18n.t("diff.field.scenes"), before: 2, after: 3, changed: 1 }))).toBeInTheDocument();
  });

  it("한 번도 발행하지 않았으면 diff를 묻지 않는다", async () => {
    // 비교 대상이 없다. 서버도 first_publish로 답하지만, 물어볼 이유부터 없다.
    const calls = server({ ...WORK, studio: {} });
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("eval.notPublished"))).toBeInTheDocument());
    expect(calls.filter((c) => c.includes("/publish/diff"))).toEqual([]);
  });

  it("work가 아닌 노드에는 뜨지 않는다", async () => {
    server({ ...WORK, node_id: "nd_c", type: "character", static: { name: "리나" } });
    renderEditor();

    await waitFor(() => expect(screen.getByDisplayValue("리나")).toBeInTheDocument());
    expect(screen.queryByText(i18n.t("eval.title"))).not.toBeInTheDocument();
  });
});

// ── 평가가 무엇을 보는지 화면이 말하는가 ─────────────────────
//
// 서버는 씬 본문을 평가기에 넘기지 않는다(characters·initial_relations·events만).
// 그래서 씬만 잘 쓴 작품은 0점이 나오는데, 화면이 그 사실을 말하지 않으면 작가는
// 본문을 계속 다듬으며 왜 점수가 안 오르는지 모른다.

const CHAR_WITH_RELATION = {
  node_id: "nd_c1", type: "character", owner_uid: "u", version: 1, order: 0,
  updated_at: "", static: { name: "리나" },
  variables: [{ order: 0, delta: { relationships: { nd_c2: { affection: 10 } } } }],
};
const EVENT = {
  node_id: "nd_e1", type: "event", owner_uid: "u", version: 1, order: 0,
  updated_at: "", name: "재회",
};

/** work가 refs로 가리키는 것들을 전체 목록으로 함께 돌려주는 서버. */
function serverWithGraph(work: Record<string, unknown>, others: unknown[]) {
  vi.mocked(api).mockImplementation((path: string) => {
    if (path.endsWith("/publish/diff")) return Promise.resolve({ first_publish: false, changes: [] });
    if (path.startsWith("/api/v1/audio/catalog")) return Promise.resolve({ items: [] });
    if (path.endsWith("/versions")) return Promise.resolve([]);
    if (path.endsWith("/ref-updates")) return Promise.resolve([]);
    if (path === "/api/v1/studio/nodes") return Promise.resolve([work, ...others]);
    if (path.includes("type=")) return Promise.resolve([]);
    return Promise.resolve(work);
  });
}

describe("평가 기준 안내", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("무엇을 보고 매기는지, 지금 얼마나 있는지 말한다", async () => {
    serverWithGraph(
      { ...WORK, refs: [{ node_id: "nd_c1" }, { node_id: "nd_e1" }] },
      [CHAR_WITH_RELATION, EVENT],
    );
    renderEditor();
    // 인물 1 · 관계 1 · 사건 1
    expect(await screen.findByText(/인물 1/)).toBeInTheDocument();
    expect(screen.getByText(/사건 1/)).toBeInTheDocument();
    expect(screen.getByText(/관계 1/)).toBeInTheDocument();
  });

  it("잴 것이 없으면 평가를 누르기 전에 말해 준다", async () => {
    // 사건도 관계도 없으면 0점이 나온다 — 그걸 쓰고 나서 알게 하면 늦다.
    serverWithGraph({ ...WORK, refs: [] }, []);
    renderEditor();
    expect(await screen.findByText(i18n.t("eval.nothingToScore"))).toBeInTheDocument();
  });

  it("사건이 있으면 경고하지 않는다", async () => {
    serverWithGraph({ ...WORK, refs: [{ node_id: "nd_e1" }] }, [EVENT]);
    renderEditor();
    await screen.findByText(/사건 1/);
    expect(screen.queryByText(i18n.t("eval.nothingToScore"))).toBeNull();
  });

  it("씬만 있는 작품도 경고한다", async () => {
    // 본문을 아무리 잘 써도 평가기는 그것을 보지 않는다.
    const scene = { node_id: "nd_s1", type: "scene", owner_uid: "u", version: 1,
                    order: 0, updated_at: "", title: "1장" };
    serverWithGraph({ ...WORK, refs: [{ node_id: "nd_s1" }] }, [scene]);
    renderEditor();
    expect(await screen.findByText(i18n.t("eval.nothingToScore"))).toBeInTheDocument();
  });
});
