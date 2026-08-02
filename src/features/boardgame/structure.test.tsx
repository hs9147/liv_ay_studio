import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import schema from "../../contract/schema/game-definition.schema.json";
import vocabulary from "../../contract/schema/element-vocabulary.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import i18n from "../../i18n";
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
import { StructurePanel } from "./StructurePanel";
import { lintDefinition } from "./useDefinitionLint";

const TTT = JSON.stringify(ticTacToe, null, 2);

describe("the pickers can only offer what the Loader accepts", () => {
  it("takes every choice from the vendored schema, not a hand-kept list", () => {
    const s = schema as unknown as {
      properties: {
        moves: { items: { properties: { rule: { enum: string[] } } } };
        winConditions: { items: { properties: { primitive: { enum: string[] }; outcome: { enum: string[] } } } };
      };
    };
    expect([...RULES].sort()).toEqual([...s.properties.moves.items.properties.rule.enum].sort());
    expect([...PRIMITIVES].sort()).toEqual(
      [...s.properties.winConditions.items.properties.primitive.enum].sort(),
    );
    expect(OUTCOMES).toEqual(s.properties.winConditions.items.properties.outcome.enum);
  });

  it("offers no rule the capability gate would reject", () => {
    // The gate rejects anything not marked supported; the schema enum is the list
    // the pickers use, so this is the guarantee that picking cannot produce a fault.
    const supported = new Set(
      (vocabulary as unknown as { axes: Record<string, { options: { id: string; coverage: string }[] }> }).axes.move
        .options.filter((o) => o.coverage === "supported")
        .map((o) => o.id),
    );
    expect(RULES.filter((r) => !supported.has(r))).toEqual([]);
  });

  it("offers only board topologies the engine builds", () => {
    expect(BOARD_TYPES).toEqual(["nodeGraph", "hex", "squareGrid"]);
  });
});

describe("editDraft — the text stays the document", () => {
  it("writes a change back as two-space JSON", () => {
    const out = editDraft(TTT, (d) => setPlayers(d, ["X", "O", "Z"]));
    expect(JSON.parse(out).players).toEqual(["X", "O", "Z"]);
    expect(out).toContain('\n  "id"');
  });

  it("returns the text untouched when it is not a document", () => {
    expect(editDraft("{ broken", () => {})).toBe("{ broken");
    expect(parseDraft("[1,2]")).toBeNull();
  });

  it("keeps seats and roster in step — a seat for nobody is a fault", () => {
    const draft = parseDraft(TTT)!;
    setPlayers(draft, ["A", "B", "C"]);
    expect(draft.turn!.order).toEqual(["A", "B", "C"]);
  });

  it("replaces the board shape when the topology changes", () => {
    const draft = parseDraft(TTT)! as Draft;
    setBoardType(draft, "nodeGraph");
    expect(draft.board).toEqual({ type: "nodeGraph", nodes: [], edges: [] });
    setBoardType(draft, "none");
    expect(draft.board).toBeUndefined();
  });

  it("never reuses a move id", () => {
    const draft = parseDraft(TTT)!;
    draft.moves = [{ id: "move1", rule: "place" }];
    expect(freshMoveId(draft)).toBe("move2");
  });
});

describe("StructurePanel", () => {
  const renderPanel = (text: string) => {
    const setText = vi.fn();
    render(<StructurePanel text={text} setText={setText} />);
    return setText;
  };

  it("edits the same draft the JSON pane holds", async () => {
    await i18n.changeLanguage("ko");
    const setText = renderPanel(TTT);
    fireEvent.change(screen.getByLabelText(i18n.t("boardgame.structure.players")), {
      target: { value: "X, O, Z" },
    });
    expect(JSON.parse(setText.mock.calls[0][0]).players).toEqual(["X", "O", "Z"]);
  });

  it("adds a rule that lints clean, because it was chosen and not spelled", async () => {
    await i18n.changeLanguage("ko");
    const setText = renderPanel(TTT);
    fireEvent.click(screen.getByText(i18n.t("boardgame.structure.addMove")));
    const next = setText.mock.calls[0][0] as string;
    expect(lintDefinition(next).kind).toBe("valid");
    expect(JSON.parse(next).moves).toHaveLength(2);
  });

  it("sends the author to the JSON pane when the draft cannot be parsed", async () => {
    await i18n.changeLanguage("ko");
    renderPanel("{ half-typed");
    expect(screen.getByRole("alert")).toHaveTextContent(i18n.t("boardgame.structure.needsJson"));
  });
});
