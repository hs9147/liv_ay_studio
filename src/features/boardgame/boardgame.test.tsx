import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn(), apiBlob: vi.fn() };
});

import { api, apiBlob, ApiError } from "../../shared/api/client";
import i18n from "../../i18n";
import { applyCommand, createInitialState, legalMovesFor, type GameDefinition, type GameState } from "../../contract/engine/index";
import chess from "../../contract/examples/chess.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import { BoardgameEditorScreen, CATEGORIES, categoryOf, examplesFor } from "./BoardgameEditorScreen";
import { commandFor } from "./playControls";
import { lintDefinition } from "./useDefinitionLint";

/** 벤더링된 예시 전부. 편집기가 고르라고 내놓는 것이 곧 이 목록이므로, 여기서
 * 하나라도 lint를 통과하지 못하면 사용자가 **깨진 초안으로 시작하게 된다.** */
const VENDORED = import.meta.glob<{ default: unknown }>("../../contract/examples/*.json", {
  eager: true,
});

describe("예시 카테고리 — 정의에서 파생한다", () => {
  it("모든 예시가 카테고리 하나에 들어간다", () => {
    const examples = examplesFor("ko");
    for (const x of examples) {
      expect(CATEGORIES, x.id).toContain(x.category);
    }
  });

  it("같은 게임은 한 번만 나온다", () => {
    // 51개를 전부 늘어놓으면 체스가 여섯 번, 테라포밍 마스가 네 번 나온다.
    // 픽스처는 규칙 셀을 쪼개 둔 것이지 서로 다른 게임이 아니다.
    const examples = examplesFor("ko");
    const family = (n: string) => n.split("—")[0].replace(/\([^)]*\)/g, "").trim();
    const families = examples.map((x) => family(x.name));
    expect(new Set(families).size).toBe(families.length);
    // 접혔지만 사라지지는 않았다 — 벤더링은 51개 그대로다.
    expect(examples.length).toBeLessThan(51);
    expect(examples.length).toBeGreaterThan(25);
  });

  it("완전판이 있으면 그것이 대표다", () => {
    // 축소형이 이름이 짧다고 대표가 되면, 작가는 체스를 고르고 캐슬링 없는 판을 받는다.
    const byName = Object.fromEntries(examplesFor("ko").map((x) => [x.name, x.id]));
    expect(byName["체스 (완전판)"]).toBe("chess");
    expect(byName["장기 (완전판)"]).toBe("janggi");
    expect(byName["체커 (완전판)"]).toBe("checkers");
    // 부제가 붙은 변형은 목록에 없다.
    expect(Object.keys(byName).some((n) => n.startsWith("체스 —"))).toBe(false);
  });

  it("특징이 겹치는 게임은 찾는 사람 쪽 축으로 간다", () => {
    // 하나비는 카드를 쓰지만, 그 게임을 떠올리는 축은 "내 손패만 못 본다"는 쪽이다.
    const byId = Object.fromEntries(examplesFor("ko").map((x) => [x.id, x]));
    expect(byId["hanabi-mini"].category).toBe("hidden");
    // 테라포밍 마스 솔로는 자원 게임이지만, 혼자 하는 게임을 찾는 사람에게는
    // 그것이 먼저다.
    expect(byId["terraforming-mars-solo-mini"].category).toBe("solo");
    // 보드도 카드도 자원도 없는 주사위 게임은 남는 자리로 간다.
    expect(byId["pig"].category).toBe("other");
  });

  it("보드만 있는 추상 전략은 board로 간다", () => {
    const byId = Object.fromEntries(examplesFor("ko").map((x) => [x.id, x]));
    for (const id of ["chess", "janggi", "checkers", "tic-tac-toe", "gomoku", "well-gonu"]) {
      expect(byId[id].category, id).toBe("board");
    }
  });

  it("이름은 화면 언어를 따른다", () => {
    const ko = examplesFor("ko").find((x) => x.id === "azul-mini");
    const en = examplesFor("en").find((x) => x.id === "azul-mini");
    expect(ko!.name).toContain("아줄");
    expect(en!.name).toContain("Azul");
    // 상표에는 st.가 붙는다 — 축소형이지 그 게임이 아니다.
    expect(ko!.name).toContain("st.");
    expect(en!.name).toContain("st.");
  });

  it("categoryOf는 정의만 보고 답한다", () => {
    expect(categoryOf({ players: ["A"], moves: [] } as never)).toBe("solo");
    expect(categoryOf({ players: ["A", "B"], cards: [] } as never)).toBe("cards");
    expect(categoryOf({ players: ["A", "B"] } as never)).toBe("other");
  });
});

describe("lintDefinition — the Loader's three stages as editor lint", () => {
  it("accepts every vendored example", () => {
    const entries = Object.entries(VENDORED);
    // 넷만 있던 시절의 이 검사는 이름과 달리 둘만 봤다. 전부인지도 함께 지킨다 —
    // 벤더링이 조용히 줄어드는 것을 여기서 잡는다. 계약이 픽스처를 늘리면 이 수도
    // 함께 올린다: 소비처는 내용이 아니라 **좌표**를 고정한다(계약 1.3.0 = 53개).
    expect(entries.length).toBe(53);
    for (const [path, mod] of entries) {
      expect(lintDefinition(JSON.stringify(mod.default)).kind, path).toBe("valid");
    }
  });

  it("reports a parse error before anything else", () => {
    const r = lintDefinition("{ not json");
    expect(r.kind).toBe("parse-error");
  });

  it("renders a referential fault as one addressed line", () => {
    const broken = JSON.parse(JSON.stringify(chess)) as GameDefinition;
    broken.moves[9].withinNodes = ["r9c9"];
    const r = lintDefinition(JSON.stringify(broken));
    expect(r).toEqual({
      kind: "invalid",
      issues: [
        {
          text: 'moves[9].withinNodes[0]: "r9c9" does not name a board node',
          path: "moves[9].withinNodes[0]",
        },
      ],
    });
  });
});

describe("trackMove — 굴린 뒤의 선택은 말뿐이다", () => {
  it("말을 고르는 것이 명령의 전부다", () => {
    // 거리는 굴림이 이미 정했다. 그래서 명령에 to가 없다 — 목적지는 규칙이 계산한다.
    // 계약이 규칙을 늘리면 commandFor의 switch가 전수를 잃고, 그것을 잡는 것은
    // vitest가 아니라 `tsc --noEmit`이다(빌드가 유일한 그물이었다).
    expect(commandFor({ rule: "trackMove", piece: "a1", to: "n5" })).toEqual({
      type: "trackMove",
      piece: "a1",
    });
    expect(commandFor({ rule: "trackMove", to: "n5" })).toBeNull();
  });
});

describe("play panel logic — a LegalMove becomes the Command it claims", () => {
  const def = ticTacToe as unknown as GameDefinition;

  const play = (state: GameState, player: string, to: string): GameState => {
    const m = legalMovesFor(def, state, player).find((mv) => mv.to === to)!;
    return applyCommand(def, state, commandFor(m)!);
  };

  it("plays tic-tac-toe to a win through commandFor", () => {
    let s = createInitialState(def);
    s = play(s, "X", "r0c0");
    s = play(s, "O", "r1c0");
    s = play(s, "X", "r0c1");
    s = play(s, "O", "r1c1");
    s = play(s, "X", "r0c2"); // three in a row
    expect(s.status).toBe("ended");
    expect(s.winner).toBe("X");
  });

  it("maps chess moves — castling included — onto move commands", () => {
    const chessDef = chess as unknown as GameDefinition;
    const opening = legalMovesFor(chessDef, createInitialState(chessDef), "white");
    for (const m of opening) {
      expect(commandFor(m)).toEqual({ type: "move", piece: m.piece, to: m.to });
    }
  });
});

const renderScreen = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <BoardgameEditorScreen />
    </QueryClientProvider>,
  );
};

describe("BoardgameEditorScreen", () => {
  it("lints the draft live and flips to a playable preview", async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    vi.mocked(api).mockResolvedValue([]);
    renderScreen();
    // Default draft is the tic-tac-toe example: valid, preview up.
    expect(screen.getByText(i18n.t("boardgame.lint.ok"))).toBeInTheDocument();
    // Break it: an author typo becomes an addressed lint line, preview gone.
    fireEvent.change(screen.getByLabelText(i18n.t("boardgame.title")), {
      target: { value: JSON.stringify({ ...(ticTacToe as object), players: ["X"] }) },
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("boardgame.lint.ok"))).not.toBeInTheDocument();
  });

  it("jumps the cursor to the line a fault addresses", async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    vi.mocked(api).mockResolvedValue([]);
    renderScreen();
    // Break one node reference deep inside the draft, formatted over many lines.
    const broken = JSON.parse(JSON.stringify(ticTacToe)) as { winConditions: { subject: string }[] };
    delete (broken.winConditions[0] as Partial<{ subject: string }>).subject;
    const text = JSON.stringify(broken, null, 2);
    const editor = screen.getByLabelText<HTMLTextAreaElement>(i18n.t("boardgame.title"));
    fireEvent.change(editor, { target: { value: text } });

    const line = Number(/(\d+)/.exec(screen.getByRole("button", { name: /행/ }).textContent!)![1]);
    fireEvent.click(screen.getByRole("button", { name: /행/ }));
    // The cursor lands on exactly that line's characters — the author's own formatting.
    expect(editor.selectionStart).toBe(
      text.split("\n").slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0),
    );
    expect(text.slice(editor.selectionStart, editor.selectionEnd)).toBe(text.split("\n")[line - 1]);
  });

  it("saves the draft as a project and re-saves onto the same base", async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    const saved = {
      game_id: "bg_1",
      owner_uid: "u",
      name: "무제",
      definition: ticTacToe,
      created_at: "t1",
      updated_at: "t1",
    };
    vi.mocked(api).mockImplementation((_path: string, init?: RequestInit) => {
      if (init?.method === "POST") return Promise.resolve(saved);
      if (init?.method === "PUT") return Promise.resolve({ ...saved, updated_at: "t2" });
      return Promise.resolve([]);
    });
    renderScreen();
    fireEvent.click(screen.getByText(i18n.t("boardgame.project.save")));
    // 저장되면 프로젝트에 붙는다: 분리/삭제 버튼이 나타난다.
    await waitFor(() => expect(screen.getByText(i18n.t("boardgame.project.detach"))).toBeInTheDocument());
    // 두 번째 저장은 갱신 — base_updated_at이 직전 저장본을 가리킨다.
    fireEvent.click(screen.getByText(i18n.t("boardgame.project.save")));
    await waitFor(() => {
      const put = vi.mocked(api).mock.calls.find(([, init]) => init?.method === "PUT");
      expect(put).toBeDefined();
      expect(JSON.parse(put![1]!.body as string).base_updated_at).toBe("t1");
    });
  });

  it("surfaces a stale-base save as the conflict message", async () => {
    await i18n.changeLanguage("ko");
    const saved = {
      game_id: "bg_1",
      owner_uid: "u",
      name: "무제",
      definition: ticTacToe,
      created_at: "t1",
      updated_at: "t1",
    };
    vi.mocked(api).mockImplementation((_path: string, init?: RequestInit) => {
      if (init?.method === "POST") return Promise.resolve(saved);
      if (init?.method === "PUT")
        return Promise.reject(new ApiError("STUDIO_BOARDGAME_CONFLICT", 409, {}, undefined));
      return Promise.resolve([]);
    });
    renderScreen();
    fireEvent.click(screen.getByText(i18n.t("boardgame.project.save")));
    await waitFor(() => expect(screen.getByText(i18n.t("boardgame.project.detach"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("boardgame.project.save")));
    await waitFor(() =>
      expect(screen.getByText(i18n.t("boardgame.project.conflict"))).toBeInTheDocument(),
    );
  });
});

describe("vendored contract stays in step with what the editor claims to lint", () => {
  it("accepts the cells v1.1.0 added — the drift that made the bump necessary", () => {
    // Each of these was rejected by the vendored v1.0.0 copy while the contract
    // accepted it. They are the reason the stamp had to move, so they are the
    // regression test for the stamp having moved.
    const auction = {
      schemaVersion: "1.0.0",
      id: "auction-probe",
      metadata: { name: { en: "p" } },
      players: ["A", "B"],
      turn: { order: ["A", "B"], mode: "sequential" },
      resourceTypes: ["coin"],
      supply: { coin: 0 },
      auction: { resource: "coin" },
      cards: { lot: { points: 1 } },
      market: { size: 1, deck: ["lot"] },
      rounds: 1,
      initialState: { resources: { A: { coin: 2 }, B: { coin: 2 } } },
      moves: [{ id: "raise", rule: "bid" }],
      winConditions: [{ primitive: "roundLimit", subject: "active", outcome: "mostPointsWins", params: { n: 1 } }],
    };
    expect(lintDefinition(JSON.stringify(auction)).kind).toBe("valid");

    const solo = {
      schemaVersion: "1.0.0",
      id: "solo-probe",
      metadata: { name: { en: "p" } },
      players: ["solo"],
      turn: { order: ["solo"], mode: "sequential" },
      rounds: 1,
      moves: [{ id: "wait", rule: "pass" }],
      winConditions: [{ primitive: "roundLimit", subject: "active", outcome: "activeLoses", params: { n: 1 } }],
    };
    expect(lintDefinition(JSON.stringify(solo)).kind).toBe("valid");
  });

  it("turns a bid into the command that names its amount", () => {
    expect(commandFor({ rule: "bid", amount: 4 })).toEqual({ type: "bid", amount: 4 });
  });
});

describe("Print & Play", () => {
  it("downloads the PDF for the attached project in the current locale", async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    const saved = {
      game_id: "bg_7",
      owner_uid: "u",
      name: "장기 초안",
      definition: ticTacToe,
      created_at: "t1",
      updated_at: "t1",
    };
    vi.mocked(api).mockImplementation((_path: string, init?: RequestInit) =>
      init?.method === "POST" ? Promise.resolve(saved) : Promise.resolve([]),
    );
    vi.mocked(apiBlob).mockResolvedValue(new Blob(["%PDF-"], { type: "application/pdf" }));
    // jsdom has no object URLs or real downloads; stub just enough to observe the call.
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    renderScreen();
    fireEvent.click(screen.getByText(i18n.t("boardgame.project.save")));
    await waitFor(() => expect(screen.getByText(i18n.t("boardgame.project.print"))).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("boardgame.project.print")));
    await waitFor(() =>
      expect(vi.mocked(apiBlob)).toHaveBeenCalledWith("/api/v1/studio/boardgames/bg_7/print?locale=ko"),
    );
  });

  it("offers no print button until the draft is a saved project", async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    vi.mocked(api).mockResolvedValue([]);
    renderScreen();
    // There is nothing on the server to print yet — printing a local draft would
    // print something the server has never seen.
    expect(screen.queryByText(i18n.t("boardgame.project.print"))).not.toBeInTheDocument();
  });
});

describe("jumping to a line from the structure tab", () => {
  it("switches to the text pane and then moves the cursor there", async () => {
    // Switching the tab and selecting in the same tick moves nothing, because the
    // textarea is not mounted yet. This is the regression for that.
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    vi.mocked(api).mockResolvedValue([]);
    const broken = JSON.parse(JSON.stringify(ticTacToe)) as { winConditions: { subject?: string }[] };
    delete broken.winConditions[0].subject;
    const text = JSON.stringify(broken, null, 2);

    renderScreen();
    fireEvent.change(screen.getByLabelText(i18n.t("boardgame.title")), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("boardgame.tab.structure") }));
    // "3행" — the line button only; the structure panel also has a "행동 추가".
    fireEvent.click(screen.getByRole("button", { name: /^\d+행$/ }));
    await waitFor(() => {
      const editor = screen.getByLabelText<HTMLTextAreaElement>(i18n.t("boardgame.title"));
      expect(editor.selectionEnd).toBeGreaterThan(editor.selectionStart);
    });
  });

  it("edits through the form and the preview follows", async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    vi.mocked(api).mockResolvedValue([]);
    renderScreen();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("boardgame.tab.structure") }));
    // Grow the board through the form; the same draft feeds the lint and the preview.
    fireEvent.change(screen.getByLabelText(i18n.t("boardgame.structure.width")), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("boardgame.tab.json") }));
    const editor = screen.getByLabelText<HTMLTextAreaElement>(i18n.t("boardgame.title"));
    expect(JSON.parse(editor.value).board.width).toBe(4);
    expect(screen.getByText(i18n.t("boardgame.lint.ok"))).toBeInTheDocument();
  });
});
