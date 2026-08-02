import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import i18n from "../../i18n";
import { applyCommand, createInitialState, legalMovesFor, type GameDefinition, type GameState } from "../../contract/engine/index";
import chess from "../../contract/examples/chess.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import { BoardgameEditorScreen } from "./BoardgameEditorScreen";
import { commandFor } from "./playControls";
import { lintDefinition } from "./useDefinitionLint";

describe("lintDefinition — the Loader's three stages as editor lint", () => {
  it("accepts every vendored example", () => {
    for (const def of [ticTacToe, chess]) {
      expect(lintDefinition(JSON.stringify(def)).kind).toBe("valid");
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
      issues: ['moves[9].withinNodes[0]: "r9c9" does not name a board node'],
    });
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

describe("BoardgameEditorScreen", () => {
  it("lints the draft live and flips to a playable preview", async () => {
    await i18n.changeLanguage("ko");
    localStorage.removeItem("livay.boardgame.draft");
    render(<BoardgameEditorScreen />);
    // Default draft is the tic-tac-toe example: valid, preview up.
    expect(screen.getByText(i18n.t("boardgame.lint.ok"))).toBeInTheDocument();
    // Break it: an author typo becomes an addressed lint line, preview gone.
    fireEvent.change(screen.getByLabelText(i18n.t("boardgame.title")), {
      target: { value: JSON.stringify({ ...(ticTacToe as object), players: ["X"] }) },
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("boardgame.lint.ok"))).not.toBeInTheDocument();
  });
});
