// Pure play-panel logic, kept out of the component so it can be tested headless:
// how a LegalMove the engine offers becomes the Command the engine executes, and
// how a move is labelled. The mapping is mechanical — every field a Command needs
// is already on the LegalMove, because pseudoMovesFor tags what it generates.

import type { Command, LegalMove } from "../../contract/engine/index";

export function commandFor(m: LegalMove): Command | null {
  switch (m.rule) {
    case "slide-adjacent-empty":
    case "step":
    case "jump-capture":
      return m.piece && m.to ? { type: "move", piece: m.piece, to: m.to } : null;
    case "place":
      return m.to ? { type: "place", to: m.to } : null;
    case "gain":
      return m.resource ? { type: "gain", resource: m.resource } : null;
    case "buy":
      return m.card ? { type: "buy", card: m.card } : null;
    case "play":
      return m.card ? { type: "play", card: m.card } : null;
    case "playSequence":
      return m.index !== undefined ? { type: "playSequence", index: m.index } : null;
    case "roll":
      return { type: "roll" };
    case "trackMove":
      // The pawn is the whole choice: the distance was already fixed by the roll.
      return m.piece ? { type: "trackMove", piece: m.piece } : null;
    case "hold":
      return { type: "hold" };
    case "draw":
      return { type: "draw" };
    case "pass":
      return { type: "pass" };
    case "vote":
      return m.voter && m.to ? { type: "vote", voter: m.voter, target: m.to } : null;
    case "questVote":
      return m.voter && m.to ? { type: "questVote", voter: m.voter, choice: m.to as "succeed" | "fail" } : null;
    case "approve":
      return m.voter && m.to ? { type: "approve", voter: m.voter, choice: m.to as "approve" | "reject" } : null;
    case "propose":
      return m.voter && m.team ? { type: "propose", leader: m.voter, team: m.team } : null;
    case "trade":
      return m.with ? { type: "trade", with: m.with } : null;
    case "bid":
      // The one payload a player names rather than selects; the engine still hands
      // us the enumerated ladder, so each rung is its own button.
      return m.amount !== undefined ? { type: "bid", amount: m.amount } : null;
  }
}

/** Compact, data-only label: `step wPe→r3c4 ×bPd` — piece ids and nodes, not prose. */
export function labelFor(m: LegalMove): string {
  const bits: string[] = [m.rule];
  if (m.piece) bits.push(m.piece);
  if (m.card) bits.push(m.card);
  if (m.resource) bits.push(m.resource);
  if (m.index !== undefined) bits.push(`#${m.index}`);
  if (m.amount !== undefined) bits.push(String(m.amount));
  if (m.team) bits.push(m.team.join("+"));
  if (m.with) bits.push(m.with);
  const head = bits.join(" ");
  const dest = m.to ? `→${m.to}` : "";
  const take = m.captures ? ` ×${m.captures}` : "";
  return `${head}${dest}${take}`;
}
