// The Board·Rule Editor half of Phase 3a's DoD: the parts of a Definition an author
// edits most, as controls instead of hand-typed JSON. Every list is driven by the
// vendored schema, so a rule or a victory primitive is CHOSEN rather than spelled —
// which removes the largest class of lint error at the source rather than reporting
// it afterwards. The draft text remains the document; this panel only edits it.

import { useTranslation } from "react-i18next";

import {
  BOARD_TYPES,
  OUTCOMES,
  PRIMITIVES,
  RULES,
  editDraft,
  freshMoveId,
  parseDraft,
  setBoardType,
  setPlayers,
  type Draft,
} from "./definitionForm";

const row: React.CSSProperties = { display: "flex", gap: "0.3em", alignItems: "center", marginBottom: "0.3em" };

// Alphabetical order would open a new action as `approve`, a Tier-3 social ballot —
// a strange thing to hand someone adding their first rule. `pass` means the same
// thing in every game that has it, so it is the honest neutral start.
const DEFAULT_RULE = RULES.includes("pass") ? "pass" : RULES[0];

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
