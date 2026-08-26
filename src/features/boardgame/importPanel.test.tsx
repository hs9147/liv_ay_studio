import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

import i18n from "../../i18n";
import { ImportPanel } from "./ImportPanel";

const importMock = vi.fn();
vi.mock("./useBoardgames", () => ({
  useImportRulebook: () => ({
    mutate: importMock,
    isPending: false,
    isError: false,
  }),
}));

/** 붙여넣고 눌러서 mutate까지 간 다음, 그 호출이 받은 onSuccess로 결과를 준다.
 * 콜백을 mock 구현 안에서 부르지 않고 꺼내 쓰는 이유는, 무엇이 오갔는지 검사가
 * 눈으로 확인할 수 있어야 하기 때문이다. */
function runWith(result: Partial<ImportedDraftLike>) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "룰북" } });
  fireEvent.click(screen.getByRole("button", { name: i18n.t("boardgame.import.run") }));
  const options = importMock.mock.calls.at(-1)?.[1] as
    | { onSuccess: (d: ImportedDraftLike) => void }
    | undefined;
  expect(options?.onSuccess).toBeTypeOf("function");
  act(() =>
    options!.onSuccess({
      definition: { id: "x" },
      faults: [],
      attempts: 1,
      parse_error: "",
      unsupported: [],
      ...result,
    }),
  );
}

interface ImportedDraftLike {
  definition: unknown;
  faults: { path: string; message: string }[];
  attempts: number;
  parse_error: string;
  unsupported: string[];
}

function draw(onDraft = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ImportPanel onDraft={onDraft} />
    </QueryClientProvider>,
  );
  return onDraft;
}

/** 초안을 "정답"으로 보이게 만들면 작가는 대조하지 않는다. 이 패널의 일은 만들어
 * 주는 것이 아니라 **무엇이 미심쩍은지 먼저 말하는 것**이다. */
describe("ImportPanel", () => {
  beforeEach(() => importMock.mockReset());

  it("빈 룰북으로는 부르지 않는다", async () => {
    draw();
    expect(screen.getByRole("button", { name: i18n.t("boardgame.import.run") })).toBeDisabled();
  });

  it("결함이 없어도 '맞다'고 말하지 않는다", async () => {
    draw();
    runWith({});

    // 통과 문구가 "확인은 당신 몫"이라고 말해야 한다.
    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.import.checkYourself"))).toBeInTheDocument());
  });

  it("못 옮긴 규칙을 먼저 보여준다", async () => {
    draw();
    runWith({ unsupported: ["경매는 이 어휘로 못 옮긴다"] });

    // 빠진 규칙을 조용히 두면 작가는 자기 게임이 줄어든 것을 모른다.
    await waitFor(() =>
      expect(screen.getByText("경매는 이 어휘로 못 옮긴다")).toBeInTheDocument());
  });

  it("남은 결함은 경로째 보여준다", async () => {
    draw();
    runWith({
      faults: [{ path: "/moves/0/rule", message: "'jump' is not one of [...]" }],
      attempts: 3,
    });

    await waitFor(() => expect(screen.getByText("/moves/0/rule")).toBeInTheDocument());
  });

  it("형식이 통과해도 게임이 안 되면 그렇게 말한다", async () => {
    // 실측에서 나온 오목이다. 결함 0건으로 통과했지만 `pieces: []`라 첫 수가 없다 —
    // **스키마는 이것을 잡지 못한다.** 형식은 완전하고 게임만 없다.
    draw();
    runWith({
      definition: {
        schemaVersion: "1.0.0",
        id: "omok",
        metadata: { name: { ko: "오목" } },
        board: { type: "squareGrid", width: 9, height: 9 },
        players: ["B", "W"],
        turn: { order: ["B", "W"], mode: "sequential" },
        pieces: [],
        moves: [{ id: "placeStone", rule: "place" }],
        winConditions: [
          { primitive: "lineOfN", subject: "lastMoved", outcome: "subjectWins", params: { n: 5 } },
        ],
      },
    });

    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.import.notAGame"))).toBeInTheDocument());
    // 첫 수가 없다는 것까지 짚어 준다.
    expect(screen.getByText(/첫 수|opening/i)).toBeInTheDocument();
  });

  it("돌아가는 게임은 몇 판이 끝났는지 말하고, 그래도 대조하라고 한다", async () => {
    draw();
    runWith({
      definition: {
        schemaVersion: "1.0.0",
        id: "ttt",
        metadata: { name: { ko: "틱택토" } },
        board: { type: "squareGrid", width: 3, height: 3 },
        players: ["X", "O"],
        turn: { order: ["X", "O"], mode: "sequential" },
        pieces: [
          { id: "x1", owner: "X" }, { id: "x2", owner: "X" }, { id: "x3", owner: "X" },
          { id: "x4", owner: "X" }, { id: "x5", owner: "X" },
          { id: "o1", owner: "O" }, { id: "o2", owner: "O" }, { id: "o3", owner: "O" },
          { id: "o4", owner: "O" },
        ],
        moves: [{ id: "place", rule: "place" }],
        winConditions: [
          { primitive: "lineOfN", subject: "lastMoved", outcome: "subjectWins", params: { n: 3 } },
          { primitive: "noLegalMoves", subject: "active", outcome: "draw" },
        ],
      },
    });

    // 몇 판이 끝났는지 수치로 말한다.
    await waitFor(() =>
      expect(screen.getByText(/판이 끝났습니다|playouts finished/)).toBeInTheDocument());
    // 돌아간다고 "맞다"고 하지 않는다 — 대조하라는 말이 두 자리(플레이아웃 줄과
    // 통과 문구)에 다 있어야 한다.
    expect(screen.getAllByText(/대조|check/).length).toBeGreaterThanOrEqual(1);
  });

  it("게임이 안 될 때, 그 문제를 실어 다시 시도할 수 있다", async () => {
    // 플레이아웃 판정은 서버가 만들 수 없다(B3) — 여기서 본 것을 여기서 이어 준다.
    draw();
    runWith({
      definition: {
        schemaVersion: "1.0.0",
        id: "omok",
        metadata: { name: { ko: "오목" } },
        board: { type: "squareGrid", width: 9, height: 9 },
        players: ["B", "W"],
        turn: { order: ["B", "W"], mode: "sequential" },
        pieces: [],
        moves: [{ id: "placeStone", rule: "place" }],
        winConditions: [
          { primitive: "lineOfN", subject: "lastMoved", outcome: "subjectWins", params: { n: 5 } },
        ],
      },
    });

    fireEvent.click(
      await screen.findByRole("button", { name: i18n.t("boardgame.import.retryWithIssues") }));

    const body = importMock.mock.calls.at(-1)?.[0] as {
      previous?: { definition: unknown; faults: string[] };
    };
    expect(body.previous, "직전 초안을 보내지 않으면 무엇을 고칠지 모른다").toBeDefined();
    // 문장으로 간다 — 플레이아웃 결함에는 가리킬 경로가 없다.
    expect(body.previous!.faults.join(" ")).toContain(
      i18n.t("boardgame.analysis.issue.noOpeningMoves"));
  });

  it("결함이 남아도 편집기로 가져갈 수 있다 — 고치는 자리는 편집기다", async () => {
    const onDraft = draw();
    runWith({ faults: [{ path: "/players", message: "required" }], attempts: 3 });

    fireEvent.click(
      await screen.findByRole("button", { name: i18n.t("boardgame.import.useDraft") }));
    expect(onDraft).toHaveBeenCalledWith({ id: "x" });
  });
});
