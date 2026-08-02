// Preview player: the vendored reference engine running the author's Definition
// live. Board play is click-to-move — click one of your pieces (or a placement
// square), then a highlighted destination — and everything the board cannot
// express (draw, roll, votes…) stays a button. The session is a command list,
// which is what makes undo one slice and export one file: the engine's replay()
// re-derives every state, so the exported file is a Golden Replay verbatim.
// The parent remounts this component (key) whenever the draft changes, so no
// session survives an edit it might not be legal under.

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  activePlayer,
  applyCommand,
  buildBoard,
  createInitialState,
  legalMovesFor,
  ownerMap,
  replay,
  type Command,
  type GameDefinition,
  type GameState,
  type LegalMove,
} from "../../contract/engine/index";
import { commandFor, labelFor } from "./playControls";
import { buildReplayFile, labelForCommand } from "./replayFile";

const OWNER_COLORS = ["#2563eb", "#dc2626", "#059669", "#d97706"];

/** Moves the board itself can express: a piece to select, or a square to click. */
const BOARD_RULES = new Set(["slide-adjacent-empty", "step", "jump-capture", "place"]);

function BoardView({
  def,
  state,
  selected,
  targets,
  onCell,
}: {
  def: GameDefinition;
  state: GameState;
  selected: string | null;
  targets: Map<string, LegalMove>;
  onCell: (node: string, piece: string | undefined) => void;
}) {
  const owner = ownerMap(def);
  if (!def.board || def.board.type !== "squareGrid") {
    const placed = Object.entries(state.pieces).filter(([, node]) => node != null);
    if (placed.length === 0) return null;
    return (
      <ul className="bg-nodes">
        {placed.map(([id, node]) => (
          <li key={id}>
            {id}: {node}
          </li>
        ))}
      </ul>
    );
  }
  const board = buildBoard(def, state);
  const at = new Map<string, string>();
  for (const [id, node] of Object.entries(state.pieces)) if (node != null) at.set(node, id);
  const { width, height } = def.board;
  const rows = [];
  for (let y = height - 1; y >= 0; y--) {
    const cells = [];
    for (let x = 0; x < width; x++) {
      const node = board.nodeAt(x, y);
      const piece = node ? at.get(node) : undefined;
      const color = piece ? OWNER_COLORS[def.players.indexOf(owner[piece]) % OWNER_COLORS.length] : undefined;
      const isTarget = node !== null && targets.has(node);
      const isSelected = piece !== undefined && piece === selected;
      cells.push(
        <td
          key={x}
          title={node ?? undefined}
          onClick={() => node && onCell(node, piece)}
          style={{
            border: "1px solid #ccc",
            width: "3.2em",
            height: "2.2em",
            textAlign: "center",
            fontSize: "0.72em",
            color,
            cursor: isTarget || piece ? "pointer" : "default",
            background: isTarget ? "#fde68a" : isSelected ? "#bfdbfe" : undefined,
          }}
        >
          {piece ?? ""}
        </td>,
      );
    }
    rows.push(<tr key={y}>{cells}</tr>);
  }
  return (
    <table style={{ borderCollapse: "collapse" }}>
      <tbody>{rows}</tbody>
    </table>
  );
}

export function PlayPanel({ def }: { def: GameDefinition }) {
  const { t } = useTranslation();
  const [commands, setCommands] = useState<Command[]>([]);
  const [state, setState] = useState<GameState>(() => createInitialState(def));
  const [selected, setSelected] = useState<string | null>(null);

  const mover = state.status === "playing" ? activePlayer(def, state) : null;
  const legal = useMemo(() => (mover ? legalMovesFor(def, state, mover) : []), [def, state, mover]);

  const play = (m: LegalMove) => {
    const cmd = commandFor(m);
    if (!cmd) return;
    setState(applyCommand(def, state, cmd));
    setCommands([...commands, cmd]);
    setSelected(null);
  };

  const undo = () => {
    const rest = commands.slice(0, -1);
    setCommands(rest);
    setState(rest.length ? replay(def, rest).at(-1)! : createInitialState(def));
    setSelected(null);
  };

  const reset = () => {
    setCommands([]);
    setState(createInitialState(def));
    setSelected(null);
  };

  const exportReplay = () => {
    const file = buildReplayFile(def, commands);
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${def.id}-replay.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // What the board can act on right now: selectable pieces, and — for the current
  // selection (or selection-free placements) — destination squares.
  const boardMoves = legal.filter((m) => BOARD_RULES.has(m.rule));
  const selectable = new Set(boardMoves.flatMap((m) => (m.piece ? [m.piece] : [])));
  const targets = new Map<string, LegalMove>();
  for (const m of boardMoves) {
    if (m.to && (m.piece === undefined ? true : m.piece === selected)) targets.set(m.to, m);
  }
  const buttonMoves = legal.filter((m) => !BOARD_RULES.has(m.rule));

  const onCell = (node: string, piece: string | undefined) => {
    const target = targets.get(node);
    if (target) return play(target);
    if (piece && selectable.has(piece)) setSelected(piece === selected ? null : piece);
  };

  return (
    <section>
      <h3>{t("boardgame.preview.title")}</h3>
      <p>
        {state.status === "ended"
          ? state.winner
            ? t("boardgame.preview.winner", { winner: state.winner })
            : t("boardgame.preview.draw")
          : t("boardgame.preview.turn", { player: mover })}
      </p>
      <BoardView def={def} state={state} selected={selected} targets={targets} onCell={onCell} />
      {state.status === "playing" && boardMoves.length > 0 && <p><small>{t("boardgame.preview.clickHint")}</small></p>}
      {state.status === "playing" && buttonMoves.length > 0 && (
        <>
          <h4>{t("boardgame.preview.moves")}</h4>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3em", maxHeight: "10em", overflowY: "auto" }}>
            {buttonMoves.map((m, i) => {
              const cmd = commandFor(m);
              return (
                <button key={i} type="button" disabled={!cmd} onClick={() => play(m)}>
                  {labelFor(m)}
                </button>
              );
            })}
          </div>
        </>
      )}
      {state.status === "playing" && legal.length === 0 && <p>{t("boardgame.preview.noMoves")}</p>}
      <p style={{ display: "flex", gap: "0.4em" }}>
        <button type="button" onClick={reset}>
          {t("boardgame.preview.reset")}
        </button>
        <button type="button" disabled={commands.length === 0} onClick={undo}>
          {t("boardgame.preview.undo")}
        </button>
        <button type="button" disabled={commands.length === 0} onClick={exportReplay}>
          {t("boardgame.preview.export")}
        </button>
      </p>
      {commands.length > 0 && (
        <details open>
          <summary>{t("boardgame.preview.history", { count: commands.length })}</summary>
          <ol className="bg-history">
            {commands.map((cmd, i) => (
              <li key={i}>
                <code>{labelForCommand(cmd)}</code>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
