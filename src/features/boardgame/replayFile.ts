// Replay export: the moves played in the preview, in the contract's Golden Replay
// shape — { game, commands, snapshots } — so a session an author just played can be
// dropped into fixtures/ verbatim, or handed to any consumer that replays the
// contract. The snapshots are recomputed through the engine, never accumulated in
// the UI: what the file certifies is what replay() derives, nothing else.

import { replay, type Command, type GameDefinition } from "../../contract/engine/index";

export interface ReplayFile {
  game: string;
  commands: Command[];
  snapshots: unknown[];
}

export function buildReplayFile(def: GameDefinition, commands: Command[]): ReplayFile {
  return { game: def.id, commands, snapshots: replay(def, commands) };
}

/** Compact history label: `move wPe→r3c4`, `place→r0c2`, `roll`. Data, not prose. */
export function labelForCommand(cmd: Command): string {
  const c = cmd as unknown as Record<string, unknown>;
  const bits: string[] = [cmd.type];
  for (const key of ["piece", "card", "resource", "voter", "leader", "with"]) {
    if (typeof c[key] === "string") bits.push(c[key] as string);
  }
  if (typeof c.index === "number") bits.push(`#${c.index}`);
  if (typeof c.choice === "string") bits.push(c.choice as string);
  if (typeof c.target === "string") bits.push(c.target as string);
  if (Array.isArray(c.team)) bits.push((c.team as string[]).join("+"));
  const head = bits.join(" ");
  return typeof c.to === "string" ? `${head}→${c.to}` : head;
}
