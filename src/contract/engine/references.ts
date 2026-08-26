// Referential integrity (boardgame-runtime-final §3.2). The JSON Schema says a field
// holds a string; only this pass says the string names something that exists — a card
// id in a deck, a move id in a phase, a node in withinNodes, a piece in a movePiece
// effect. Schema-valid definitions can still be nonsense, and the nonsense surfaces at
// run time as a silently missing rule rather than an error, so it is caught here.
//
// Every issue carries a JSON path so the Studio editor can put the lint on the line.

import { buildBoard } from "./board";
import type { GameDefinition } from "./types";

export interface ReferenceIssue {
  /** JSON path into the definition, e.g. `moves[2].withinNodes[0]`. */
  path: string;
  /** The name that does not resolve. */
  value: string;
  /** What it was expected to name. */
  expected: string;
}

// NOT checked: winConditions[].subject. It is "active"/"lastMoved", a player, a team,
// or a bare cooperative winner label ("team" in hanabi-mini) — and nothing distinguishes
// that last case from a typo, so checking it would only manufacture false positives.
// A check that cannot tell a fault from a legal value is worse than no check.

export function checkReferences(def: GameDefinition): ReferenceIssue[] {
  const issues: ReferenceIssue[] = [];
  const bad = (path: string, value: string, expected: string) => issues.push({ path, value, expected });
  const check = (path: string, value: string | undefined, known: Set<string>, expected: string) => {
    if (value !== undefined && !known.has(value)) bad(path, value, expected);
  };

  const players = new Set(def.players);
  const pieceIds = new Set((def.pieces ?? []).map((p) => p.id));
  // A kind exists if a piece starts as one, a transform creates one, or a die can
  // roll one: the promoted queen and the face a window pattern demands are both real
  // kinds even though no piece is printed with them.
  const kinds = new Set([
    ...(def.pieces ?? []).flatMap((p) => (p.kind ? [p.kind] : [])),
    ...def.moves.flatMap((m) => (m.effects ?? []).flatMap((e) => (e.op === "transformKind" ? [e.kind] : []))),
    ...(def.diceSetup?.faces ?? []),
  ]);
  const moveIds = new Set(def.moves.map((m) => m.id));
  const cardIds = new Set(Object.keys(def.cards ?? {}));
  const moduleIds = new Set(Object.keys(def.modules ?? {}));
  const resources = new Set(def.resourceTypes ?? []);
  const roles = new Set(Object.keys(def.roleTeams ?? {}));
  const teams = new Set(Object.values(def.roleTeams ?? {}));
  const dieFaces = new Set(def.actionDice?.faces ?? []);
  // A definition without a board has no nodes to check against; skip those checks.
  // A module's nodes count as real: they are not on the map yet, but they will be.
  const nodes = def.board
    ? new Set([...buildBoard(def).nodes, ...Object.values(def.modules ?? {}).flatMap((m) => m.nodes)])
    : null;
  const node = (path: string, value: string | undefined) => {
    if (nodes) check(path, value, nodes, "a board node");
  };

  def.turn.order.forEach((p, i) => check(`turn.order[${i}]`, p, players, "a declared player"));
  for (const p of def.players) {
    if (!def.turn.order.includes(p)) bad(`players`, p, "a player present in turn.order");
  }

  (def.pieces ?? []).forEach((p, i) => {
    check(`pieces[${i}].owner`, p.owner, players, "a declared player");
    node(`pieces[${i}].node`, p.node);
  });

  check("royal.kind", def.royal?.kind, kinds, "a kind some piece has");
  check("recall.kind", def.recall?.kind, kinds, "a kind some piece has");

  def.moves.forEach((m, i) => {
    const at = `moves[${i}]`;
    check(`${at}.kind`, m.kind, kinds, "a kind some piece has");
    m.players?.forEach((p, j) => check(`${at}.players[${j}]`, p, players, "a declared player"));
    m.withinNodes?.forEach((n, j) => node(`${at}.withinNodes[${j}]`, n));
    m.requiresEmpty?.forEach((n, j) => node(`${at}.requiresEmpty[${j}]`, n));
    if (m.requiresDie !== undefined && !dieFaces.has(m.requiresDie)) {
      bad(`${at}.requiresDie`, m.requiresDie, "a face of actionDice.faces");
    }
    for (const [r, group] of [
      [m.cost, "cost"],
      [m.give, "give"],
      [m.get, "get"],
    ] as const) {
      for (const name of Object.keys(r ?? {})) check(`${at}.${group}.${name}`, name, resources, "a declared resourceType");
    }
    m.params?.screenNotKinds?.forEach((k, j) => check(`${at}.params.screenNotKinds[${j}]`, k, kinds, "a kind some piece has"));
    m.params?.captureNotKinds?.forEach((k, j) => check(`${at}.params.captureNotKinds[${j}]`, k, kinds, "a kind some piece has"));
    // A leaper's legs are declared per vector, so a `through` entry that outlives its
    // vector is a silent no-op: the leg simply never applies.
    if (m.params?.through && m.params.through.length > m.params.vectors.length) {
      bad(`${at}.params.through`, String(m.params.through.length), `at most one leg list per vector (${m.params.vectors.length})`);
    }
    m.effects?.forEach((e, j) => {
      const eat = `${at}.effects[${j}]`;
      if (e.op === "gain") check(`${eat}.resource`, e.resource, resources, "a declared resourceType");
      if (e.op === "addModule") check(`${eat}.module`, e.module, moduleIds, "a declared module");
      if (e.op === "movePiece") {
        check(`${eat}.piece`, e.piece, pieceIds, "a declared piece");
        node(`${eat}.to`, e.to);
      }
      // transformKind may name a kind no starting piece has (a promoted-only kind),
      // but the rules that kind unlocks must exist or the transform does nothing.
      if (e.op === "transformKind" && !def.moves.some((other) => other.kind === e.kind)) {
        bad(`${eat}.kind`, e.kind, "a kind some move rule is written for");
      }
    });
  });

  def.phases?.forEach((ph, i) =>
    ph.moves.forEach((id, j) => check(`phases[${i}].moves[${j}]`, id, moveIds, "a declared move id")),
  );

  for (const [id, card] of Object.entries(def.cards ?? {})) {
    card.requires?.forEach((r, j) => check(`cards.${id}.requires[${j}]`, r, cardIds, "a declared card"));
    if (card.bonus !== undefined) check(`cards.${id}.bonus`, card.bonus, resources, "a declared resourceType");
    for (const name of Object.keys(card.cost ?? {})) check(`cards.${id}.cost.${name}`, name, resources, "a declared resourceType");
    card.effects?.forEach((e, j) => {
      if (e.op === "gain") check(`cards.${id}.effects[${j}].resource`, e.resource, resources, "a declared resourceType");
      if (e.op === "addModule") check(`cards.${id}.effects[${j}].module`, e.module, moduleIds, "a declared module");
    });
  }

  def.market?.deck.forEach((c, i) => check(`market.deck[${i}]`, c, cardIds, "a declared card"));
  for (const [player, deck] of Object.entries(def.playerDecks ?? {})) {
    check(`playerDecks.${player}`, player, players, "a declared player");
    deck.forEach((c, i) => check(`playerDecks.${player}[${i}]`, c, cardIds, "a declared card"));
  }

  for (const [player, role] of Object.entries(def.playerRoles ?? {})) {
    check(`playerRoles.${player}`, player, players, "a declared player");
    if (def.roleTeams) check(`playerRoles.${player}`, role, roles, "a role in roleTeams");
  }
  def.questFailTeams?.forEach((t, i) => check(`questFailTeams[${i}]`, t, teams, "a team in roleTeams"));
  if (def.questOutcomeTeams) {
    check("questOutcomeTeams.succeed", def.questOutcomeTeams.succeed, teams, "a team in roleTeams");
    check("questOutcomeTeams.fail", def.questOutcomeTeams.fail, teams, "a team in roleTeams");
  }

  def.production?.forEach((p, i) => {
    check(`production[${i}].resource`, p.resource, resources, "a declared resourceType");
    check(`production[${i}].from`, p.from, resources, "a declared resourceType");
  });
  for (const name of Object.keys(def.supply ?? {})) check(`supply.${name}`, name, resources, "a declared resourceType");

  // hitReturn on anything but a walk does nothing at all — the flag is read only where
  // a pawn lands on a track. A silent no-op reads as "the rule is in there".
  def.moves.forEach((m, i) => {
    if (m.hitReturn && m.rule !== "trackMove") {
      bad(`moves[${i}].hitReturn`, m.rule, "a rule that lands on a space — only trackMove reads this flag");
    }
  });

  // raceToGoal with nothing to read the goal off. Without `params.nodes` the primitive
  // falls back to a squareGrid far rank, and on any other topology that returns false
  // forever: the race never ends and nothing says why. The importer produced exactly
  // this on its first deployed run — `params: {n: 9}` on a nodeGraph, where `n` means
  // nothing to this primitive. Same standing as trackMove needing a track.
  const goalless = (path: string, params?: { nodes?: string[] }) => {
    if (params?.nodes?.length) return;
    if (def.board?.type === "squareGrid") return;
    bad(path, "raceToGoal", "a readable goal — the board is no squareGrid, so there is no far rank, and params.nodes is absent");
  };
  def.winConditions.forEach((wc, i) => {
    if (wc.primitive === "raceToGoal") goalless(`winConditions[${i}].primitive`, wc.params);
    wc.of?.forEach((sub, j) => {
      if (sub.primitive === "raceToGoal") goalless(`winConditions[${i}].of[${j}].primitive`, sub.params);
    });
  });
  def.objectives?.forEach((o, i) => {
    if (o.primitive === "raceToGoal") goalless(`objectives[${i}].primitive`, o.params);
  });

  // A rule that walks a track, in a definition that declares none. Symptomless at run
  // time and exactly the shape the importer produced once trackMove entered the
  // vocabulary: the roll is offered, the distance lands in pending, and then there is
  // no walk to spend it on — legal moves go empty and the game deadlocks on turn one.
  // Same standing as requiresDie needing a face of actionDice.faces.
  if (!def.track) {
    def.moves.forEach((m, i) => {
      if (m.rule === "trackMove") {
        bad(`moves[${i}].rule`, "trackMove", "a walkable rule — the definition declares no track");
      }
    });
  }

  // A track made of nodes the board does not have is a walk off the edge: trackAdvance
  // would return the id anyway and the pawn would sit nowhere.
  def.track?.order.forEach((n, i) => node(`track.order[${i}]`, n));
  // A goal node that does not exist can never be reached, so the race silently has no
  // winner — the same symptomless failure a transform to a ruleless kind makes.
  def.winConditions.forEach((wc, i) =>
    wc.params?.nodes?.forEach((n, j) => node(`winConditions[${i}].params.nodes[${j}]`, n)),
  );

  for (const [where, effects] of Object.entries(def.nodeEffects ?? {})) {
    node(`nodeEffects.${where}`, where);
    effects.forEach((e, j) => {
      if (e.op === "gain") check(`nodeEffects.${where}[${j}].resource`, e.resource, resources, "a declared resourceType");
      if (e.op === "addModule") check(`nodeEffects.${where}[${j}].module`, e.module, moduleIds, "a declared module");
    });
  }

  // A rank for a kind nothing is (or can become) is dead data hiding a typo.
  for (const kind of Object.keys(def.ranks ?? {})) check(`ranks.${kind}`, kind, kinds, "a kind some piece has");
  def.diceSetup?.pieces.forEach((p, i) => check(`diceSetup.pieces[${i}]`, p, pieceIds, "a declared piece"));
  def.randomSetup?.pieces.forEach((p, i) => check(`randomSetup.pieces[${i}]`, p, pieceIds, "a declared piece"));
  def.randomSetup?.nodes.forEach((n, i) => node(`randomSetup.nodes[${i}]`, n));

  return issues;
}
