import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { replay, type Command, type GameDefinition } from "../../contract/engine/index";
import chess from "../../contract/examples/chess.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import i18n from "../../i18n";
import { PlayPanel } from "./PlayPanel";
import { buildReplayFile, labelForCommand } from "./replayFile";

const chessDef = chess as unknown as GameDefinition;
const tttDef = ticTacToe as unknown as GameDefinition;

describe("PlayPanel — click-to-move", () => {
  it("selects a piece, highlights its squares, and moves on the second click", async () => {
    await i18n.changeLanguage("ko");
    render(<PlayPanel def={chessDef} />);
    // Select the e-pawn on its square, then click the double-step destination.
    fireEvent.click(screen.getByTitle("r1c4"));
    // 전에는 배경색(#fde68a)을 직접 물었다. 색이 CSS 토큰으로 옮겨가면서
    // jsdom에서는 계산되지 않아 깨졌는데, **묻고 싶은 것은 색이 아니라
    // "갈 수 있는 칸으로 표시됐는가"** 다. 그 사실을 직접 묻는다.
    expect(screen.getByTitle("r3c4")).toHaveAttribute("data-state", "target");
    // 고른 칸과 갈 수 있는 칸은 다른 표시다.
    expect(screen.getByTitle("r1c4")).toHaveAttribute("data-state", "selected");
    fireEvent.click(screen.getByTitle("r3c4"));
    expect(screen.getByTitle("r3c4")).toHaveTextContent("wPe");
    // The move landed in the history…
    expect(screen.getByText("move wPe→r3c4")).toBeInTheDocument();
    // …and the turn passed: black's pawn can answer through the same gesture.
    fireEvent.click(screen.getByTitle("r6c4"));
    fireEvent.click(screen.getByTitle("r4c4"));
    expect(screen.getByTitle("r4c4")).toHaveTextContent("bPe");
  });

  it("plays placements with a single click — no piece to select", async () => {
    await i18n.changeLanguage("ko");
    render(<PlayPanel def={tttDef} />);
    fireEvent.click(screen.getByTitle("r0c0"));
    expect(screen.getByText("place→r0c0")).toBeInTheDocument();
  });

  it("undoes by replaying one command less", async () => {
    await i18n.changeLanguage("ko");
    render(<PlayPanel def={chessDef} />);
    fireEvent.click(screen.getByTitle("r1c4"));
    fireEvent.click(screen.getByTitle("r3c4"));
    fireEvent.click(screen.getByText(i18n.t("boardgame.preview.undo")));
    expect(screen.getByTitle("r1c4")).toHaveTextContent("wPe");
    expect(screen.queryByText("move wPe→r3c4")).not.toBeInTheDocument();
  });
});

describe("replay export", () => {
  it("builds a file in the contract's Golden Replay shape", () => {
    const commands: Command[] = [
      { type: "place", to: "r0c0" },
      { type: "place", to: "r1c0" },
    ];
    const file = buildReplayFile(tttDef, commands);
    expect(file.game).toBe("tic-tac-toe");
    expect(file.commands).toEqual(commands);
    // The snapshots are the engine's own derivation — byte-equal to replay().
    expect(file.snapshots).toEqual(replay(tttDef, commands));
    expect(file.snapshots).toHaveLength(2);
  });

  it("labels commands compactly for the history", () => {
    expect(labelForCommand({ type: "move", piece: "wPe", to: "r3c4" })).toBe("move wPe→r3c4");
    expect(labelForCommand({ type: "roll" })).toBe("roll");
    expect(labelForCommand({ type: "questVote", voter: "p1", choice: "fail" })).toBe("questVote p1 fail");
  });
});
