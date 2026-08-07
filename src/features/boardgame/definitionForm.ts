// Structure editing over the same draft the JSON pane holds.
//
// The draft text stays the single source of truth: the form reads it and writes it
// back, so lint, preview, save and print all keep working on one document and there
// is no second model to drift. Every choice an author is offered comes from the
// VENDORED SCHEMA — the schema is the authority on what a legal value is, and the
// capability gate already guarantees its enums name only executable cells. That is
// why the pickers can never offer something the engine will reject: they are the
// same list the validator checks against.

import schema from "../../contract/schema/game-definition.schema.json";

type Enumerated = { enum: string[] };

const moveItems = (schema as unknown as {
  properties: {
    moves: { items: { properties: { rule: Enumerated } } };
    winConditions: { items: { properties: { primitive: Enumerated; outcome: Enumerated } } };
    board: { oneOf: { properties: { type: { const: string } } }[] };
  };
}).properties;

export const RULES: string[] = [...moveItems.moves.items.properties.rule.enum].sort();
export const PRIMITIVES: string[] = [...moveItems.winConditions.items.properties.primitive.enum].sort();
export const OUTCOMES: string[] = [...moveItems.winConditions.items.properties.outcome.enum];
export const BOARD_TYPES: string[] = moveItems.board.oneOf.map((o) => o.properties.type.const);

export interface DraftMove {
  id: string;
  rule: string;
  kind?: string;
  [key: string]: unknown;
}
export interface DraftWin {
  primitive: string;
  subject: string;
  outcome: string;
  [key: string]: unknown;
}
export interface Draft {
  metadata?: { name?: Record<string, string> };
  pieces?: DraftPiece[];
  players?: string[];
  turn?: { order?: string[]; mode?: string };
  board?: { type?: string; width?: number; height?: number; nodes?: string[]; edges?: [string, string][] };
  moves?: DraftMove[];
  winConditions?: DraftWin[];
  cards?: Record<string, DraftCard>;
  market?: { size?: number; deck?: string[]; shuffle?: boolean };
  playerDecks?: Record<string, string[]>;
  resourceTypes?: string[];
  supply?: Record<string, number>;
  [key: string]: unknown;
}

export function parseDraft(text: string): Draft | null {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Draft) : null;
  } catch {
    return null;
  }
}

/**
 * Apply a structural edit and hand back the text. Formatting is normalised to two
 * spaces, which is what the JSON pane and the example loader already use — a form
 * edit should not silently reflow an author's file into something unrecognisable.
 */
export function editDraft(text: string, mutate: (draft: Draft) => void): string {
  const draft = parseDraft(text);
  if (!draft) return text;
  mutate(draft);
  return JSON.stringify(draft, null, 2);
}

/** Players and the seat order move together: a seat for a player who does not exist is a fault. */
export function setPlayers(draft: Draft, players: string[]): void {
  draft.players = players;
  draft.turn = { ...(draft.turn ?? {}), order: players, mode: draft.turn?.mode ?? "sequential" };
}

/** Switching topology replaces the shape entirely — a grid's width means nothing to a graph. */
export function setBoardType(draft: Draft, type: string): void {
  if (type === "none") {
    delete draft.board;
    return;
  }
  if (type === "squareGrid" || type === "hex") {
    draft.board = { type, width: draft.board?.width ?? 3, height: draft.board?.height ?? 3 };
    return;
  }
  draft.board = { type, nodes: draft.board?.nodes ?? [], edges: [] } as Draft["board"];
}

export interface DraftPiece {
  id: string;
  owner: string;
  node?: string;
  kind?: string;
  [key: string]: unknown;
}

/**
 * Put a piece on `node`, or take whatever is there off the board.
 *
 * Three cases, and they are different on purpose. An occupied square hands the piece
 * back to the reserve (`node` deleted) rather than deleting the piece — a piece that
 * vanished because someone clicked twice would take its rules and references with it.
 * An empty square first tries to seat a piece the owner already has in reserve; only
 * when there is none does it mint a new one, so clicking around a board does not
 * breed pieces.
 */
export function toggleAt(draft: Draft, node: string, owner: string, kind?: string): void {
  const pieces = (draft.pieces ?? []) as DraftPiece[];
  const standing = pieces.find((p) => p.node === node);
  if (standing) {
    delete standing.node;
    draft.pieces = pieces;
    return;
  }
  const spare = pieces.find((p) => p.owner === owner && p.node === undefined && (kind ? p.kind === kind : true));
  if (spare) {
    spare.node = node;
  } else {
    pieces.push({ id: freshPieceId(draft, owner), owner, ...(kind ? { kind } : {}), node });
  }
  draft.pieces = pieces;
}

/** `a1`, `a2`… derived from the owner, so ids stay readable in the JSON pane. */
export function freshPieceId(draft: Draft, owner: string): string {
  const taken = new Set(((draft.pieces ?? []) as DraftPiece[]).map((p) => p.id));
  const stem = (owner[0] ?? "p").toLowerCase();
  for (let n = 1; ; n++) {
    const id = `${stem}${n}`;
    if (!taken.has(id)) return id;
  }
}

/** Grid nodes in the engine's own coordinate naming, so what the form writes is what it reads. */
export function gridNodes(width: number, height: number): string[][] {
  return Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => `r${r}c${c}`));
}

/** Add a node to a graph board. Nodes are named by the author, so a blank or duplicate is refused. */
export function addNode(draft: Draft, name: string): void {
  const id = name.trim();
  const nodes = draft.board?.nodes ?? [];
  if (!id || nodes.includes(id) || draft.board?.type !== "nodeGraph") return;
  draft.board = { ...draft.board, nodes: [...nodes, id] };
}

/**
 * Remove a node, and with it every edge that touched it and every piece that stood
 * there. An edge to a node that is gone is exactly the referential fault the Loader
 * catches; a piece left standing on it is worse, because the engine would build a
 * board the piece is not on.
 */
export function removeNode(draft: Draft, id: string): void {
  if (draft.board?.type !== "nodeGraph") return;
  draft.board = {
    ...draft.board,
    nodes: (draft.board.nodes ?? []).filter((n) => n !== id),
    edges: (draft.board.edges ?? []).filter(([a, b]) => a !== id && b !== id),
  };
  for (const piece of (draft.pieces ?? []) as DraftPiece[]) {
    if (piece.node === id) delete piece.node;
  }
}

/** Connect or disconnect two nodes. Adjacency is undirected, so the pair is matched either way round. */
export function toggleEdge(draft: Draft, a: string, b: string): void {
  if (draft.board?.type !== "nodeGraph" || a === b) return;
  const edges = draft.board.edges ?? [];
  const has = edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  draft.board = {
    ...draft.board,
    edges: has ? edges.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a))) : [...edges, [a, b]],
  };
}

/** Declare the resources a game trades in. Dropping one takes it out of the supply and every cost. */
export function setResourceTypes(draft: Draft, types: string[]): void {
  draft.resourceTypes = types;
  const keep = new Set(types);
  if (draft.supply) {
    draft.supply = Object.fromEntries(Object.entries(draft.supply).filter(([r]) => keep.has(r)));
  }
  for (const card of Object.values((draft.cards ?? {}) as Record<string, DraftCard>)) {
    if (!card.cost) continue;
    const cost = Object.fromEntries(Object.entries(card.cost).filter(([r]) => keep.has(r)));
    if (Object.keys(cost).length) card.cost = cost;
    else delete card.cost;
  }
  for (const move of draft.moves ?? []) {
    if (!move.cost || typeof move.cost !== "object") continue;
    const cost = Object.fromEntries(Object.entries(move.cost as Record<string, number>).filter(([r]) => keep.has(r)));
    if (Object.keys(cost).length) move.cost = cost;
    else delete move.cost;
  }
}

export interface DraftCard {
  points?: number;
  cost?: Record<string, number>;
  bonus?: string;
  value?: number;
  requires?: string[];
  [key: string]: unknown;
}

/**
 * Rename a card everywhere it is named, not just where it is defined.
 *
 * A card id is a reference target: decks list it, other cards require it. Renaming
 * only the definition key would leave every one of those pointing at nothing — the
 * exact fault the Loader's referential pass exists to catch, manufactured by the
 * editor itself. So the rename walks the references too.
 */
export function renameCard(draft: Draft, from: string, to: string): void {
  const cards = (draft.cards ?? {}) as Record<string, DraftCard>;
  if (!to || to === from || cards[to] !== undefined) return;
  // Object key order is the deck's printed order elsewhere in this repo, so rebuild
  // the map in place rather than deleting and appending.
  draft.cards = Object.fromEntries(
    Object.entries(cards).map(([id, card]) => [id === from ? to : id, card]),
  ) as Draft["cards"];
  const swap = (id: string) => (id === from ? to : id);
  if (draft.market?.deck) draft.market.deck = draft.market.deck.map(swap);
  for (const [player, deck] of Object.entries(draft.playerDecks ?? {})) {
    (draft.playerDecks as Record<string, string[]>)[player] = deck.map(swap);
  }
  for (const card of Object.values(draft.cards as Record<string, DraftCard>)) {
    if (card.requires) card.requires = card.requires.map(swap);
  }
}

/** Removing a card also removes the copies of it sitting in decks — a deck of a card that is gone cannot be dealt. */
export function removeCard(draft: Draft, id: string): void {
  const cards = { ...((draft.cards ?? {}) as Record<string, DraftCard>) };
  delete cards[id];
  draft.cards = cards as Draft["cards"];
  if (draft.market?.deck) draft.market.deck = draft.market.deck.filter((c) => c !== id);
  for (const [player, deck] of Object.entries(draft.playerDecks ?? {})) {
    (draft.playerDecks as Record<string, string[]>)[player] = deck.filter((c) => c !== id);
  }
  for (const card of Object.values(draft.cards as Record<string, DraftCard>)) {
    if (card.requires) card.requires = card.requires.filter((c) => c !== id);
  }
}

export function freshCardId(draft: Draft): string {
  const taken = new Set(Object.keys(draft.cards ?? {}));
  for (let n = 1; ; n++) {
    const id = `card${n}`;
    if (!taken.has(id)) return id;
  }
}

/** How many copies of a card the market deck holds — the count that decides how many print. */
export function deckCount(draft: Draft, id: string): number {
  return (draft.market?.deck ?? []).filter((c) => c === id).length;
}

/** Set the number of copies in the market deck, keeping every other card's order. */
export function setDeckCount(draft: Draft, id: string, count: number): void {
  const deck = (draft.market?.deck ?? []).filter((c) => c !== id);
  const wanted = Math.max(0, Math.floor(count));
  draft.market = {
    size: draft.market?.size ?? 1,
    ...draft.market,
    deck: [...deck, ...Array.from({ length: wanted }, () => id)],
  };
}

/** A new rule id that collides with nothing — phases and tests address moves by id. */
export function freshMoveId(draft: Draft): string {
  const taken = new Set((draft.moves ?? []).map((m) => m.id));
  for (let n = 1; ; n++) {
    const id = `move${n}`;
    if (!taken.has(id)) return id;
  }
}
