import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import schema from "../../contract/schema/game-definition.schema.json";
import vocabulary from "../../contract/schema/element-vocabulary.json";
import checkers from "../../contract/examples/checkers.json";
import chess from "../../contract/examples/chess.json";
import janggi from "../../contract/examples/janggi.json";
import ticTacToe from "../../contract/examples/tic-tac-toe.json";
import i18n from "../../i18n";
import {
  BOARD_TYPES,
  addNode,
  removeNode,
  setResourceTypes,
  toggleEdge,
  deckCount,
  freshCardId,
  removeCard,
  renameCard,
  setDeckCount,
  OUTCOMES,
  PRIMITIVES,
  RULES,
  editDraft,
  freshMoveId,
  gridNodes,
  parseDraft,
  setBoardType,
  setPlayers,
  toggleAt,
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

describe("toggleAt — clicking a square", () => {
  const grid = (): Draft => ({
    schemaVersion: "1.0.0",
    id: "g",
    metadata: { name: { ko: "g" } },
    players: ["A", "B"],
    turn: { order: ["A", "B"], mode: "sequential" },
    board: { type: "squareGrid", width: 2, height: 2 },
    pieces: [],
    moves: [{ id: "m", rule: "place" }],
    winConditions: [{ primitive: "allPassed", subject: "active", outcome: "draw" }],
  });

  it("seats a new piece on an empty square", () => {
    const d = grid();
    toggleAt(d, "r0c0", "A");
    expect(d.pieces).toEqual([{ id: "a1", owner: "A", node: "r0c0" }]);
  });

  it("sends a standing piece back to the reserve rather than deleting it", () => {
    // Deleting on a second click would take the piece's id — and anything referring
    // to it — with it. Reserve is recoverable; deletion is not.
    const d = grid();
    toggleAt(d, "r0c0", "A");
    toggleAt(d, "r0c0", "A");
    expect(d.pieces).toEqual([{ id: "a1", owner: "A" }]);
  });

  it("reuses a reserve piece before minting another", () => {
    // Otherwise clicking around a board breeds pieces the author never asked for.
    const d = grid();
    toggleAt(d, "r0c0", "A");
    toggleAt(d, "r0c0", "A"); // a1 to reserve
    toggleAt(d, "r1c1", "A");
    expect(d.pieces).toEqual([{ id: "a1", owner: "A", node: "r1c1" }]);
  });

  it("keeps each owner's pieces apart and matches the kind when one is asked for", () => {
    const d = grid();
    toggleAt(d, "r0c0", "A", "rook");
    toggleAt(d, "r0c1", "B", "pawn");
    toggleAt(d, "r0c0", "A"); // rook back to reserve
    toggleAt(d, "r1c0", "A", "pawn"); // the reserved rook must NOT be used
    expect(d.pieces).toEqual([
      { id: "a1", owner: "A", kind: "rook" },
      { id: "b1", owner: "B", kind: "pawn", node: "r0c1" },
      { id: "a2", owner: "A", kind: "pawn", node: "r1c0" },
    ]);
  });

  it("writes nodes in the engine's own coordinate naming", () => {
    // The form must read what it writes: r{row}c{col}, row 0 at the bottom.
    expect(gridNodes(2, 2)).toEqual([
      ["r0c0", "r0c1"],
      ["r1c0", "r1c1"],
    ]);
  });

  it("produces a definition that lints clean", () => {
    const d = grid();
    toggleAt(d, "r0c0", "A");
    toggleAt(d, "r1c1", "B");
    expect(lintDefinition(JSON.stringify(d)).kind).toBe("valid");
  });
});

describe("BoardSetup in the panel", () => {
  it("places a piece where the author clicked, by node name", async () => {
    await i18n.changeLanguage("ko");
    const setText = vi.fn();
    render(<StructurePanel text={TTT} setText={setText} />);
    fireEvent.click(screen.getByRole("button", { name: "r1c1" }));
    const pieces = JSON.parse(setText.mock.calls[0][0]).pieces as { id: string; node?: string }[];
    expect(pieces.find((p) => p.node === "r1c1")).toBeDefined();
  });
});

describe("card ids are reference targets, so editing one carries its references", () => {
  const market = (): Draft => ({
    schemaVersion: "1.0.0",
    id: "m",
    metadata: { name: { ko: "m" } },
    players: ["A", "B"],
    turn: { order: ["A", "B"], mode: "sequential" },
    resourceTypes: ["r"],
    supply: { r: 4 },
    cards: { c1: { points: 1, cost: { r: 1 } }, c2: { points: 2, requires: ["c1"] } },
    market: { size: 1, deck: ["c1", "c1", "c2"] },
    playerDecks: { A: ["c1"], B: ["c2"] },
    moves: [{ id: "buy", rule: "buy" }],
    winConditions: [{ primitive: "threshold", subject: "active", outcome: "subjectWins", params: { n: 2 } }],
  });

  it("renames the card everywhere it is named, not just where it is defined", () => {
    const d = market();
    renameCard(d, "c1", "ruby");
    expect(Object.keys(d.cards!)).toEqual(["ruby", "c2"]);
    expect(d.market!.deck).toEqual(["ruby", "ruby", "c2"]);
    expect(d.playerDecks!.A).toEqual(["ruby"]);
    expect(d.cards!.c2.requires).toEqual(["ruby"]);
    // The rename must not manufacture the very fault the Loader exists to catch.
    expect(lintDefinition(JSON.stringify(d)).kind).toBe("valid");
  });

  it("refuses a rename that would collide or empty the id", () => {
    const d = market();
    renameCard(d, "c1", "c2");
    renameCard(d, "c1", "");
    expect(Object.keys(d.cards!)).toEqual(["c1", "c2"]);
  });

  it("removes the copies in every deck along with the card", () => {
    const d = market();
    removeCard(d, "c1");
    expect(Object.keys(d.cards!)).toEqual(["c2"]);
    expect(d.market!.deck).toEqual(["c2"]);
    expect(d.playerDecks!.A).toEqual([]);
    expect(d.cards!.c2.requires).toEqual([]);
    expect(lintDefinition(JSON.stringify(d)).kind).toBe("valid");
  });

  it("counts and sets copies in the deck, since copies are a deck fact", () => {
    const d = market();
    expect(deckCount(d, "c1")).toBe(2);
    setDeckCount(d, "c1", 3);
    expect(deckCount(d, "c1")).toBe(3);
    expect(deckCount(d, "c2")).toBe(1); // untouched
    setDeckCount(d, "c1", 0);
    expect(d.market!.deck).toEqual(["c2"]);
  });

  it("never reuses a card id", () => {
    expect(freshCardId(market())).toBe("card1");
  });
});

describe("CardTable in the panel", () => {
  const withCards = JSON.stringify(
    {
      schemaVersion: "1.0.0",
      id: "m",
      metadata: { name: { ko: "m" } },
      players: ["A", "B"],
      turn: { order: ["A", "B"], mode: "sequential" },
      resourceTypes: ["r"],
      supply: { r: 4 },
      cards: { c1: { points: 1, cost: { r: 2 } } },
      market: { size: 1, deck: ["c1"] },
      moves: [{ id: "buy", rule: "buy" }],
      winConditions: [{ primitive: "threshold", subject: "active", outcome: "subjectWins", params: { n: 2 } }],
    },
    null,
    2,
  );

  it("drops a zero cost rather than writing one down", async () => {
    // A cost of zero is not a cost; leaving it in makes the printed card and the
    // buy rule disagree about what is free.
    await i18n.changeLanguage("ko");
    const setText = vi.fn();
    render(<StructurePanel text={withCards} setText={setText} />);
    const costField = screen.getByLabelText(i18n.t("boardgame.structure.cardCost", { id: "c1", resource: "r" }));
    fireEvent.change(costField, { target: { value: "0" } });
    const cleared = JSON.parse(setText.mock.calls[0][0]).cards.c1;
    expect(cleared.cost).toBeUndefined();
    expect(cleared.points).toBe(1); // only the cost went
  });

  it("writes a cost the author typed", async () => {
    await i18n.changeLanguage("ko");
    const setText = vi.fn();
    render(<StructurePanel text={withCards} setText={setText} />);
    fireEvent.change(screen.getByLabelText(i18n.t("boardgame.structure.cardCost", { id: "c1", resource: "r" })), {
      target: { value: "5" },
    });
    expect(JSON.parse(setText.mock.calls[0][0]).cards.c1.cost).toEqual({ r: 5 });
  });

  it("edits copies through the deck, and the result lints clean", async () => {
    await i18n.changeLanguage("ko");
    const setText = vi.fn();
    render(<StructurePanel text={withCards} setText={setText} />);
    fireEvent.change(screen.getByLabelText(i18n.t("boardgame.structure.cardCopies", { id: "c1" })), {
      target: { value: "3" },
    });
    const next = setText.mock.calls[0][0] as string;
    expect(JSON.parse(next).market.deck).toEqual(["c1", "c1", "c1"]);
    expect(lintDefinition(next).kind).toBe("valid");
  });

  it("shows no card section for a game that has no cards", async () => {
    await i18n.changeLanguage("ko");
    render(<StructurePanel text={TTT} setText={vi.fn()} />);
    expect(screen.queryByText(i18n.t("boardgame.structure.cards"))).not.toBeInTheDocument();
  });
});

describe("graph boards — nodes carry their edges and their pieces", () => {
  const graph = (): Draft => ({
    schemaVersion: "1.0.0",
    id: "g",
    metadata: { name: { ko: "g" } },
    players: ["A", "B"],
    turn: { order: ["A", "B"], mode: "sequential" },
    board: { type: "nodeGraph", nodes: ["TL", "TR", "W"], edges: [["TL", "TR"], ["TL", "W"]] },
    pieces: [{ id: "a1", owner: "A", node: "TL" }],
    moves: [{ id: "slide", rule: "slide-adjacent-empty" }],
    winConditions: [{ primitive: "noLegalMoves", subject: "active", outcome: "activeLoses" }],
  });

  it("adds a node, refusing a blank or a duplicate", () => {
    const d = graph();
    addNode(d, "BR");
    addNode(d, "TL");
    addNode(d, "  ");
    expect(d.board!.nodes).toEqual(["TL", "TR", "W", "BR"]);
  });

  it("takes the edges and the standing pieces with a removed node", () => {
    // An edge to a node that is gone is a referential fault; a piece left standing
    // on it is worse — the engine would build a board the piece is not on.
    const d = graph();
    removeNode(d, "TL");
    expect(d.board!.nodes).toEqual(["TR", "W"]);
    expect(d.board!.edges).toEqual([]);
    expect(d.pieces![0].node).toBeUndefined();
    expect(lintDefinition(JSON.stringify(d)).kind).toBe("valid");
  });

  it("treats adjacency as undirected", () => {
    const d = graph();
    toggleEdge(d, "TR", "TL"); // the same pair, written the other way round
    expect(d.board!.edges).toEqual([["TL", "W"]]);
    toggleEdge(d, "TR", "W");
    expect(d.board!.edges).toEqual([["TL", "W"], ["TR", "W"]]);
    expect(lintDefinition(JSON.stringify(d)).kind).toBe("valid");
  });

  it("refuses to link a node to itself", () => {
    const d = graph();
    toggleEdge(d, "TL", "TL");
    expect(d.board!.edges).toHaveLength(2);
  });
});

describe("declaring resources rewrites what refers to them", () => {
  const economy = (): Draft => ({
    schemaVersion: "1.0.0",
    id: "e",
    metadata: { name: { ko: "e" } },
    players: ["A", "B"],
    turn: { order: ["A", "B"], mode: "sequential" },
    resourceTypes: ["r", "g"],
    supply: { r: 4, g: 4 },
    cards: { c1: { points: 1, cost: { r: 1, g: 2 } } },
    market: { size: 1, deck: ["c1"] },
    moves: [{ id: "buy", rule: "buy" }, { id: "build", rule: "place", cost: { g: 1 } }],
    winConditions: [{ primitive: "threshold", subject: "active", outcome: "subjectWins", params: { n: 1 } }],
  });

  it("drops a retired resource from the supply and from every cost", () => {
    // Leaving a cost in a currency the game no longer has is unpayable — the action
    // would simply never be offered, with nothing saying why.
    const d = economy();
    setResourceTypes(d, ["r"]);
    expect(d.supply).toEqual({ r: 4 });
    expect(d.cards!.c1.cost).toEqual({ r: 1 });
    expect(d.moves![1].cost).toBeUndefined();
    expect(lintDefinition(JSON.stringify(d)).kind).toBe("valid");
  });
});

describe("GraphSetup and EconomyRow in the panel", () => {
  const GRAPH = JSON.stringify(
    {
      schemaVersion: "1.0.0",
      id: "g",
      metadata: { name: { ko: "g" } },
      players: ["A", "B"],
      turn: { order: ["A", "B"], mode: "sequential" },
      board: { type: "nodeGraph", nodes: ["TL", "TR"], edges: [] },
      pieces: [],
      moves: [{ id: "slide", rule: "slide-adjacent-empty" }],
      winConditions: [{ primitive: "noLegalMoves", subject: "active", outcome: "activeLoses" }],
    },
    null,
    2,
  );

  it("links two nodes from the checkbox that names them", async () => {
    await i18n.changeLanguage("ko");
    const setText = vi.fn();
    render(<StructurePanel text={GRAPH} setText={setText} />);
    fireEvent.click(screen.getByLabelText(i18n.t("boardgame.structure.edge", { from: "TL", to: "TR" })));
    const next = setText.mock.calls[0][0] as string;
    expect(JSON.parse(next).board.edges).toEqual([["TL", "TR"]]);
    expect(lintDefinition(next).kind).toBe("valid");
  });

  it("shows the grid for grids and the node list for graphs, never both", async () => {
    await i18n.changeLanguage("ko");
    const { unmount } = render(<StructurePanel text={GRAPH} setText={vi.fn()} />);
    expect(screen.getByText(i18n.t("boardgame.structure.nodes"))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("boardgame.structure.setup"))).not.toBeInTheDocument();
    unmount();
    render(<StructurePanel text={TTT} setText={vi.fn()} />);
    expect(screen.getByText(i18n.t("boardgame.structure.setup"))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("boardgame.structure.nodes"))).not.toBeInTheDocument();
  });
});

describe("every vendored example survives a round trip through the form", () => {
  // The editor's claim is that it edits real definitions, not toy ones. Parsing and
  // writing back must change nothing, and the panel must render each of them without
  // throwing — a game whose shape the form cannot show is a game it cannot edit.
  const EXAMPLES: Record<string, unknown> = { ticTacToe, chess, janggi, checkers };

  it.each(Object.keys(EXAMPLES))("round-trips %s unchanged", (name) => {
    const text = JSON.stringify(EXAMPLES[name], null, 2);
    expect(editDraft(text, () => {})).toBe(text);
    expect(lintDefinition(text).kind).toBe("valid");
  });

  it.each(Object.keys(EXAMPLES))("renders the form for %s", (name) => {
    const text = JSON.stringify(EXAMPLES[name], null, 2);
    const { unmount } = render(<StructurePanel text={text} setText={vi.fn()} />);
    expect(screen.getByText(i18n.t("boardgame.structure.moves"))).toBeInTheDocument();
    unmount();
  });
});
