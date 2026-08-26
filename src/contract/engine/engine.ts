// Deterministic reference engine (B3/B4): same command sequence => same state.
// No randomness, no wall-clock, stable enumeration order. This TS implementation
// is the authoritative semantics; the Unity C# engine must pass the same fixtures.
//
// The engine knows no game. It interprets element-axis options: move rules
// (axis E) generate/apply commands; win primitives (axis J) are evaluated as
// combinations over general primitives (axis F). Games are pure data.

import type {
  TrackDef,
  WinParams, Command, EffectDef, GameDefinition, GameState, LegalMove, WinConditionDef } from "./types";
import { buildBoard, facing, ownerMap, type Board } from "./board";
import {
  adjacentPairs,
  elimination,
  isThreatened,
  lineOfN,
  noLegalMoves,
  raceToGoal,
  teamElimination,
  teamParity,
} from "./primitives";

export class EngineError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
    this.name = "EngineError";
  }
}

/** Seat order in force: the one play decided this round, or the declared one. */
export function orderOf(def: GameDefinition, state: GameState): string[] {
  return state.order ?? def.turn.order;
}

export function activePlayer(def: GameDefinition, state: GameState): string {
  return orderOf(def, state)[state.turnIndex];
}

/** Deterministic PRNG (mulberry32) — advances an unsigned 32-bit state (B4). */
function nextRng(s: number): number {
  let t = (s + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
  t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Seeded Fisher–Yates shuffle. Returns the shuffled copy and the advanced PRNG state (B4). */
function seededShuffle<T>(arr: T[], seed: number): [T[], number] {
  const a = [...arr];
  let r = seed;
  for (let i = a.length - 1; i > 0; i--) {
    r = nextRng(r);
    const j = r % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return [a, r];
}

/** Roll the action-die pool from the seeded PRNG. Returns the pool and the advanced state (B4). */
/**
 * Walk `steps` spaces from `from`. A looping track wraps; otherwise a walk that would
 * pass the end stops ON the end — the alternative (refusing the move) deadlocks a race
 * the moment a pawn is closer to the finish than the die can land on it.
 */
function trackAdvance(track: TrackDef, from: string, steps: number): string | null {
  const at = track.order.indexOf(from);
  if (at < 0) return null;
  const raw = at + steps;
  return track.loop
    ? track.order[((raw % track.order.length) + track.order.length) % track.order.length]
    : track.order[Math.min(raw, track.order.length - 1)];
}

function rollDicePool(def: GameDefinition, seed: number): [string[], number] {
  const { count, faces } = def.actionDice!;
  const pool: string[] = [];
  let r = seed;
  for (let i = 0; i < count; i++) {
    r = nextRng(r);
    pool.push(faces[r % faces.length]);
  }
  return [pool, r];
}

/** Games that score players need a points ledger: a threshold to reach, or a final comparison. */
function usesPoints(def: GameDefinition): boolean {
  return def.winConditions.some(
    (wc) =>
      wc.outcome === "mostPointsWins" ||
      wc.primitive === "threshold" ||
      (wc.of ?? []).some((s) => s.primitive === "threshold"),
  );
}

export function createInitialState(def: GameDefinition): GameState {
  const pieces: Record<string, string | null> = {};
  for (const p of def.pieces ?? []) pieces[p.id] = p.node ?? null;
  const state: GameState = { status: "playing", winner: null, turnIndex: 0, pieces };

  if (def.resourceTypes || usesPoints(def)) {
    const points: Record<string, number> = {};
    for (const player of def.players) points[player] = 0;
    state.points = points;
  }
  if (def.resourceTypes) {
    const resources: Record<string, Record<string, number>> = {};
    const bonuses: Record<string, Record<string, number>> = {};
    for (const player of def.players) {
      resources[player] = {};
      bonuses[player] = {};
      for (const r of def.resourceTypes) {
        resources[player][r] = 0;
        bonuses[player][r] = 0;
      }
    }
    const size = def.market?.size ?? 0;
    let deck = def.market?.deck ?? [];
    if (def.market?.shuffle && def.rngSeed !== undefined) {
      const [shuffled, rngAfter] = seededShuffle(deck, def.rngSeed);
      deck = shuffled;
      state.deck = shuffled; // persist the shuffled order for market refills
      state.rng = rngAfter;
    }
    state.resources = resources;
    state.bonuses = bonuses;
    state.supply = { ...(def.supply ?? {}) };
    state.market = deck.slice(0, size);
    state.deckPos = size;
  }
  if (def.playerDecks) {
    const deckZone: Record<string, string[]> = {};
    const hand: Record<string, string[]> = {};
    const discard: Record<string, string[]> = {};
    for (const player of def.players) {
      deckZone[player] = [...(def.playerDecks[player] ?? [])];
      hand[player] = [];
      discard[player] = [];
    }
    for (let i = 0; i < (def.initialHandSize ?? 0); i++) {
      for (const player of def.players) {
        const card = deckZone[player].shift();
        if (card !== undefined) hand[player].push(card);
      }
    }
    state.deckZone = deckZone;
    state.hand = hand;
    state.discard = discard;
  }
  if (def.sequence) {
    state.stackTop = 0;
    state.strikes = 0;
  }
  if (def.playerRoles) {
    state.roles = { ...def.playerRoles };
    const alive: Record<string, boolean> = {};
    for (const player of def.players) alive[player] = true;
    state.alive = alive;
    state.votes = {};
  }
  if (def.moves.some((m) => m.rule === "questVote")) {
    state.teamScore = {};
    state.round = 0;
  }
  if (def.rounds !== undefined) state.round = 0;
  if (def.phases) state.phaseIndex = 0;
  if (def.actionPoints !== undefined) state.apLeft = def.actionPoints;
  if (def.turn.orderBy === "initiative") state.initiative = {};
  if (def.moves.some((m) => m.rule === "pass")) state.passStreak = 0;
  if (def.moves.some((m) => m.unmovedOnly)) state.moved = {};
  if (def.moves.some((m) => m.lastMoveThrough)) state.lastMove = null;
  if (def.moves.some((m) => m.chainCapture)) state.chained = null;
  if (def.kindVisibility) {
    // Hidden kinds live in state so view() has something to redact — the definition's
    // printed kinds are the deal, exactly as playerRoles is the deal for mafia.
    const kinds = { ...(state.kinds ?? {}) };
    for (const p of def.pieces ?? []) if (p.kind !== undefined) kinds[p.id] = p.kind;
    state.kinds = kinds;
  }
  if (def.auction) {
    state.highBid = 0;
    state.highBidder = null;
  }
  if (def.questTeamSize !== undefined) {
    state.leaderIndex = 0;
    state.rejectionStreak = 0;
    state.phase = "propose";
  }
  if (def.rngSeed !== undefined) {
    if (state.rng === undefined) state.rng = def.rngSeed;
    if (def.moves.some((m) => m.rule === "roll" || m.rule === "hold" || m.rule === "trackMove"))
      state.pending = 0;
  }
  if (def.actionDice) {
    const [pool, rngAfter] = rollDicePool(def, state.rng ?? 0);
    state.dicePool = pool;
    state.rng = rngAfter;
  }
  if (def.diceSetup) {
    // Dice as pieces: the roll lands on each piece's kind, so what a player holds is
    // dealt, not chosen. Everything downstream is the ordinary kind machinery.
    const kinds = { ...(state.kinds ?? {}) };
    let r = state.rng ?? 0;
    for (const id of def.diceSetup.pieces) {
      r = nextRng(r);
      kinds[id] = def.diceSetup.faces[r % def.diceSetup.faces.length];
    }
    state.kinds = kinds;
    state.rng = r;
  }
  if (def.randomSetup) {
    // Where the game starts is drawn, not written: the same seed always deals the same board.
    const [shuffled, rngAfter] = seededShuffle(def.randomSetup.nodes, state.rng ?? def.rngSeed ?? 0);
    def.randomSetup.pieces.forEach((id, i) => {
      if (shuffled[i] !== undefined) state.pieces[id] = shuffled[i];
    });
    state.rng = rngAfter;
  }
  // Campaign: what the previous session left behind overrides this setup (axis C).
  return def.initialState ? { ...state, ...def.initialState } : state;
}

export function legalMoves(def: GameDefinition, state: GameState): LegalMove[] {
  return legalMovesFor(def, state, activePlayer(def, state));
}

/**
 * Everything that may be submitted right now, by anyone.
 *
 * `legalMoves` answers for the ACTIVE player, which is the whole answer in a
 * sequential game. It is not the whole answer during a simultaneous round: once the
 * first voter has voted, the active player has nothing left to do while the other
 * voters still owe a command, and the list goes empty with the round still open. A
 * consumer driving itself off that empty list concludes the game is stuck — which is
 * most of a hidden-role game's length.
 *
 * Asking every player unconditionally is wrong in the other direction, because
 * `legalMovesFor(p)` means "if it were p's turn": on white's move it returns black's
 * moves, and `applyCommand` rejects the first one played.
 *
 * So: the active player's moves when there are any, and only otherwise the union
 * over all players. This lives here rather than in each client because two of them
 * had already written their own version of it, which is the drift B3 exists to
 * prevent — a UI and an analysis tool disagreeing about what a game is waiting for.
 */
export function playableMoves(def: GameDefinition, state: GameState): LegalMove[] {
  const active = legalMoves(def, state);
  if (active.length > 0) return active;
  return def.players.flatMap((p) => legalMovesFor(def, state, p));
}

/**
 * Candidate moves before king-safety filtering. For coordinate topologies with a
 * `royal` piece, a pseudo-move may leave the mover's own royal in check; use it
 * for attack detection (isThreatened), not as the set a player may actually pick.
 *
 * `forAttack` generates only the capturing reach — step rules whose target may
 * capture — and excludes throughSafety rules, which cannot capture and whose own
 * safety guard would otherwise recurse into this very projection.
 */
export function pseudoMovesFor(def: GameDefinition, state: GameState, player: string, forAttack = false): LegalMove[] {
  if (state.status !== "playing") return [];
  const board = def.board ? buildBoard(def, state) : null;
  const pieces = def.pieces ?? [];
  const owner = ownerMap(def);
  const nodeToPiece = new Map<string, string>();
  for (const [id, node] of Object.entries(state.pieces)) if (node != null) nodeToPiece.set(node, id);
  const occupied = (node: string) => nodeToPiece.has(node);
  // Effective kind: a transformed piece (promotion) moves by its new kind, not its printed one.
  const kindOf = (p: { id: string; kind?: string }) => state.kinds?.[p.id] ?? p.kind;
  const out: LegalMove[] = [];

  const phase = def.phases?.[state.phaseIndex ?? 0];
  for (const mv of def.moves) {
    // Attack projection: only rules that could capture threaten a square.
    if (forAttack && (mv.throughSafety || mv.rule !== "step" || mv.params?.target === "empty")) continue;
    // Turn phases: only the moves this phase allows exist right now.
    if (phase && !phase.moves.includes(mv.id)) continue;
    // Variable player powers: a rule declared for specific players is unavailable
    // to everyone else, so asymmetric factions differ in the verbs they may use.
    if (mv.players && !mv.players.includes(player)) continue;
    // Action dice: a rule that costs a die is unavailable unless that face was rolled.
    // What you rolled decides what you may do this round.
    if (mv.requiresDie && !(state.dicePool ?? []).includes(mv.requiresDie)) continue;
    // Guard config (§6.7): on offer only while the named nodes are empty (queenside b1).
    if (mv.requiresEmpty?.some((n) => occupied(n))) continue;
    // Action cost: a rule you cannot pay for is not on offer. A trade's `give` is a cost too.
    if (mv.cost && !canPay(state, player, mv.cost)) continue;
    if (mv.give && !canPay(state, player, mv.give)) continue;
    const spendsDie = mv.requiresDie;
    const mark = (m: LegalMove): LegalMove => ({
      ...m,
      ...(spendsDie ? { die: spendsDie } : {}),
      ...(mv.cost ? { cost: mv.cost } : {}),
      ...(mv.into ? { into: mv.into } : {}),
      ...(mv.effects ? { effects: mv.effects, ...(mv.when ? { when: mv.when } : {}) } : {}),
      ...(mv.chainCapture ? { chain: true } : {}),
    });
    const tag =
      spendsDie !== undefined ||
      mv.cost !== undefined ||
      mv.into !== undefined ||
      mv.effects !== undefined ||
      mv.chainCapture !== undefined;
    const before = out.length;
    if (mv.rule === "slide-adjacent-empty" && board) {
      for (const p of pieces) {
        if (p.owner !== player) continue;
        const from = state.pieces[p.id];
        if (from == null) continue;
        for (const to of board.adjacent(from)) {
          if (!occupied(to)) out.push({ rule: "slide-adjacent-empty", piece: p.id, to });
        }
      }
    } else if (mv.rule === "place" && board) {
      // A kind-filtered placement draws only from reserves of that kind — with dice
      // pieces, that is the pattern rule: a cell demanding a six is offered only to
      // a player still holding one. zoneRestricted walls where the rule may place.
      const zone = mv.withinNodes ? new Set(mv.withinNodes) : null;
      const hasReserve = pieces.some(
        (p) => p.owner === player && state.pieces[p.id] == null && (!mv.kind || kindOf(p) === mv.kind),
      );
      if (hasReserve) {
        // Stacking placements share a node (cubes pile up); ordinary ones claim it.
        for (const node of board.nodes) {
          if (zone && !zone.has(node)) continue;
          if (mv.stack || !occupied(node)) out.push({ rule: "place", to: node, ...(mv.kind ? { kind: mv.kind } : {}) });
        }
      }
    } else if (mv.rule === "gain") {
      for (const r of def.resourceTypes ?? []) {
        if ((state.supply?.[r] ?? 0) > 0) out.push({ rule: "gain", resource: r });
      }
    } else if (mv.rule === "buy") {
      for (const card of state.market ?? []) {
        if (canAfford(def, state, player, card)) out.push({ rule: "buy", card });
      }
    } else if (mv.rule === "trade") {
      // A deal is on offer with any partner who can cover their side of it.
      for (const partner of def.players) {
        if (partner === player) continue;
        if (mv.get && !canPay(state, partner, mv.get)) continue;
        out.push({ rule: "trade", with: partner, ...(mv.give ? { give: mv.give } : {}), ...(mv.get ? { get: mv.get } : {}) });
      }
    } else if (mv.rule === "bid") {
      // The legal bids are a finite ladder: above the standing bid, up to what the
      // player actually holds. Enumerating them keeps legalMoves a list — the same
      // reason `propose` enumerates teams rather than accepting an arbitrary one.
      const lot = state.market?.[0];
      const currency = def.auction?.resource;
      if (lot !== undefined && currency !== undefined) {
        const purse = state.resources?.[player]?.[currency] ?? 0;
        for (let amount = (state.highBid ?? 0) + 1; amount <= purse; amount++) {
          out.push({ rule: "bid", amount });
        }
      }
    } else if (mv.rule === "pass") {
      out.push({ rule: "pass" });
    } else if (mv.rule === "roll") {
      // Press-your-luck rolls again on top of a standing pending — that IS the game.
      // A race roll does not: the value is a distance waiting to be spent, so rolling
      // twice would silently discard the first roll.
      if (mv.pressLuck !== false || !(state.pending ?? 0)) out.push({ rule: "roll" });
    } else if (mv.rule === "trackMove") {
      const steps = state.pending ?? 0;
      if (steps > 0 && def.track) {
        for (const p of pieces) {
          if (p.owner !== player) continue;
          const from = state.pieces[p.id];
          if (from == null) continue;
          const to = trackAdvance(def.track, from, steps);
          // Landing where you started means two different things. On a looping track it
          // is a full lap — a real walk, and refusing it deadlocks the game whenever the
          // die matches the lap length (the self-play replay found exactly that). On a
          // finite track it can only mean the pawn is already on the finish with nowhere
          // left to go, and offering that no-op would burn a turn for nothing.
          if (to == null || (!def.track.loop && to === from)) continue;
          const walk: LegalMove = { rule: "trackMove", piece: p.id, to };
          if (mv.hitReturn) {
            // Contact's third outcome: the occupant is neither taken nor compared — it
            // loses its progress. Everyone standing there who is not ours goes home.
            const sent = pieces.filter((q) => q.owner !== player && state.pieces[q.id] === to).map((q) => q.id);
            if (sent.length) walk.returns = sent;
          }
          out.push(walk);
        }
      }
    } else if (mv.rule === "hold") {
      out.push({ rule: "hold" });
    } else if (mv.rule === "draw") {
      if ((state.deckZone?.[player]?.length ?? 0) + (state.discard?.[player]?.length ?? 0) > 0) {
        out.push({ rule: "draw" });
      }
    } else if (mv.rule === "play") {
      for (const card of new Set(state.hand?.[player] ?? [])) out.push({ rule: "play", card });
    } else if (mv.rule === "playSequence") {
      // Addressed by hand position: with handVisibility "others" the actor cannot
      // see these cards, so naming them would leak information they do not hold.
      const hand = state.hand?.[player] ?? [];
      for (let i = 0; i < hand.length; i++) out.push({ rule: "playSequence", index: i });
    } else if (mv.rule === "vote") {
      if (state.alive?.[player] && state.votes?.[player] === undefined) {
        for (const target of def.players) {
          if (target !== player && state.alive?.[target]) out.push({ rule: "vote", voter: player, to: target });
        }
      }
    } else if (mv.rule === "questVote") {
      const onTeam = !state.proposedTeam || state.proposedTeam.includes(player);
      const rightPhase = state.phase === undefined || state.phase === "quest";
      if (rightPhase && onTeam && state.alive?.[player] && state.votes?.[player] === undefined) {
        out.push({ rule: "questVote", voter: player, to: "succeed" });
        // Only players on a designated team may sabotage a quest; others must always succeed
        // (Avalon's core asymmetry, expressed as data via questFailTeams — not a hardcoded team name).
        const team = def.roleTeams?.[state.roles?.[player] ?? ""];
        if (!def.questFailTeams || (team !== undefined && def.questFailTeams.includes(team))) {
          out.push({ rule: "questVote", voter: player, to: "fail" });
        }
      }
    } else if (mv.rule === "propose") {
      if (state.phase === "propose" && def.turn.order[state.leaderIndex ?? 0] === player && def.questTeamSize) {
        for (const team of combinations(def.players, def.questTeamSize)) out.push({ rule: "propose", voter: player, team });
      }
    } else if (mv.rule === "approve") {
      if (state.phase === "approve" && state.alive?.[player] && state.votes?.[player] === undefined) {
        out.push({ rule: "approve", voter: player, to: "approve" });
        out.push({ rule: "approve", voter: player, to: "reject" });
      }
    } else if (mv.rule === "step" && mv.params && board) {
      const { vectors, forward, target, capture, range, screens, through, screenNotKinds, captureNotKinds } = mv.params;
      // Effective kind of whatever occupies a node (cannon-vs-cannon restrictions).
      const kindAt = (id: string) => {
        const pc = pieces.find((p) => p.id === id);
        return pc ? kindOf(pc) : undefined;
      };
      // lastMoveGuard: only squares the previous move flew over are on offer.
      const throughSet = mv.lastMoveThrough ? passedThrough(def, state) : null;
      // zoneRestricted: this rule's destinations are walled into a fixed node set (the palace).
      const zone = mv.withinNodes ? new Set(mv.withinNodes) : null;
      // throughSafety: the enemy's capturing reach, computed once for this rule.
      const unsafe = mv.throughSafety ? unsafeFor(def, state, player) : null;
      // Castling: the partner piece the effect displaces must be unmoved too.
      const partnerMoved =
        mv.unmovedOnly && (mv.effects?.some((e) => e.op === "movePiece" && state.moved?.[e.piece]) ?? false);
      const f = forward ? facing(def, player) : 1;
      const reach = range ?? 1;
      for (const p of pieces) {
        if (p.owner !== player) continue;
        if (mv.kind && kindOf(p) !== mv.kind) continue;
        if (mv.unmovedOnly && (state.moved?.[p.id] || partnerMoved)) continue;
        const from = state.pieces[p.id];
        if (from == null) continue;
        // Cannot castle out of check: a throughSafety move may not start from an attacked square.
        if (unsafe?.has(from)) continue;
        const c = board.coordOf(from);
        if (!c) continue;
        for (const [vi, [dx, dy]] of vectors.entries()) {
          // legBlock: a blockable leaper's legs must all be empty (janggi horse/elephant).
          const legs = through?.[vi];
          if (
            legs &&
            legs.some(([lx, ly]) => {
              const leg = board.nodeAt(c[0] + lx, c[1] + ly * f);
              return !leg || occupied(leg);
            })
          )
            continue;
          // Screen slide: the piece flies over pieces and may land only once it has
          // crossed exactly `screens` of them, so an enemy in line with no screen
          // between is safe from a cannon while a screened one is not.
          let jumped = 0;
          for (let k = 1; k <= reach; k++) {
            const dest = board.nodeAt(c[0] + dx * k, c[1] + dy * f * k);
            if (!dest) break;
            // throughSafety: the vector may skip squares (castling's [2,0]); every square
            // strictly between must be empty and outside the enemy's capturing reach.
            if (unsafe && transitUnsafe(board, c, dx * k, dy * f * k, nodeToPiece, unsafe)) continue;
            const occupantId = nodeToPiece.get(dest);
            const mayLand = screens === undefined || jumped === screens;
            if (occupantId == null) {
              if (
                mayLand &&
                (target === "empty" || target === "move-or-capture") &&
                (!throughSet || throughSet.has(dest)) &&
                (!zone || zone.has(dest))
              ) {
                out.push({ rule: "step", piece: p.id, to: dest });
              }
              continue; // slide through empties (range > 1)
            }
            if (
              mayLand &&
              owner[occupantId] !== player &&
              (target === "enemy" || target === "move-or-capture") &&
              (!throughSet || throughSet.has(dest)) &&
              (!zone || zone.has(dest)) &&
              !captureNotKinds?.includes(kindAt(occupantId) ?? "")
            ) {
              const lm: LegalMove = { rule: "step", piece: p.id, to: dest };
              if (capture === "replace" || capture === "byRank") lm.captures = occupantId;
              // byRank: the attack is legal whatever the ranks — you may charge a
              // stronger piece and die learning what it was. Resolution differs, not legality.
              if (capture === "byRank") lm.resolve = "byRank";
              out.push(lm);
            }
            if (screens === undefined) break; // any piece blocks an ordinary slide
            if (screenNotKinds?.includes(kindAt(occupantId) ?? "")) break; // a forbidden screen kills the line
            jumped++;
            if (jumped > screens) break; // nothing further along this line can qualify
          }
        }
      }
    } else if (mv.rule === "jump-capture" && mv.params && board) {
      const { vectors, forward, capture } = mv.params;
      const zone = mv.withinNodes ? new Set(mv.withinNodes) : null;
      const f = forward ? facing(def, player) : 1;
      for (const p of pieces) {
        if (p.owner !== player) continue;
        if (mv.kind && kindOf(p) !== mv.kind) continue;
        if (mv.unmovedOnly && state.moved?.[p.id]) continue;
        const from = state.pieces[p.id];
        if (from == null) continue;
        const c = board.coordOf(from);
        if (!c) continue;
        for (const [dx, dy] of vectors) {
          const mid = board.nodeAt(c[0] + dx, c[1] + dy * f);
          if (!mid) continue;
          const jumped = nodeToPiece.get(mid);
          if (jumped == null || owner[jumped] === player) continue; // must leap an enemy
          const land = board.nodeAt(c[0] + 2 * dx, c[1] + 2 * dy * f);
          if (!land || nodeToPiece.has(land)) continue; // landing must be empty
          if (zone && !zone.has(land)) continue;
          const lm: LegalMove = { rule: "jump-capture", piece: p.id, to: land };
          if (capture === "replace") lm.captures = jumped;
          out.push(lm);
        }
      }
    }
    // Tag whatever this rule just generated with what it spends — the die face and the
    // resources — so applyCommand charges for it without re-deriving which rule it came from.
    if (tag) for (let i = before; i < out.length; i++) out[i] = mark(out[i]);
  }
  // Mid-capture-chain, the mover is pinned: only the chained piece's captures exist.
  const result =
    state.chained && owner[state.chained] === player
      ? out.filter((m) => m.piece === state.chained && m.captures)
      : out;
  result.sort(
    (a, b) =>
      cmp(a.rule, b.rule) ||
      cmp(a.piece ?? "", b.piece ?? "") ||
      cmp(a.to ?? "", b.to ?? "") ||
      cmp(a.resource ?? "", b.resource ?? "") ||
      cmp(a.card ?? "", b.card ?? "") ||
      (a.amount ?? 0) - (b.amount ?? 0),
  );
  return result;
}

/** Every card the player has acquired, wherever it sits (deck, hand or the researched pile). */
function ownedCards(state: GameState, player: string): string[] {
  return [...(state.deckZone?.[player] ?? []), ...(state.hand?.[player] ?? []), ...(state.discard?.[player] ?? [])];
}

function canAfford(def: GameDefinition, state: GameState, player: string, cardId: string): boolean {
  const card = def.cards?.[cardId];
  if (!card) return false;
  // Prerequisites: a technology is unavailable until what it builds on is owned.
  if (card.requires?.length) {
    const owned = ownedCards(state, player);
    if (!card.requires.every((r) => owned.includes(r))) return false;
  }
  const res = state.resources?.[player] ?? {};
  const bon = state.bonuses?.[player] ?? {};
  for (const [gem, need] of Object.entries(card.cost ?? {})) {
    const pay = Math.max(0, need - (bon[gem] ?? 0));
    if ((res[gem] ?? 0) < pay) return false;
  }
  return true;
}

/** Moves a player may actually make. If a `royal` piece is declared, moves that leave it in check are removed. */
export function legalMovesFor(def: GameDefinition, state: GameState, player: string): LegalMove[] {
  const moves = pseudoMovesFor(def, state, player);
  const safe = !def.royal
    ? moves
    : moves.filter((m) => {
        if (!m.piece || m.to == null) return true;
        const pieces = { ...state.pieces, [m.piece]: m.to };
        if (m.captures) pieces[m.captures] = null;
        return !isThreatened(def, { ...state, pieces }, player);
      });
  // Forced capture (checkers): when any capture is legal, only captures are.
  if (def.mandatoryCapture) {
    const captures = safe.filter((m) => m.captures);
    if (captures.length > 0) return captures;
  }
  return safe;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Can this player pay an action's cost right now? */
function canPay(state: GameState, player: string, cost: Record<string, number>): boolean {
  const res = state.resources?.[player] ?? {};
  return Object.entries(cost).every(([r, need]) => (res[r] ?? 0) >= need);
}

/** Charge an action's cost, returning it to supply. No-op when the move costs nothing. */
function payCost(state: GameState, player: string, cost?: Record<string, number>): Partial<GameState> {
  if (!cost) return {};
  const resources = cloneCounts(state.resources);
  const supply = { ...state.supply };
  for (const [r, need] of Object.entries(cost)) {
    resources[player][r] = (resources[player][r] ?? 0) - need;
    supply[r] = (supply[r] ?? 0) + need;
  }
  return { resources, supply };
}

/** Remove one die of the given face from the pool. No-op when the move costs nothing. */
function spendDie(state: GameState, die?: string): Partial<GameState> {
  if (!die || !state.dicePool) return {};
  const pool = [...state.dicePool];
  const i = pool.indexOf(die);
  if (i >= 0) pool.splice(i, 1);
  return { dicePool: pool };
}

/**
 * Apply a played card's effects to one player. The engine dispatches on `op` and never
 * reads a card id, so what a card does lives entirely in the definition (B2).
 */
/** Squares the last-moved piece passed over: strictly between its from and to, on its line. */
function passedThrough(def: GameDefinition, state: GameState): Set<string> {
  const out = new Set<string>();
  const lm = state.lastMove;
  if (!lm || !def.board) return out;
  const board = buildBoard(def, state);
  const a = board.coordOf(lm.from);
  const b = board.coordOf(lm.to);
  if (!a || !b) return out;
  const spanX = b[0] - a[0];
  const spanY = b[1] - a[1];
  // Only a straight or diagonal line has a well-defined path.
  if (spanX !== 0 && spanY !== 0 && Math.abs(spanX) !== Math.abs(spanY)) return out;
  const steps = Math.max(Math.abs(spanX), Math.abs(spanY));
  for (let k = 1; k < steps; k++) {
    const node = board.nodeAt(a[0] + Math.sign(spanX) * k, a[1] + Math.sign(spanY) * k);
    if (node) out.add(node);
  }
  return out;
}

/** Every square some enemy of `player` could capture on right now (throughSafety's projection). */
function unsafeFor(def: GameDefinition, state: GameState, player: string): Set<string> {
  const out = new Set<string>();
  for (const enemy of def.turn.order) {
    if (enemy === player) continue;
    for (const m of pseudoMovesFor(def, state, enemy, true)) if (m.to) out.add(m.to);
  }
  return out;
}

/** True when the straight/diagonal transit from `c` by (tx,ty) crosses an occupied or attacked square. */
function transitUnsafe(
  board: Board,
  c: [number, number],
  tx: number,
  ty: number,
  nodeToPiece: Map<string, string>,
  unsafe: Set<string>,
): boolean {
  if (tx !== 0 && ty !== 0 && Math.abs(tx) !== Math.abs(ty)) return false; // no well-defined path
  const steps = Math.max(Math.abs(tx), Math.abs(ty));
  for (let s = 1; s < steps; s++) {
    const node = board.nodeAt(c[0] + Math.sign(tx) * s, c[1] + Math.sign(ty) * s);
    if (!node || nodeToPiece.has(node) || unsafe.has(node)) return true;
  }
  return false;
}

/** Does a finished move satisfy its rule's `when` gate? Absent gate = always; present fields AND. */
function moveWhenHolds(def: GameDefinition, state: GameState, player: string, move: LegalMove): boolean {
  const when = move.when;
  if (!when) return true;
  if (when.farRank) {
    // The mover's far rank — the same geometry raceToGoal reads (squareGrid only).
    if (!def.board || def.board.type !== "squareGrid" || !move.to) return false;
    const goalY = facing(def, player) > 0 ? def.board.height - 1 : 0;
    const c = buildBoard(def, state).coordOf(move.to);
    if (!c || c[1] !== goalY) return false;
  }
  return true;
}

function applyEffects(
  def: GameDefinition,
  state: GameState,
  player: string,
  effects: EffectDef[],
  ctx: { piece?: string; lastMoved?: string } = {},
): Partial<GameState> {
  // Only the ledgers the effects actually touch appear in the patch: a game that
  // scores but holds no resources must not grow an empty resource ledger.
  const patch: Partial<GameState> = {};
  for (const e of effects) {
    if (e.op === "gain") {
      const resources = (patch.resources ??= cloneCounts(state.resources));
      resources[player][e.resource] = (resources[player][e.resource] ?? 0) + e.amount;
    } else if (e.op === "score") {
      const points = (patch.points ??= { ...state.points });
      points[player] = (points[player] ?? 0) + e.amount;
    } else if (e.op === "transformKind") {
      // Promotion: the moved piece's kind changes, and every kind-filtered rule follows it.
      if (ctx.piece) {
        const kinds = (patch.kinds ??= { ...(state.kinds ?? {}) });
        kinds[ctx.piece] = e.kind;
      }
    } else if (e.op === "removePiece") {
      // En passant: the removed piece is not the one on the destination but the one that just moved.
      if (e.target === "lastMoved" && ctx.lastMoved) {
        const pieces = (patch.pieces ??= { ...state.pieces });
        pieces[ctx.lastMoved] = null;
      }
    } else if (e.op === "movePiece") {
      // Castling's second half: the rook travels by the king's rule, and its history closes too.
      const pieces = (patch.pieces ??= { ...state.pieces });
      pieces[e.piece] = e.to;
      if (state.moved !== undefined) {
        const moved = (patch.moved ??= { ...state.moved });
        moved[e.piece] = true;
      }
    } else if (e.op === "addModule") {
      // Modular board: the map grows by the module this effect names.
      const module = def.modules?.[e.module];
      if (module) {
        patch.addedNodes = [...(patch.addedNodes ?? state.addedNodes ?? []), ...module.nodes];
        patch.addedEdges = [...(patch.addedEdges ?? state.addedEdges ?? []), ...module.edges];
      }
    } else {
      // The discard comes back shuffled and on top, so what was already drawn is drawn again soon.
      const [shuffled, rngAfter] = seededShuffle(state.discard?.[player] ?? [], patch.rng ?? state.rng ?? 0);
      const deckZone = (patch.deckZone ??= cloneZones(state.deckZone));
      const discard = (patch.discard ??= cloneZones(state.discard));
      deckZone[player] = [...shuffled, ...deckZone[player]];
      discard[player] = [];
      patch.rng = rngAfter;
    }
  }
  return patch;
}

/**
 * Round-boundary output: every player gains each entry's `resource` equal to what they
 * hold of `from`. Production is not drawn from `supply` — a production track pays out of
 * the general stock, which is why holding it is worth more than taking the resource once.
 */
function produce(def: GameDefinition, state: GameState): Record<string, Record<string, number>> {
  const resources = cloneCounts(state.resources);
  for (const player of def.players) {
    for (const p of def.production!) {
      resources[player][p.resource] = (resources[player][p.resource] ?? 0) + (resources[player][p.from] ?? 0);
    }
  }
  return resources;
}

/** Players sorted by the initiative they declared this round; unset counts as last, ties keep seat order. */
function byInitiative(def: GameDefinition, state: GameState): string[] {
  const declared = state.initiative ?? {};
  return def.turn.order
    .map((player, seat) => ({ player, seat, value: declared[player] ?? Infinity }))
    .sort((a, b) => a.value - b.value || a.seat - b.seat)
    .map((e) => e.player);
}

/** Move every hand `direction` seats along the turn order (drafting). */
function rotateHands(def: GameDefinition, state: GameState): Record<string, string[]> {
  const order = def.turn.order;
  const n = order.length;
  const shift = ((def.passHands!.direction % n) + n) % n;
  // Assigned in turn order, not rotated order: key order is part of a deterministic snapshot (B4).
  const hand: Record<string, string[]> = {};
  for (let i = 0; i < n; i++) hand[order[i]] = state.hand?.[order[(i - shift + n) % n]] ?? [];
  return hand;
}

/**
 * How many complete groups of `n` identical cards the player has collected — counted over
 * the played pile only, since a set is what you laid down, not what you were still holding.
 */
function completeSets(state: GameState, player: string, n: number): number {
  const counts: Record<string, number> = {};
  for (const card of state.discard?.[player] ?? []) counts[card] = (counts[card] ?? 0) + 1;
  return Object.values(counts).reduce((sets, held) => sets + Math.floor(held / n), 0);
}

/** True when this player has strictly more pieces on the board than anyone else. */
function hasMajority(def: GameDefinition, state: GameState, player: string): boolean {
  const owner = ownerMap(def);
  const count: Record<string, number> = {};
  for (const [pieceId, node] of Object.entries(state.pieces)) {
    if (node != null) count[owner[pieceId]] = (count[owner[pieceId]] ?? 0) + 1;
  }
  const mine = count[player] ?? 0;
  return def.players.every((p) => p === player || (count[p] ?? 0) < mine);
}

/** Most pieces standing on any one node. Board-wide, so the subject player is irrelevant. */
function tallestPile(state: GameState): number {
  const perNode: Record<string, number> = {};
  let tallest = 0;
  for (const node of Object.values(state.pieces)) {
    if (node == null) continue;
    perNode[node] = (perNode[node] ?? 0) + 1;
    if (perNode[node] > tallest) tallest = perNode[node];
  }
  return tallest;
}

/** Return placed pieces of the recalled kind to reserve, freeing the spaces they held. */
function recallPieces(def: GameDefinition, state: GameState): Record<string, string | null> {
  const kind = def.recall!.kind;
  const pieces = { ...state.pieces };
  for (const p of def.pieces ?? []) {
    if (kind === undefined || p.kind === kind) pieces[p.id] = null;
  }
  return pieces;
}

/** Award every objective's points to each player who satisfies it. Pure; returns a new state. */
function scoreObjectives(def: GameDefinition, state: GameState): GameState {
  if (!def.objectives?.length) return state;
  const points = { ...state.points };
  for (const player of def.players) {
    for (const obj of def.objectives) {
      // A personal objective pays nobody else — the private half of a semi-co-op.
      if (obj.player !== undefined && obj.player !== player) continue;
      // Counting objectives pay per occurrence; every other primitive pays once when it holds.
      if (obj.primitive === "setCollection") {
        points[player] = (points[player] ?? 0) + obj.points * completeSets(state, player, obj.params?.n ?? Infinity);
      } else if (obj.primitive === "adjacencyScoring") {
        points[player] = (points[player] ?? 0) + obj.points * adjacentPairs(def, state, player);
      } else if (leafHolds(def, state, obj.primitive, player, obj.params)) {
        points[player] = (points[player] ?? 0) + obj.points;
      }
    }
  }
  return { ...state, points };
}

/** Player with the strictly highest points, or null when tied (a shared result, not an arbitrary winner). */
function highestScorer(def: GameDefinition, state: GameState): string | null {
  let best: string | null = null;
  let bestScore = -Infinity;
  let tied = false;
  for (const player of def.players) {
    const score = state.points?.[player] ?? 0;
    if (score > bestScore) {
      bestScore = score;
      best = player;
      tied = false;
    } else if (score === bestScore) tied = true;
  }
  return tied ? null : best;
}

/** All size-k subsets of `items`, in stable order (deterministic enumeration, B4). */
function combinations<T>(items: T[], k: number): T[][] {
  if (k < 0 || k > items.length) return [];
  if (k === 0) return [[]];
  if (k === items.length) return [items.slice()];
  const [head, ...rest] = items;
  const withHead = combinations(rest, k - 1).map((c) => [head, ...c]);
  const withoutHead = combinations(rest, k);
  return [...withHead, ...withoutHead];
}

function lowestReserve(
  def: GameDefinition,
  state: GameState,
  player: string,
  kind?: string,
): string | undefined {
  return (def.pieces ?? [])
    .filter(
      (p) =>
        p.owner === player &&
        state.pieces[p.id] == null &&
        (kind === undefined || (state.kinds?.[p.id] ?? p.kind) === kind),
    )
    .map((p) => p.id)
    .sort(cmp)[0];
}

function cloneCounts(src?: Record<string, Record<string, number>>): Record<string, Record<string, number>> {
  return Object.fromEntries(Object.entries(src ?? {}).map(([k, m]) => [k, { ...m }]));
}

function cloneZones(src?: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(src ?? {}).map(([k, a]) => [k, [...a]]));
}

/**
 * Axis G — the state as one player may see it: their own hand is visible, other
 * players' hand cards are redacted to "hidden" (count preserved), and every
 * deck's order/content is hidden (count preserved). Discards are face-up.
 * Deterministic engine state is complete; visibility is a per-viewer projection.
 */
export function view(def: GameDefinition, state: GameState, viewer: string): GameState {
  if (
    !state.hand &&
    !state.deckZone &&
    !state.roles &&
    !def.kindVisibility &&
    !(def.pieces ?? []).some((p) => p.hidden)
  ) {
    return state;
  }
  const hide = (cards: string[]) => cards.map(() => "hidden");
  // "own": you see only your own hand (ordinary card games).
  // "others": you see every hand except your own (Hanabi) — the exact inverse.
  const seesOwnHand = (def.handVisibility ?? "own") === "own";
  const hand = state.hand
    ? Object.fromEntries(
        Object.entries(state.hand).map(([p, c]) => [p, (p === viewer) === seesOwnHand ? [...c] : hide(c)]),
      )
    : undefined;
  const deckZone = state.deckZone
    ? Object.fromEntries(Object.entries(state.deckZone).map(([p, c]) => [p, hide(c)]))
    : undefined;
  const roles = state.roles
    ? Object.fromEntries(Object.entries(state.roles).map(([p, r]) => [p, p === viewer ? r : "hidden"]))
    : undefined;
  // Secret ballot: individual questVote choices are redacted while the round is in
  // progress (only the aggregate outcome is ever revealed, via teamScore, on resolution).
  // The `vote` rule (Mafia-style lynch) is an open ballot by design and stays public.
  const secretBallot = def.moves.some((m) => m.rule === "questVote");
  const votes =
    secretBallot && state.votes
      ? Object.fromEntries(Object.entries(state.votes).map(([p, c]) => [p, p === viewer ? c : "hidden"]))
      : undefined;
  // Hidden kinds: the table sees where every piece stands and not what any of them is.
  const owner = ownerMap(def);
  const kinds =
    def.kindVisibility && state.kinds
      ? Object.fromEntries(
          Object.entries(state.kinds).map(([id, k]) => [id, owner[id] === viewer ? k : "hidden"]),
        )
      : undefined;
  // Hidden pieces: where they stand is the owner's information, not the table's.
  const hiddenIds = (def.pieces ?? []).filter((p) => p.hidden && p.owner !== viewer).map((p) => p.id);
  const pieces = hiddenIds.length
    ? Object.fromEntries(Object.entries(state.pieces).map(([id, n]) => [id, hiddenIds.includes(id) ? null : n]))
    : undefined;
  return {
    ...state,
    ...(pieces ? { pieces } : {}),
    ...(hand ? { hand } : {}),
    ...(deckZone ? { deckZone } : {}),
    ...(roles ? { roles } : {}),
    ...(votes ? { votes } : {}),
    ...(kinds ? { kinds } : {}),
  };
}

function leafHolds(
  def: GameDefinition,
  state: GameState,
  primitive: string,
  player: string,
  params?: WinParams,
): boolean {
  if (primitive === "noLegalMoves") return noLegalMoves(def, state, player);
  if (primitive === "lineOfN") return lineOfN(def, state, player, params?.n ?? 0);
  if (primitive === "elimination") return elimination(def, state, player);
  if (primitive === "raceToGoal") return raceToGoal(def, state, player, params?.nodes);
  if (primitive === "isThreatened") return isThreatened(def, state, player);
  if (primitive === "threshold") return (state.points?.[player] ?? 0) >= (params?.n ?? Infinity);
  if (primitive === "teamElimination") return teamElimination(def, state, player);
  if (primitive === "teamParity") return teamParity(def, state, player);
  if (primitive === "teamThreshold") return (state.teamScore?.[player] ?? 0) >= (params?.n ?? Infinity);
  if (primitive === "rejectionLimit") return (state.rejectionStreak ?? 0) >= (params?.n ?? Infinity);
  if (primitive === "sequenceComplete") return (state.stackTop ?? 0) >= (def.sequence?.max ?? Infinity);
  if (primitive === "strikeLimit") return (state.strikes ?? 0) >= (params?.n ?? Infinity);
  if (primitive === "roundLimit") return (state.round ?? 0) >= (params?.n ?? def.rounds ?? Infinity);
  if (primitive === "pileLimit") return tallestPile(state) >= (params?.n ?? Infinity);
  if (primitive === "allPassed") return (state.passStreak ?? 0) >= def.players.length;
  if (primitive === "majority") return hasMajority(def, state, player);
  return false;
}

function primitiveHolds(def: GameDefinition, state: GameState, wc: WinConditionDef, player: string): boolean {
  if (wc.primitive === "all") {
    return (wc.of ?? []).every((s) => {
      const v = leafHolds(def, state, s.primitive, player, s.params);
      return s.not ? !v : v;
    });
  }
  return leafHolds(def, state, wc.primitive, player, wc.params);
}

function evaluateWin(def: GameDefinition, state: GameState, lastMoved: string): GameState {
  for (const wc of def.winConditions) {
    const subject =
      wc.subject === "active" ? activePlayer(def, state) : wc.subject === "lastMoved" ? lastMoved : wc.subject;
    if (!primitiveHolds(def, state, wc, subject)) continue;
    if (wc.outcome === "subjectWins") return { ...state, status: "ended", winner: subject };
    if (wc.outcome === "draw") return { ...state, status: "ended", winner: null };
    if (wc.outcome === "mostPointsWins") {
      // Final scoring happens once, at the moment of resolution: award objectives,
      // then compare. Objectives never affect play, only the closing total.
      const scored = scoreObjectives(def, state);
      return { ...scored, status: "ended", winner: highestScorer(def, scored) };
    }
    // activeLoses
    const winner = def.turn.order.find((p) => p !== subject) ?? null;
    return { ...state, status: "ended", winner };
  }
  return state;
}

/**
 * Award the lot when the bidding wraps: the high bidder pays what they said and takes
 * the card, and the next lot comes up. Nobody pays for losing — that, not the amount,
 * is what separates an auction from a cost.
 */
function resolveAuction(def: GameDefinition, state: GameState): Partial<GameState> {
  const winner = state.highBidder;
  const lot = state.market?.[0];
  if (!winner || lot === undefined) return { highBid: 0, highBidder: null };
  const currency = def.auction!.resource;
  const price = state.highBid ?? 0;
  const resources = cloneCounts(state.resources);
  const supply = { ...state.supply };
  resources[winner][currency] = (resources[winner][currency] ?? 0) - price;
  supply[currency] = (supply[currency] ?? 0) + price;
  const points = { ...state.points };
  points[winner] = (points[winner] ?? 0) + (def.cards?.[lot]?.points ?? 0);
  const market = (state.market ?? []).filter((c) => c !== lot);
  let deckPos = state.deckPos ?? 0;
  const deck = state.deck ?? def.market?.deck ?? [];
  if (deckPos < deck.length) {
    market.push(deck[deckPos]);
    deckPos++;
  }
  return { resources, supply, points, market, deckPos, highBid: 0, highBidder: null };
}

export function applyCommand(def: GameDefinition, state: GameState, cmd: Command): GameState {
  if (state.status !== "playing") throw new EngineError("GAME_ENDED");
  const mover = activePlayer(def, state);
  const advance = (patch: Partial<GameState>): GameState => {
    // Action points: the turn stays with the same player until their budget runs out.
    const apLeft = def.actionPoints !== undefined ? (state.apLeft ?? def.actionPoints) - 1 : 0;
    const keepsTurn = def.actionPoints !== undefined && apLeft > 0;
    const turnIndex = keepsTurn ? state.turnIndex : (state.turnIndex + 1) % orderOf(def, state).length;
    // A round completes when play wraps back to the first seat. Counting it here
    // (rather than per move) keeps it correct for any move rule, including ones
    // that pass the turn early or not at all.
    const wrapped = !keepsTurn && turnIndex === 0;
    // With phases, one wrap ends a phase; the round ends only when the phases wrap too.
    const phaseIndex =
      wrapped && def.phases ? ((state.phaseIndex ?? 0) + 1) % def.phases.length : state.phaseIndex;
    const roundEnded = wrapped && (!def.phases || phaseIndex === 0);
    const round = roundEnded && def.rounds !== undefined ? (state.round ?? 0) + 1 : state.round;
    let next: GameState = {
      ...state,
      ...patch,
      status: "playing",
      winner: null,
      turnIndex,
      ...(round !== undefined ? { round } : {}),
      ...(phaseIndex !== undefined ? { phaseIndex } : {}),
      ...(def.actionPoints !== undefined ? { apLeft: keepsTurn ? apLeft : def.actionPoints } : {}),
      // Acting breaks the streak; only `pass` sets it, and it sets it in `patch`.
      ...(state.passStreak !== undefined && patch.passStreak === undefined ? { passStreak: 0 } : {}),
    };
    // Production pays out before the round's win check, so the round it completes can end the game.
    if (roundEnded && def.production) next = { ...next, resources: produce(def, next) };
    // The auction closes when everyone has had their one say (once-around).
    if (roundEnded && def.auction) next = { ...next, ...resolveAuction(def, next) };
    // Workers come home: the spaces they held are free again next round.
    if (roundEnded && def.recall) next = { ...next, pieces: recallPieces(def, next) };
    // Drafting: hands move on, so the cards you passed over are someone else's choice.
    if (roundEnded && def.passHands) next = { ...next, hand: rotateHands(def, next) };
    // Variable order: the initiative just declared decides who acts first from here — at the
    // end of the card phase, which is what makes committing to a slow card a real cost.
    if (wrapped && def.turn.orderBy === "initiative") {
      next = { ...next, order: byInitiative(def, next), ...(roundEnded ? { initiative: {} } : {}) };
    }
    // A fresh pool is rolled each round: last round's unspent dice do not carry over.
    if (roundEnded && def.actionDice) {
      const [pool, rngAfter] = rollDicePool(def, next.rng ?? 0);
      next = { ...next, dicePool: pool, rng: rngAfter };
    }
    return evaluateWin(def, next, mover);
  };

  if (cmd.type === "move") {
    const piece = (def.pieces ?? []).find((p) => p.id === cmd.piece);
    if (!piece) throw new EngineError("UNKNOWN_PIECE");
    if (piece.owner !== mover) throw new EngineError("NOT_YOUR_PIECE");
    if (state.pieces[cmd.piece] == null) throw new EngineError("PIECE_IN_RESERVE");
    const chosen = legalMovesFor(def, state, mover).find((m) => m.piece === cmd.piece && m.to === cmd.to);
    if (!chosen) throw new EngineError("ILLEGAL_MOVE");
    const fromNode = state.pieces[cmd.piece]!;
    const pieces = { ...state.pieces };
    if (chosen.resolve === "byRank" && chosen.captures) {
      // Contact: compare effective kinds' ranks. The attacker advances only by
      // winning, dies in place by losing, and a tie removes both pieces.
      const rankOf = (id: string) =>
        def.ranks?.[state.kinds?.[id] ?? (def.pieces ?? []).find((p) => p.id === id)?.kind ?? ""] ?? 0;
      const attacker = rankOf(cmd.piece);
      const defender = rankOf(chosen.captures);
      if (attacker > defender) {
        pieces[cmd.piece] = cmd.to;
        pieces[chosen.captures] = null;
      } else if (attacker < defender) {
        pieces[cmd.piece] = null;
      } else {
        pieces[cmd.piece] = null;
        pieces[chosen.captures] = null;
      }
    } else {
      pieces[cmd.piece] = cmd.to;
      if (chosen.captures) pieces[chosen.captures] = null;
    }
    const paid = payCost(state, mover, chosen.cost);
    const fired =
      chosen.effects && moveWhenHolds(def, state, mover, chosen)
        ? applyEffects(def, { ...state, ...paid, pieces }, mover, chosen.effects, {
            piece: cmd.piece,
            lastMoved: state.lastMove?.piece,
          })
        : {};
    const patch: Partial<GameState> = {
      pieces,
      ...spendDie(state, chosen.die),
      ...paid,
      ...fired,
      // The moved ledger exists only when a rule cares; first-move-only rules close here.
      // Effects may have marked pieces too (castling's rook), so build on the fired patch.
      ...(state.moved !== undefined ? { moved: { ...state.moved, ...fired.moved, [cmd.piece]: true } } : {}),
      // Overwriting lastMove is what closes the en-passant window after one turn.
      ...(state.lastMove !== undefined ? { lastMove: { piece: cmd.piece, from: fromNode, to: cmd.to } } : {}),
    };
    if (state.chained !== undefined) {
      // Chain capture: a capture the same piece can continue keeps the turn, pinned to
      // that piece — the pin is what pseudoMovesFor reads. Like pig's roll, keeping the
      // turn means not advancing; unlike pig's, the keep is conditional on the board.
      const continues =
        chosen.chain === true &&
        chosen.captures !== undefined &&
        pseudoMovesFor(def, { ...state, ...patch, chained: cmd.piece }, mover).length > 0;
      if (continues) {
        return evaluateWin(def, { ...state, ...patch, chained: cmd.piece, status: "playing", winner: null }, mover);
      }
      patch.chained = null;
    }
    return advance(patch);
  }

  if (cmd.type === "place") {
    const chosen = legalMovesFor(def, state, mover).find((m) => m.rule === "place" && m.to === cmd.to);
    if (!chosen) throw new EngineError("ILLEGAL_MOVE");
    const reserve = lowestReserve(def, state, mover, chosen.kind);
    if (!reserve) throw new EngineError("NO_RESERVE");
    const paid = payCost(state, mover, chosen.cost);
    // Worker placement: the space pays whoever occupies it.
    const gained = def.nodeEffects?.[cmd.to]
      ? applyEffects(def, { ...state, ...paid }, mover, def.nodeEffects[cmd.to])
      : {};
    return advance({
      pieces: { ...state.pieces, [reserve]: cmd.to },
      ...spendDie(state, chosen.die),
      ...paid,
      ...gained,
    });
  }

  if (cmd.type === "gain") {
    const legal = legalMovesFor(def, state, mover).some((m) => m.rule === "gain" && m.resource === cmd.resource);
    if (!legal) throw new EngineError("ILLEGAL_MOVE");
    const supply = { ...state.supply };
    supply[cmd.resource] = (supply[cmd.resource] ?? 0) - 1;
    const resources = cloneCounts(state.resources);
    resources[mover][cmd.resource] = (resources[mover][cmd.resource] ?? 0) + 1;
    return advance({ supply, resources });
  }

  if (cmd.type === "buy") {
    const chosen = legalMovesFor(def, state, mover).find((m) => m.rule === "buy" && m.card === cmd.card);
    if (!chosen) throw new EngineError("ILLEGAL_MOVE");
    const card = def.cards![cmd.card];
    const supply = { ...state.supply };
    const resources = cloneCounts(state.resources);
    for (const [gem, need] of Object.entries(card.cost ?? {})) {
      const pay = Math.max(0, need - (state.bonuses?.[mover][gem] ?? 0));
      resources[mover][gem] = (resources[mover][gem] ?? 0) - pay;
      supply[gem] = (supply[gem] ?? 0) + pay;
    }
    const points = { ...state.points };
    points[mover] = (points[mover] ?? 0) + card.points;
    const bonuses = cloneCounts(state.bonuses);
    if (card.bonus) bonuses[mover][card.bonus] = (bonuses[mover][card.bonus] ?? 0) + 1;
    const market = (state.market ?? []).filter((c) => c !== cmd.card);
    let deckPos = state.deckPos ?? 0;
    const deck = state.deck ?? def.market?.deck ?? [];
    if (deckPos < deck.length) {
      market.push(deck[deckPos]);
      deckPos++;
    }
    // Deck building: the card goes into the buyer's own discard, so their next reshuffle
    // deals it back to them. Nothing else about buying changes.
    const zone = chosen.into === "discard" ? "discard" : chosen.into === "hand" ? "hand" : undefined;
    const bought = zone ? cloneZones(state[zone]) : undefined;
    bought?.[mover].push(cmd.card);
    return advance({
      supply,
      resources,
      points,
      bonuses,
      market,
      deckPos,
      ...(bought && zone ? { [zone]: bought } : {}),
    });
  }

  if (cmd.type === "bid") {
    const chosen = legalMovesFor(def, state, mover).find((m) => m.rule === "bid" && m.amount === cmd.amount);
    if (!chosen) throw new EngineError("ILLEGAL_MOVE");
    // Nothing is charged here: a bid is a promise, and only the winner keeps it.
    return advance({ highBid: cmd.amount, highBidder: mover });
  }

  if (cmd.type === "pass") {
    if (!legalMovesFor(def, state, mover).some((m) => m.rule === "pass")) throw new EngineError("ILLEGAL_MOVE");
    // Passing is the one move that counts itself: when everyone declines in turn, play is over.
    return advance({ passStreak: (state.passStreak ?? 0) + 1 });
  }

  if (cmd.type === "trade") {
    const chosen = legalMovesFor(def, state, mover).find((m) => m.rule === "trade" && m.with === cmd.with);
    if (!chosen) throw new EngineError("ILLEGAL_MOVE");
    const resources = cloneCounts(state.resources);
    for (const [r, n] of Object.entries(chosen.give ?? {})) {
      resources[mover][r] = (resources[mover][r] ?? 0) - n;
      resources[cmd.with][r] = (resources[cmd.with][r] ?? 0) + n;
    }
    for (const [r, n] of Object.entries(chosen.get ?? {})) {
      resources[cmd.with][r] = (resources[cmd.with][r] ?? 0) - n;
      resources[mover][r] = (resources[mover][r] ?? 0) + n;
    }
    return advance({ resources });
  }

  if (cmd.type === "roll") {
    if (!legalMovesFor(def, state, mover).some((m) => m.rule === "roll")) throw new EngineError("ILLEGAL_MOVE");
    const rng = nextRng(state.rng ?? def.rngSeed ?? 0);
    const die = (rng % 6) + 1;
    const rule = def.moves.find((m) => m.rule === "roll");
    if (rule?.pressLuck === false) {
      // No bust and no banking: the value is a distance, and the turn stays with the
      // roller because a `trackMove` still has to spend it.
      return evaluateWin(def, { ...state, status: "playing", winner: null, rng, pending: die }, mover);
    }
    if (die === 1) return advance({ rng, pending: 0 }); // bust: lose the turn's pending, pass
    // otherwise the same player keeps the turn (press-your-luck): do not advance.
    return evaluateWin(
      def,
      { ...state, status: "playing", winner: null, rng, pending: (state.pending ?? 0) + die },
      mover,
    );
  }

  if (cmd.type === "trackMove") {
    const chosen = legalMovesFor(def, state, mover).find(
      (m) => m.rule === "trackMove" && m.piece === cmd.piece,
    );
    if (!chosen) throw new EngineError("ILLEGAL_MOVE");
    const to = chosen.to!;
    // Widening (matrix §6.13): nodeEffects already pays whoever occupies a space —
    // until now only a `place` could put them there. A ladder, a rent, a reward for
    // landing: the space carries it, and arriving is arriving.
    const gained = def.nodeEffects?.[to]
      ? applyEffects(def, state, mover, def.nodeEffects[to], { piece: cmd.piece })
      : {};
    const walked: Record<string, string | null> = { ...state.pieces, [cmd.piece]: to };
    for (const sent of chosen.returns ?? []) {
      // Home is where the definition put it. A piece that started in reserve returns
      // to reserve — losing your progress means losing all of it.
      walked[sent] = def.pieces?.find((q) => q.id === sent)?.node ?? null;
    }
    return advance({ pieces: walked, pending: 0, ...gained });
  }

  if (cmd.type === "hold") {
    if (!legalMovesFor(def, state, mover).some((m) => m.rule === "hold")) throw new EngineError("ILLEGAL_MOVE");
    const points = { ...state.points };
    points[mover] = (points[mover] ?? 0) + (state.pending ?? 0);
    return advance({ points, pending: 0 });
  }

  if (cmd.type === "draw") {
    if (!legalMovesFor(def, state, mover).some((m) => m.rule === "draw")) throw new EngineError("ILLEGAL_MOVE");
    const deckZone = cloneZones(state.deckZone);
    const discard = cloneZones(state.discard);
    const hand = cloneZones(state.hand);
    let rng = state.rng ?? def.rngSeed ?? 0;
    if (deckZone[mover].length === 0) {
      // reshuffle the discard into the deck (seeded), then draw
      const [shuffled, rngAfter] = seededShuffle(discard[mover], rng);
      deckZone[mover] = shuffled;
      discard[mover] = [];
      rng = rngAfter;
    }
    hand[mover].push(deckZone[mover].shift()!);
    return advance({ deckZone, discard, hand, rng });
  }

  if (cmd.type === "play") {
    const chosen = legalMovesFor(def, state, mover).find((m) => m.rule === "play" && m.card === cmd.card);
    if (!chosen) throw new EngineError("ILLEGAL_MOVE");
    const hand = cloneZones(state.hand);
    hand[mover].splice(hand[mover].indexOf(cmd.card), 1);
    const card = def.cards?.[cmd.card];
    const points = { ...state.points };
    points[mover] = (points[mover] ?? 0) + (card?.points ?? 0);
    // The cost is charged first, so a card's own effects build on what is left.
    const paid = payCost(state, mover, chosen.cost);
    const effects = card?.effects ? applyEffects(def, { ...state, ...paid, points }, mover, card.effects) : {};
    // The card lands in the discard after its effects resolve, so an effect that clears
    // the discard (deckInsert) does not take the card that caused it with it.
    const discard = cloneZones(effects.discard ?? state.discard);
    discard[mover].push(cmd.card);
    // Variable order: a card's value is the initiative its player declared for this round.
    const initiative =
      def.turn.orderBy === "initiative" && card?.value !== undefined
        ? { ...state.initiative, [mover]: card.value }
        : undefined;
    return advance({ hand, points, ...paid, ...effects, discard, ...(initiative ? { initiative } : {}) });
  }

  if (cmd.type === "vote") {
    const legal = legalMovesFor(def, state, cmd.voter).some(
      (m) => m.rule === "vote" && m.voter === cmd.voter && m.to === cmd.target,
    );
    if (!legal) throw new EngineError("ILLEGAL_MOVE");
    const votes = { ...state.votes, [cmd.voter]: cmd.target };
    const aliveCount = Object.values(state.alive ?? {}).filter(Boolean).length;
    if (Object.keys(votes).length < aliveCount) {
      return { ...state, votes }; // round not yet resolved
    }
    const tally: Record<string, number> = {};
    for (const target of Object.values(votes)) tally[target] = (tally[target] ?? 0) + 1;
    const maxVotes = Math.max(...Object.values(tally));
    const eliminated = Object.keys(tally)
      .filter((t) => tally[t] === maxVotes)
      .sort(cmp)[0]; // deterministic tie-break (B4)
    const alive = { ...state.alive, [eliminated]: false };
    return evaluateWin(def, { ...state, alive, votes: {} }, cmd.voter);
  }

  if (cmd.type === "playSequence") {
    const legal = legalMovesFor(def, state, mover).some(
      (m) => m.rule === "playSequence" && m.index === cmd.index,
    );
    if (!legal) throw new EngineError("ILLEGAL_MOVE");
    const hand = cloneZones(state.hand);
    const discard = cloneZones(state.discard);
    const [card] = hand[mover].splice(cmd.index, 1);
    let stackTop = state.stackTop ?? 0;
    let strikes = state.strikes ?? 0;
    if ((def.cards?.[card]?.value ?? 0) === stackTop + 1) {
      stackTop += 1; // correct rank — the card joins the shared stack
    } else {
      strikes += 1; // misplay — the card is burned
      discard[mover].push(card);
    }
    return advance({ hand, discard, stackTop, strikes });
  }

  if (cmd.type === "questVote") {
    const legal = legalMovesFor(def, state, cmd.voter).some(
      (m) => m.rule === "questVote" && m.voter === cmd.voter && m.to === cmd.choice,
    );
    if (!legal) throw new EngineError("ILLEGAL_MOVE");
    const votes = { ...state.votes, [cmd.voter]: cmd.choice };
    const requiredVoters = state.proposedTeam ? state.proposedTeam.length : Object.values(state.alive ?? {}).filter(Boolean).length;
    if (Object.keys(votes).length < requiredVoters) {
      return { ...state, votes }; // round not yet resolved
    }
    const outcome = Object.values(votes).includes("fail") ? "fail" : "succeed";
    const scoringTeam = def.questOutcomeTeams?.[outcome] ?? outcome;
    const teamScore = { ...state.teamScore };
    teamScore[scoringTeam] = (teamScore[scoringTeam] ?? 0) + 1;
    const round = (state.round ?? 0) + 1;
    const next: GameState = { ...state, teamScore, votes: {}, round };
    if (def.questTeamSize !== undefined) {
      // Leadership rotates every round regardless of quest outcome (Avalon's real flow).
      next.leaderIndex = ((state.leaderIndex ?? 0) + 1) % def.turn.order.length;
      next.rejectionStreak = 0;
      next.phase = "propose";
      // Deleted, not set to undefined: a key holding undefined survives in the state
      // object but vanishes in JSON, so the in-memory state would stop matching its
      // own serialization — the one thing a cross-implementation replay compares.
      delete next.proposedTeam;
    }
    return evaluateWin(def, next, cmd.voter);
  }

  if (cmd.type === "propose") {
    const legal = legalMovesFor(def, state, cmd.leader).some(
      (m) => m.rule === "propose" && m.voter === cmd.leader && m.team && sameTeam(m.team, cmd.team),
    );
    if (!legal) throw new EngineError("ILLEGAL_MOVE");
    return { ...state, proposedTeam: [...cmd.team], phase: "approve", votes: {} };
  }

  if (cmd.type === "approve") {
    const legal = legalMovesFor(def, state, cmd.voter).some(
      (m) => m.rule === "approve" && m.voter === cmd.voter && m.to === cmd.choice,
    );
    if (!legal) throw new EngineError("ILLEGAL_MOVE");
    const votes = { ...state.votes, [cmd.voter]: cmd.choice };
    const aliveCount = Object.values(state.alive ?? {}).filter(Boolean).length;
    if (Object.keys(votes).length < aliveCount) {
      return { ...state, votes }; // not everyone has voted yet
    }
    const approvals = Object.values(votes).filter((v) => v === "approve").length;
    if (approvals * 2 > aliveCount) {
      // Approved: move to the quest phase with the current proposal.
      return { ...state, votes: {}, phase: "quest" };
    }
    // Rejected: leadership passes, rejection streak grows, back to proposing.
    const next: GameState = {
      ...state,
      votes: {},
      phase: "propose",
      leaderIndex: ((state.leaderIndex ?? 0) + 1) % def.turn.order.length,
      rejectionStreak: (state.rejectionStreak ?? 0) + 1,
    };
    delete next.proposedTeam; // see above: undefined-valued keys break serialization parity
    return evaluateWin(def, next, cmd.voter);
  }

  throw new EngineError("UNKNOWN_COMMAND");
}

function sameTeam(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort(cmp).every((v, i) => v === [...b].sort(cmp)[i]);
}

/** Replay a command sequence from the initial state — the basis of Golden Replay. */
export function replay(def: GameDefinition, commands: Command[]): GameState[] {
  const snapshots: GameState[] = [];
  let state = createInitialState(def);
  for (const cmd of commands) {
    state = applyCommand(def, state, cmd);
    snapshots.push(state);
  }
  return snapshots;
}
