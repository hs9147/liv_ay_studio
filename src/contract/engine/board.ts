// Board abstraction (element axis A). Both board topologies expose the same
// interface — adjacency (for movement) and coordinates (for geometric
// primitives like lineOfN). squareGrid is a real topology, not sugar over
// nodeGraph, because line-of-N needs coordinates that a bare graph lacks.

import type { GameDefinition } from "./types";

export interface Board {
  nodes: string[];
  adjacent: (node: string) => string[];
  /** Grid coordinate [x, y], or null for coordinate-less topologies (nodeGraph). */
  coordOf: (node: string) => [number, number] | null;
  /** Node at grid coordinate, or null if out of bounds / coordinate-less. */
  nodeAt: (x: number, y: number) => string | null;
}

/**
 * Player facing on a coordinate board (+1 = toward increasing y, -1 = toward 0).
 * Convention: turn.order[0] faces +1, everyone else -1. Lets "forward" movement
 * (breakthrough men, chess pawns) be declared once with owner-relative vectors,
 * not duplicated per player. v1 games are two-player.
 */
export function facing(def: GameDefinition, player: string): number {
  return def.turn.order.indexOf(player) === 0 ? 1 : -1;
}

const ORTHOGONAL: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const KING: [number, number][] = [
  ...ORTHOGONAL,
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** The six axial directions of a hex grid: [dq, dr]. */
const HEX: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

export function buildBoard(def: GameDefinition, state?: { addedNodes?: string[]; addedEdges?: [string, string][] }): Board {
  const board = def.board;
  if (!board) throw new Error("buildBoard called on a game without a board");
  if (board.type === "nodeGraph") {
    // Modular boards grow during play: nodes and edges added by a module join the map (axis C).
    const nodes = [...board.nodes, ...(state?.addedNodes ?? [])];
    const edges = [...board.edges, ...(state?.addedEdges ?? [])];
    const adj = new Map<string, string[]>();
    for (const n of nodes) adj.set(n, []);
    for (const [a, b] of edges) {
      adj.get(a)?.push(b);
      adj.get(b)?.push(a);
    }
    return { nodes, adjacent: (n) => adj.get(n) ?? [], coordOf: () => null, nodeAt: () => null };
  }
  if (board.type === "hex") {
    // Axial coordinates (q, r): six neighbours, and `step` vectors are read in the same
    // space, so a hex direction slides the way a rook does on a square grid.
    const { width, height } = board;
    const nodes: string[] = [];
    const coord = new Map<string, [number, number]>();
    const id = (q: number, r: number) => `q${q}r${r}`;
    for (let r = 0; r < height; r++) {
      for (let q = 0; q < width; q++) {
        nodes.push(id(q, r));
        coord.set(id(q, r), [q, r]);
      }
    }
    const nodeAt = (q: number, r: number): string | null =>
      q >= 0 && q < width && r >= 0 && r < height ? id(q, r) : null;
    const adjacent = (n: string): string[] => {
      const c = coord.get(n);
      if (!c) return [];
      const out: string[] = [];
      for (const [dq, dr] of HEX) {
        const to = nodeAt(c[0] + dq, c[1] + dr);
        if (to) out.push(to);
      }
      return out;
    };
    return { nodes, adjacent, coordOf: (n) => coord.get(n) ?? null, nodeAt };
  }

  const { width, height, adjacency } = board;
  const nodes: string[] = [];
  const coord = new Map<string, [number, number]>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = cellId(x, y);
      nodes.push(id);
      coord.set(id, [x, y]);
    }
  }
  const deltas = adjacency === "king" ? KING : ORTHOGONAL;
  const adjacent = (n: string): string[] => {
    const c = coord.get(n);
    if (!c) return [];
    const [x, y] = c;
    const out: string[] = [];
    for (const [dx, dy] of deltas) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) out.push(cellId(nx, ny));
    }
    return out;
  };
  const nodeAt = (x: number, y: number): string | null =>
    x >= 0 && x < width && y >= 0 && y < height ? cellId(x, y) : null;
  return { nodes, adjacent, coordOf: (n) => coord.get(n) ?? null, nodeAt };
}

export function cellId(x: number, y: number): string {
  return `r${y}c${x}`;
}

export function ownerMap(def: GameDefinition): Record<string, string> {
  const m: Record<string, string> = {};
  for (const p of def.pieces ?? []) m[p.id] = p.owner;
  return m;
}
