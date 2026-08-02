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
  board?: { type?: string; width?: number; height?: number; nodes?: string[] };
  moves?: DraftMove[];
  winConditions?: DraftWin[];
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

/** A new rule id that collides with nothing — phases and tests address moves by id. */
export function freshMoveId(draft: Draft): string {
  const taken = new Set((draft.moves ?? []).map((m) => m.id));
  for (let n = 1; ; n++) {
    const id = `move${n}`;
    if (!taken.has(id)) return id;
  }
}
