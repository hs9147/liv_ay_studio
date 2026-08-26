// Mechanics primitive library (boardgame-runtime-final §3.1). Win conditions and
// rules are expressed as combinations of these general primitives — never as
// named per-game rules. Each primitive must be reusable across >=2 games (§8);
// they are the executable "cells" of the element matrix (axes F/J).

import type { GameDefinition, GameState } from "./types";
import { legalMovesFor, pseudoMovesFor } from "./engine";
import { buildBoard, facing, ownerMap } from "./board";

/** True when `player` has no legal action. Powers stalemate/trap victory (gonu, chess draw). */
export function noLegalMoves(def: GameDefinition, state: GameState, player: string): boolean {
  return legalMovesFor(def, state, player).length === 0;
}

const LINE_DIRECTIONS: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/**
 * True when `player` has n of their pieces in an unbroken straight line on a
 * coordinate board. Powers alignment victory (tic-tac-toe n=3, gomoku n=5,
 * connect-style games). Requires a coordinate topology (squareGrid); on a
 * coordinate-less board it is vacuously false.
 */
export function lineOfN(def: GameDefinition, state: GameState, player: string, n: number): boolean {
  if (n <= 0 || !def.board) return false;
  const board = buildBoard(def, state);
  const owner = ownerMap(def);
  const own = new Set<string>();
  for (const [pieceId, node] of Object.entries(state.pieces)) {
    if (node == null || owner[pieceId] !== player) continue;
    const c = board.coordOf(node);
    if (c) own.add(key(c[0], c[1]));
  }
  if (own.size < n) return false;
  for (const cell of own) {
    const [x, y] = cell.split(",").map(Number);
    for (const [dx, dy] of LINE_DIRECTIONS) {
      let count = 1;
      let nx = x + dx;
      let ny = y + dy;
      while (own.has(key(nx, ny))) {
        count++;
        if (count >= n) return true;
        nx += dx;
        ny += dy;
      }
    }
  }
  return false;
}

function key(x: number, y: number): string {
  return `${x},${y}`;
}

/** True when every player whose role's team differs from `team` is dead. Powers team-elimination victory (Mafia/Werewolf lynch-out). */
export function teamElimination(def: GameDefinition, state: GameState, team: string): boolean {
  if (!def.roleTeams || !state.roles || !state.alive) return false;
  return Object.entries(state.roles).every(([player, role]) => {
    if (def.roleTeams![role] === team) return true;
    return !state.alive![player];
  });
}

/** True when `team`'s living headcount is >= every other team's, and at least one of `team` is alive. Powers parity victory (the hidden minority wins once it can no longer be outvoted). */
export function teamParity(def: GameDefinition, state: GameState, team: string): boolean {
  if (!def.roleTeams || !state.roles || !state.alive) return false;
  let own = 0;
  const otherCounts: Record<string, number> = {};
  for (const [player, role] of Object.entries(state.roles)) {
    if (!state.alive![player]) continue;
    const t = def.roleTeams![role];
    if (t === team) own++;
    else otherCounts[t] = (otherCounts[t] ?? 0) + 1;
  }
  if (own === 0) return false;
  return Object.values(otherCounts).every((n) => own >= n);
}

/** True when every piece not owned by `player` is off-board. Powers last-standing victory (breakthrough, chess loss-of-all). */
export function elimination(def: GameDefinition, state: GameState, player: string): boolean {
  return (def.pieces ?? []).filter((p) => p.owner !== player).every((p) => state.pieces[p.id] == null);
}

/**
 * True when any enemy pseudo-move would capture `player`'s royal piece — i.e. the
 * royal is in check. Uses pseudo-moves (unfiltered) for attack detection to avoid
 * recursion. Powers check/checkmate: checkmate = all(isThreatened, noLegalMoves).
 */
export function isThreatened(def: GameDefinition, state: GameState, player: string): boolean {
  if (!def.royal) return false;
  const royalIds = new Set(
    (def.pieces ?? [])
      .filter((p) => p.owner === player && (state.kinds?.[p.id] ?? p.kind) === def.royal!.kind)
      .map((p) => p.id),
  );
  if (royalIds.size === 0) return false;
  for (const enemy of def.turn.order) {
    if (enemy === player) continue;
    for (const m of pseudoMovesFor(def, state, enemy)) {
      if (m.captures && royalIds.has(m.captures)) return true;
    }
  }
  return false;
}

/**
 * True when `player` has an on-board piece on the opponent's back rank (the far
 * edge relative to the player's facing). Powers reach-the-goal victory
 * (breakthrough, and race games generally). Requires a squareGrid.
 */
export function raceToGoal(
  def: GameDefinition,
  state: GameState,
  player: string,
  goalNodes?: string[],
): boolean {
  // Widening (matrix §6.13): the goal named as a node set. A nodeGraph has no
  // coordinates, so a track's finish cannot be expressed as a far rank — but the
  // question is the same one, asked of a different topology.
  if (goalNodes && goalNodes.length > 0) {
    const goal = new Set(goalNodes);
    const ownerByPiece = ownerMap(def);
    for (const [pieceId, node] of Object.entries(state.pieces)) {
      if (node == null || ownerByPiece[pieceId] !== player) continue;
      if (goal.has(node)) return true;
    }
    return false;
  }
  if (!def.board || def.board.type !== "squareGrid") return false;
  const goalY = facing(def, player) > 0 ? def.board.height - 1 : 0;
  const board = buildBoard(def, state);
  const owner = ownerMap(def);
  for (const [pieceId, node] of Object.entries(state.pieces)) {
    if (node == null || owner[pieceId] !== player) continue;
    const c = board.coordOf(node);
    if (c && c[1] === goalY) return true;
  }
  return false;
}

/**
 * How many pairs of `player`'s own pieces sit on adjacent nodes, each pair counted
 * once. Unlike every other primitive here this returns a count rather than a truth
 * value: what a tile is worth depends on what it touches, so the objective pays per
 * pair (Ark Nova's enclosures, Terraforming Mars' tiles).
 */
export function adjacentPairs(def: GameDefinition, state: GameState, player: string): number {
  if (!def.board) return 0;
  const board = buildBoard(def, state);
  const owner = ownerMap(def);
  const mine = new Set<string>();
  for (const [pieceId, node] of Object.entries(state.pieces)) {
    if (node != null && owner[pieceId] === player) mine.add(node);
  }
  let pairs = 0;
  for (const node of mine) {
    for (const other of board.adjacent(node)) if (mine.has(other) && other > node) pairs++;
  }
  return pairs;
}
