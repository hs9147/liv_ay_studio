// The Board·Rule Editor half of Phase 3a's DoD: the parts of a Definition an author
// edits most, as controls instead of hand-typed JSON. Every list is driven by the
// vendored schema, so a rule or a victory primitive is CHOSEN rather than spelled —
// which removes the largest class of lint error at the source rather than reporting
// it afterwards. The draft text remains the document; this panel only edits it.

import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  BOARD_TYPES,
  OUTCOMES,
  PRIMITIVES,
  RULES,
  addNode,
  deckCount,
  editDraft,
  freshCardId,
  freshMoveId,
  gridNodes,
  removeCard,
  removeNode,
  renameCard,
  setDeckCount,
  setResourceTypes,
  toggleEdge,
  parseDraft,
  setBoardType,
  setPlayers,
  toggleAt,
  type Draft,
  type DraftCard,
  type DraftPiece,
} from "./definitionForm";

const row: React.CSSProperties = { display: "flex", gap: "0.3em", alignItems: "center", marginBottom: "0.3em" };

// Alphabetical order would open a new action as `approve`, a Tier-3 social ballot —
// a strange thing to hand someone adding their first rule. `pass` means the same
// thing in every game that has it, so it is the honest neutral start.
const DEFAULT_RULE = RULES.includes("pass") ? "pass" : RULES[0];

const OWNER_COLORS = ["#2563eb", "#dc2626", "#059669", "#d97706"];

/**
 * Click a square to seat the selected player's piece there; click an occupied square
 * to send that piece back to the reserve. Starting positions are the part of a
 * definition that is most tedious to type and most likely to name a node that does
 * not exist — here the node is the square, so it cannot be misspelled.
 */
function BoardSetup({ draft, edit }: { draft: Draft; edit: (m: (d: Draft) => void) => void }) {
  const { t } = useTranslation();
  const players = draft.players ?? [];
  const [owner, setOwner] = useState(players[0] ?? "");
  const [kind, setKind] = useState("");
  const active = players.includes(owner) ? owner : (players[0] ?? "");

  const at = new Map<string, DraftPiece>();
  for (const p of (draft.pieces ?? []) as DraftPiece[]) if (p.node) at.set(p.node, p);
  const reserve = ((draft.pieces ?? []) as DraftPiece[]).filter((p) => !p.node);

  return (
    <>
      <h4>{t("boardgame.structure.setup")}</h4>
      <p style={row}>
        <label>
          {t("boardgame.structure.placing")}{" "}
          <select aria-label={t("boardgame.structure.placing")} value={active} onChange={(e) => setOwner(e.target.value)}>
            {players.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("boardgame.structure.kind")}{" "}
          <input
            aria-label={t("boardgame.structure.kind")}
            value={kind}
            style={{ width: "7em" }}
            onChange={(e) => setKind(e.target.value)}
          />
        </label>
        <small>{t("boardgame.structure.inReserve", { count: reserve.length })}</small>
      </p>
      <table style={{ borderCollapse: "collapse", marginBottom: "0.6em" }}>
        <tbody>
          {/* Row 0 is the bottom rank, matching how the engine and the printed sheet
              both read r{row}c{col} — the form must not invent its own orientation. */}
          {[...gridNodes(draft.board!.width ?? 1, draft.board!.height ?? 1)].reverse().map((cells, i) => (
            <tr key={i}>
              {cells.map((node) => {
                const piece = at.get(node);
                const color = piece ? OWNER_COLORS[players.indexOf(piece.owner) % OWNER_COLORS.length] : undefined;
                return (
                  <td key={node} style={{ border: "1px solid #ccc", padding: 0 }}>
                    <button
                      type="button"
                      aria-label={node}
                      onClick={() => edit((d) => toggleAt(d, node, active, kind || undefined))}
                      style={{
                        width: "3.4em",
                        height: "2.4em",
                        fontSize: "0.7em",
                        color,
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      {piece?.id ?? node}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/**
 * The Card Editor (spec §5.4 / Phase 3b). A card id is a REFERENCE TARGET — decks
 * list it, other cards require it — so the two operations that touch identity go
 * through renameCard and removeCard, which carry the references with them. Editing
 * the raw JSON is where an author breaks that; a form has no excuse to.
 *
 * Copies live in the deck, not on the card: the same card listed twice is two cards
 * to print and two to draw, which is why the count is edited here beside it.
 */
function CardTable({ draft, edit }: { draft: Draft; edit: (m: (d: Draft) => void) => void }) {
  const { t } = useTranslation();
  const cards = Object.entries((draft.cards ?? {}) as Record<string, DraftCard>);
  const resources = draft.resourceTypes ?? [];

  return (
    <>
      <h4>{t("boardgame.structure.cards")}</h4>
      {cards.map(([id, card]) => (
        <p key={id} style={row}>
          <input
            aria-label={t("boardgame.structure.cardId", { id })}
            defaultValue={id}
            style={{ width: "9em" }}
            onBlur={(e) => edit((d) => renameCard(d, id, e.target.value.trim()))}
          />
          <label>
            {t("boardgame.structure.points")}{" "}
            <input
              aria-label={t("boardgame.structure.cardPoints", { id })}
              type="number"
              style={{ width: "4em" }}
              value={card.points ?? 0}
              onChange={(e) =>
                edit((d) => void ((d.cards as Record<string, DraftCard>)[id].points = Number(e.target.value)))
              }
            />
          </label>
          {resources.map((r) => (
            <label key={r}>
              {r}{" "}
              <input
                aria-label={t("boardgame.structure.cardCost", { id, resource: r })}
                type="number"
                min={0}
                style={{ width: "3.5em" }}
                value={card.cost?.[r] ?? 0}
                onChange={(e) =>
                  edit((d) => {
                    const target = (d.cards as Record<string, DraftCard>)[id];
                    const cost = { ...(target.cost ?? {}) };
                    const n = Number(e.target.value);
                    // A cost of zero is not a cost — leaving it in would make the
                    // printed card and the buy rule disagree about what is free.
                    if (n > 0) cost[r] = n;
                    else delete cost[r];
                    if (Object.keys(cost).length) target.cost = cost;
                    else delete target.cost;
                  })
                }
              />
            </label>
          ))}
          <label>
            {t("boardgame.structure.copies")}{" "}
            <input
              aria-label={t("boardgame.structure.cardCopies", { id })}
              type="number"
              min={0}
              style={{ width: "3.5em" }}
              value={deckCount(draft, id)}
              onChange={(e) => edit((d) => setDeckCount(d, id, Number(e.target.value)))}
            />
          </label>
          <button type="button" onClick={() => edit((d) => removeCard(d, id))}>
            {t("boardgame.structure.remove")}
          </button>
        </p>
      ))}
      <button
        type="button"
        onClick={() =>
          edit((d) => {
            const id = freshCardId(d);
            d.cards = { ...((d.cards ?? {}) as Record<string, DraftCard>), [id]: { points: 0 } };
          })
        }
      >
        {t("boardgame.structure.addCard")}
      </button>
    </>
  );
}

/**
 * Graph boards have no coordinates, so there is nothing to draw — what an author
 * needs instead is the node list and, for each node, which others it connects to.
 * The adjacency is undirected, so each pair is one checkbox shown on both rows.
 */
function GraphSetup({ draft, edit }: { draft: Draft; edit: (m: (d: Draft) => void) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const nodes = draft.board?.nodes ?? [];
  const edges = draft.board?.edges ?? [];
  const linked = (a: string, b: string) => edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const at = new Map<string, DraftPiece[]>();
  for (const p of (draft.pieces ?? []) as DraftPiece[]) {
    if (p.node) at.set(p.node, [...(at.get(p.node) ?? []), p]);
  }

  return (
    <>
      <h4>{t("boardgame.structure.nodes")}</h4>
      <p style={row}>
        <input
          aria-label={t("boardgame.structure.nodeName")}
          value={name}
          style={{ width: "8em" }}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="button"
          onClick={() => {
            edit((d) => addNode(d, name));
            setName("");
          }}
        >
          {t("boardgame.structure.addNode")}
        </button>
      </p>
      {nodes.map((node) => (
        <p key={node} style={row}>
          <strong style={{ width: "6em" }}>{node}</strong>
          {(at.get(node) ?? []).map((p) => (
            <small key={p.id}>{p.id}</small>
          ))}
          {nodes
            .filter((other) => other !== node)
            .map((other) => (
              <label key={other} style={{ fontSize: "0.8em" }}>
                <input
                  type="checkbox"
                  aria-label={t("boardgame.structure.edge", { from: node, to: other })}
                  checked={linked(node, other)}
                  onChange={() => edit((d) => toggleEdge(d, node, other))}
                />
                {other}
              </label>
            ))}
          <button type="button" onClick={() => edit((d) => removeNode(d, node))}>
            {t("boardgame.structure.remove")}
          </button>
        </p>
      ))}
    </>
  );
}

/** Resources are declared once and referenced from every cost — so the list lives here. */
function EconomyRow({ draft, edit }: { draft: Draft; edit: (m: (d: Draft) => void) => void }) {
  const { t } = useTranslation();
  return (
    <p style={row}>
      <label>
        {t("boardgame.structure.resources")}{" "}
        <input
          aria-label={t("boardgame.structure.resources")}
          value={(draft.resourceTypes ?? []).join(", ")}
          onChange={(e) =>
            edit((d) =>
              setResourceTypes(
                d,
                e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              ),
            )
          }
        />
      </label>
      {draft.market !== undefined && (
        <label>
          {t("boardgame.structure.marketSize")}{" "}
          <input
            aria-label={t("boardgame.structure.marketSize")}
            type="number"
            min={1}
            style={{ width: "4em" }}
            value={draft.market.size ?? 1}
            onChange={(e) => edit((d) => void (d.market!.size = Number(e.target.value)))}
          />
        </label>
      )}
    </p>
  );
}

export function StructurePanel({ text, setText }: { text: string; setText: (t: string) => void }) {
  const { t } = useTranslation();
  const draft = parseDraft(text);

  if (!draft) {
    // Structure editing needs a document to edit; the JSON pane is where a parse
    // error gets fixed, and pretending otherwise would silently discard the text.
    return <p role="alert">{t("boardgame.structure.needsJson")}</p>;
  }

  const edit = (mutate: (d: Draft) => void) => setText(editDraft(text, mutate));

  return (
    <div className="bg-structure">
      <h4>{t("boardgame.structure.basics")}</h4>
      <p style={row}>
        <label>
          {t("boardgame.structure.players")}{" "}
          <input
            aria-label={t("boardgame.structure.players")}
            value={(draft.players ?? []).join(", ")}
            onChange={(e) =>
              edit((d) =>
                setPlayers(
                  d,
                  e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                ),
              )
            }
          />
        </label>
      </p>
      <p style={row}>
        <label>
          {t("boardgame.structure.board")}{" "}
          <select
            aria-label={t("boardgame.structure.board")}
            value={draft.board?.type ?? "none"}
            onChange={(e) => edit((d) => setBoardType(d, e.target.value))}
          >
            {/* "none" is a schema value like the rest — a definition that omits `board`
                — so it renders as a value, not as translated prose. */}
            {["none", ...BOARD_TYPES].map((bt) => (
              <option key={bt} value={bt}>
                {bt}
              </option>
            ))}
          </select>
        </label>
        {(draft.board?.type === "squareGrid" || draft.board?.type === "hex") && (
          <>
            <input
              aria-label={t("boardgame.structure.width")}
              type="number"
              min={1}
              style={{ width: "4em" }}
              value={draft.board.width ?? 1}
              onChange={(e) => edit((d) => void (d.board!.width = Number(e.target.value)))}
            />
            ×
            <input
              aria-label={t("boardgame.structure.height")}
              type="number"
              min={1}
              style={{ width: "4em" }}
              value={draft.board.height ?? 1}
              onChange={(e) => edit((d) => void (d.board!.height = Number(e.target.value)))}
            />
          </>
        )}
      </p>

      {draft.board?.type === "squareGrid" && (
        <BoardSetup draft={draft} edit={edit} />
      )}

      {draft.board?.type === "nodeGraph" && <GraphSetup draft={draft} edit={edit} />}

      {(draft.resourceTypes !== undefined || draft.cards !== undefined) && (
        <EconomyRow draft={draft} edit={edit} />
      )}
      {draft.cards !== undefined && <CardTable draft={draft} edit={edit} />}

      <h4>{t("boardgame.structure.moves")}</h4>
      {(draft.moves ?? []).map((mv, i) => (
        <p key={i} style={row}>
          <input
            aria-label={t("boardgame.structure.moveId", { n: i + 1 })}
            value={mv.id ?? ""}
            style={{ width: "9em" }}
            onChange={(e) => edit((d) => void (d.moves![i].id = e.target.value))}
          />
          <select
            aria-label={t("boardgame.structure.moveRule", { n: i + 1 })}
            value={mv.rule ?? ""}
            onChange={(e) => edit((d) => void (d.moves![i].rule = e.target.value))}
          >
            {/* A rule the schema does not list would fail the Loader, so it is not offered.
                An existing unknown value stays selectable until the author replaces it. */}
            {!RULES.includes(mv.rule) && <option value={mv.rule}>{mv.rule || "—"}</option>}
            {RULES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => edit((d) => void d.moves!.splice(i, 1))}>
            {t("boardgame.structure.remove")}
          </button>
        </p>
      ))}
      <button
        type="button"
        onClick={() => edit((d) => void (d.moves = [...(d.moves ?? []), { id: freshMoveId(d), rule: DEFAULT_RULE }]))}
      >
        {t("boardgame.structure.addMove")}
      </button>

      <h4>{t("boardgame.structure.wins")}</h4>
      {(draft.winConditions ?? []).map((wc, i) => (
        <p key={i} style={row}>
          <select
            aria-label={t("boardgame.structure.winPrimitive", { n: i + 1 })}
            value={wc.primitive ?? ""}
            onChange={(e) => edit((d) => void (d.winConditions![i].primitive = e.target.value))}
          >
            {!PRIMITIVES.includes(wc.primitive) && <option value={wc.primitive}>{wc.primitive || "—"}</option>}
            {PRIMITIVES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <input
            aria-label={t("boardgame.structure.winSubject", { n: i + 1 })}
            value={wc.subject ?? ""}
            style={{ width: "7em" }}
            onChange={(e) => edit((d) => void (d.winConditions![i].subject = e.target.value))}
          />
          <select
            aria-label={t("boardgame.structure.winOutcome", { n: i + 1 })}
            value={wc.outcome ?? ""}
            onChange={(e) => edit((d) => void (d.winConditions![i].outcome = e.target.value))}
          >
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => edit((d) => void d.winConditions!.splice(i, 1))}>
            {t("boardgame.structure.remove")}
          </button>
        </p>
      ))}
      <button
        type="button"
        onClick={() =>
          edit(
            (d) =>
              void (d.winConditions = [
                ...(d.winConditions ?? []),
                { primitive: PRIMITIVES[0], subject: "active", outcome: OUTCOMES[0] },
              ]),
          )
        }
      >
        {t("boardgame.structure.addWin")}
      </button>
    </div>
  );
}
