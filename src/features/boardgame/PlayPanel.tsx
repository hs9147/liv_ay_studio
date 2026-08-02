// Preview player: the vendored reference engine running the author's Definition
// live — createInitialState, then click a legal move, applyCommand, repeat. This
// is Tier 1's product face ("JSON 교체만으로 구동"): the panel knows no game, only
// the contract. The parent remounts this component (key) whenever the draft
// changes, so state never survives an edit it might not be legal under.

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  activePlayer,
  applyCommand,
  buildBoard,
  createInitialState,
  legalMovesFor,
  ownerMap,
  type GameDefinition,
  type GameState,
} from "../../contract/engine/index";
import { commandFor, labelFor } from "./playControls";

const OWNER_COLORS = ["#2563eb", "#dc2626", "#059669", "#d97706"];

function BoardView({ def, state }: { def: GameDefinition; state: GameState }) {
  const owner = ownerMap(def);
  if (!def.board || def.board.type !== "squareGrid") {
    // Coordinate-less (or card-only) games: show where the pieces stand, nothing more.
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
      cells.push(
        <td key={x} title={node ?? undefined} style={{ border: "1px solid #ccc", width: "3.2em", height: "2.2em", textAlign: "center", fontSize: "0.72em", color }}>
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
  const [state, setState] = useState<GameState>(() => createInitialState(def));
  const mover = state.status === "playing" ? activePlayer(def, state) : null;
  const legal = useMemo(() => (mover ? legalMovesFor(def, state, mover) : []), [def, state, mover]);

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
      <BoardView def={def} state={state} />
      {state.status === "playing" && (
        <>
          <h4>{t("boardgame.preview.moves")}</h4>
          {legal.length === 0 && <p>{t("boardgame.preview.noMoves")}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3em", maxHeight: "14em", overflowY: "auto" }}>
            {legal.map((m, i) => {
              const cmd = commandFor(m);
              return (
                <button key={i} type="button" disabled={!cmd} onClick={() => cmd && setState(applyCommand(def, state, cmd))}>
                  {labelFor(m)}
                </button>
              );
            })}
          </div>
        </>
      )}
      <p>
        <button type="button" onClick={() => setState(createInitialState(def))}>
          {t("boardgame.preview.reset")}
        </button>
      </p>
    </section>
  );
}
