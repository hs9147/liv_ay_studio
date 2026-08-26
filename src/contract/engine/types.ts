// Game Definition + runtime state types (schemaVersion 1.x).
// The engine (engine.ts) is game-agnostic; every game is expressed purely as a
// GameDefinition — a vector across the element-matrix axes plus a rule graph
// over general primitives. Runtime state is minimal and deterministic (B4).

export type LocalizedText = Record<string, string>;

// Axis A — Space / Board
export interface NodeGraphBoard {
  type: "nodeGraph";
  nodes: string[];
  edges: [string, string][];
}
export interface SquareGridBoard {
  type: "squareGrid";
  width: number;
  height: number;
  adjacency?: "orthogonal" | "king";
}
/** Axial-coordinate hex map. Six neighbours, and `step` vectors are read in axial space. */
export interface HexBoard {
  type: "hex";
  width: number;
  height: number;
}
export type BoardDef = NodeGraphBoard | SquareGridBoard | HexBoard;

// Axis B — Components / Pieces. `node` omitted => the piece starts in reserve
// (off-board), available to a `place` action.
export interface PieceDef {
  id: string;
  owner: string;
  node?: string;
  kind?: string;
  /** Where this piece stands is visible only to its owner (a hidden runner's position). */
  hidden?: boolean;
}

// Axis E — Actions / Moves. One entry per active move rule.
export type MoveRule =
  | "slide-adjacent-empty"
  | "place"
  | "step"
  | "jump-capture"
  | "gain"
  | "buy"
  | "roll"
  | "trackMove"
  | "hold"
  | "draw"
  | "play"
  | "vote"
  | "questVote"
  | "propose"
  | "approve"
  | "playSequence"
  | "trade"
  | "bid"
  | "pass";
/** Condition gating a move rule's effects. Every present field must hold (AND). */
export interface MoveWhen {
  /** The destination is the mover's far rank (the same geometry raceToGoal reads). squareGrid only. */
  farRank?: boolean;
}

/**
 * Axis A/E — the track a `trackMove` walks. A nodeGraph's edges are UNDIRECTED and
 * its nodes carry no coordinates, so "advance n spaces" has nothing to read a
 * direction from; the order is declared here instead. This is data belonging to the
 * trackMove cell rather than a board topology of its own — the same standing
 * `dicePool` has next to `actionDice`.
 */
export interface TrackDef {
  /** Board nodes in walking order; index 0 is the start. */
  order: string[];
  /** The last space leads back to the first (Monopoly). Default false. */
  loop?: boolean;
}

/** Config for the `step` rule: move along owner-relative direction vectors. */
export interface StepParams {
  /** [dx, dy] offsets from the piece's cell; dy is multiplied by facing when `forward`. */
  vectors: [number, number][];
  forward?: boolean;
  /** empty: quiet move. enemy: capture only. move-or-capture: slide to empty or take the first enemy (rook/bishop). */
  target: "empty" | "enemy" | "move-or-capture";
  /** "replace": the enemy on the destination is removed (chess/breakthrough capture). */
  /**
   * "replace": the mover takes the square and the occupant is removed. "byRank"
   * (axis E — captureByRank): the two pieces are COMPARED — `def.ranks` of their
   * effective kinds — and the lower is removed; the attacker advances only by
   * winning, dies in place by losing, and a tie removes both. The one capture in
   * the engine decided by comparing the pieces rather than by who moved.
   */
  capture?: "replace" | "byRank";
  /** Max squares travelled along each vector (default 1). Sliding pieces stop at the first blocker. */
  range?: number;
  /**
   * Screen slide (the cannon): the piece must fly over exactly this many intervening
   * pieces before it may land. An ordinary slide is the zero-screen case that stops
   * at a blocker instead of counting it.
   */
  screens?: number;
  /**
   * Per-vector leg squares, parallel to `vectors`: offsets (piece-relative,
   * `forward`-mirrored like the vectors) that must all be empty for that vector to
   * fire (axis E — legBlock). The blockable leaper: janggi/xiangqi horse (one leg)
   * and elephant (two). Meaningful for range-1 leapers.
   */
  through?: [number, number][][];
  /** Kinds that cannot serve as this rule's screen (janggi: a cannon may not jump a cannon). Guard config on screenSlide, not a cell. */
  screenNotKinds?: string[];
  /** Kinds this rule may not capture (janggi: a cannon may not take a cannon). Guard config, not a cell. */
  captureNotKinds?: string[];
}
export interface MoveDef {
  id: string;
  rule: MoveRule;
  /**
   * `trackMove` only. Landing on an opposing pawn sends it back to where it started —
   * the node its `pieces[]` entry names. A third outcome of the same contact beside
   * removing the occupant (`capture: "replace"`) and comparing ranks (`"byRank"`): the
   * pawn is neither taken nor compared, it loses its progress.
   */
  hitReturn?: boolean;
  /**
   * `roll` only. Default true — pig's press-your-luck: a 1 busts the turn's pending
   * and passes, anything else adds to pending and keeps the turn. False rolls a plain
   * value into `pending` with no bust: in a race the die says how FAR you go, not
   * whether you survived, and a `trackMove` then spends that value. Widening of an
   * existing rule, not a new cell.
   */
  pressLuck?: boolean;
  /**
   * Require (and consume) a die of this face from the rolled action pool.
   * Dice-allocation games roll a pool each round and spend dice to take actions —
   * what you rolled decides what you may do (War of the Ring, Marco Polo).
   */
  requiresDie?: string;
  /**
   * Resources the mover pays to take this action. The rule is unavailable while they
   * cannot pay, and the cost returns to `supply` when they do — the same exchange `buy`
   * makes for a market card, generalised to any action (building an industry, playing a
   * card that costs money). Supported on `place`, piece moves and `play`.
   */
  cost?: Record<string, number>;
  /**
   * Where a bought card goes. `"discard"` sends it to the buyer's own discard pile,
   * so it shuffles into their deck and comes back to hand — deck building is `buy`
   * with a destination, not a separate verb. `"hand"` puts it straight in hand, to be
   * played later (Terraforming Mars' research step).
   */
  into?: "discard" | "hand";
  /** Let this placement share a node with pieces already there (disease cubes pile up; workers do not). */
  stack?: boolean;
  /** Trade rule: what the mover hands over, and what the partner hands back. */
  give?: Record<string, number>;
  get?: Record<string, number>;
  /**
   * Effects fired when this move executes, applied to the mover with the moved piece
   * in context (axis E — moveEffects). `when` gates them: absent = every execution.
   * Promotion = a step whose effects transform the piece's kind `when.farRank`.
   */
  effects?: EffectDef[];
  when?: MoveWhen;
  /**
   * The rule offers only destinations the last-moved piece passed over — the squares
   * strictly between its from and to (axis E — lastMoveGuard). The window closes by
   * itself: the next move overwrites lastMove. En passant, interception.
   */
  lastMoveThrough?: boolean;
  /**
   * The rule is open only to pieces that have never moved (axis E — unmovedOnly).
   * The engine keeps a moved ledger the way it keeps dicePool for actionDice:
   * state that ships with the capability. Pawn double step, castling. When the
   * rule carries movePiece effects, the named partner pieces must be unmoved too
   * (castling requires the rook's history as well as the king's).
   */
  unmovedOnly?: boolean;
  /**
   * The transit must be safe (axis E — throughSafety): every square strictly between
   * from and to must be empty and out of the enemy's capturing reach, and the mover
   * may not start from an attacked square. The landing square is the royal filter's
   * job, not this guard's. "Reach" is what enemy capturing step rules could take right
   * now — a target-"empty" rule projects no threat, and throughSafety rules are
   * excluded from the projection (castling cannot capture). Castling's through-check rule.
   */
  throughSafety?: boolean;
  /**
   * After this rule captures, if the same piece can capture again the turn stays with
   * it, pinned to that piece until its captures run out (axis E — chainCapture).
   * Checkers' multi-jump: a conditional turn keep — pig's roll is the unconditional
   * precedent. The chained ledger ships with the capability.
   */
  chainCapture?: boolean;
  /**
   * The rule is on offer only while every named node is empty. Queenside castling's
   * b1: the rook's path square the king's line does not cover — the guard config the
   * axis-L dissolution anticipated (§6.7). Not a cell; a setting.
   */
  requiresEmpty?: string[];
  /**
   * Confine this rule's destinations to a fixed set of nodes (axis E — zoneRestricted).
   * The board does not shrink — other rules roam it freely; this rule alone is walled
   * in. Janggi/xiangqi palace: the general never leaves its nine points.
   */
  withinNodes?: string[];
  /** Restrict this rule to pieces of one kind (typed movement: fox vs hound, pawn vs rook). Absent = all of the mover's pieces. */
  kind?: string;
  /**
   * Restrict this rule to specific players (variable player powers: asymmetric
   * factions, roles). Absent = available to whoever is acting. The same filtering
   * idea as `kind`, applied one level up — to the actor rather than the piece.
   */
  players?: string[];
  params?: StepParams;
}

// Axis B/I — Tier 2 economy: purchasable cards and a shared market over a deck.
/**
 * What a card does when it is played (axis E — card-driven). Effects are data, so the
 * engine dispatches on `op` and never knows a card by name (B2).
 */
export type EffectDef =
  | { op: "gain"; resource: string; amount: number }
  | { op: "score"; amount: number }
  /** Shuffle the player's discard pile and put it back on top of their deck (Pandemic's epidemic). */
  | { op: "deckInsert" }
  /** Add a declared module's nodes and edges to the board (modular maps built during play). */
  | { op: "addModule"; module: string }
  /** Change the moved piece's kind (promotion). Meaningful only where a piece is in context (moves[].effects). */
  | { op: "transformKind"; kind: string }
  /** Remove a piece other than the one on the destination — en passant takes the piece that just rushed past. */
  | { op: "removePiece"; target: "lastMoved" }
  /** Displace a named piece as part of the move — castling's rook travels by the king's rule, not its own. */
  | { op: "movePiece"; piece: string; to: string };

export interface CardDef {
  /** Purchase cost (market cards). Omit for deck cards played from hand. */
  cost?: Record<string, number>;
  points: number;
  /** Permanent resource discount granted on purchase (engine-building). */
  bonus?: string;
  /** Rank within a sequence stack (playSequence). A card is correct when value === stackTop + 1. */
  value?: number;
  /** Cards the buyer must already own before this one may be bought (a technology's prerequisites). */
  requires?: string[];
  /** Applied to the player who plays this card from hand. */
  effects?: EffectDef[];
}
export interface MarketDef {
  /** Face-up cards; the first `size` of `deck` start face-up, the rest form the draw pile. */
  size: number;
  deck: string[];
  /** Shuffle the deck at setup with the seeded PRNG (requires rngSeed). Real decks are shuffled. */
  shuffle?: boolean;
}

// Axis J — Scoring / Victory, as combinations of general primitives (B2).
export type WinPrimitive =
  | "noLegalMoves"
  | "lineOfN"
  | "elimination"
  | "raceToGoal"
  | "isThreatened"
  | "threshold"
  | "teamElimination"
  | "teamParity"
  | "teamThreshold"
  | "rejectionLimit"
  | "sequenceComplete"
  | "strikeLimit"
  | "roundLimit"
  | "pileLimit"
  | "allPassed"
  | "setCollection"
  | "majority"
  | "all";
/** A leaf primitive within an `all` combinator, optionally negated. */
export interface SubCondition {
  primitive: WinPrimitive;
  not?: boolean;
  params?: WinParams;
}
/**
 * `n` — the count primitives read. `nodes` — `raceToGoal` only: the goal as a node set.
 * Without it that primitive reads a squareGrid far rank, which a coordinate-less
 * nodeGraph cannot express; with it the same meaning (reaching the goal) is read off a
 * different topology (matrix §6.13).
 */
export interface WinParams {
  n?: number;
  nodes?: string[];
}

export interface WinConditionDef {
  primitive: WinPrimitive;
  /** Whom the primitive is evaluated for: "active" (player to move), "lastMoved", or a literal player id. */
  subject: string;
  /**
   * How the game resolves once the primitive holds. A trigger (which primitive)
   * and a resolution (this) are orthogonal: any end trigger can pair with any
   * resolution. "mostPointsWins" compares final points — the dominant ending of
   * modern euro games, where the game stops and totals are only then compared.
   */
  outcome: "activeLoses" | "subjectWins" | "draw" | "mostPointsWins";
  params?: WinParams;
  /** Sub-conditions for the `all` combinator (AND). checkmate = all(isThreatened, noLegalMoves). */
  of?: SubCondition[];
}

/**
 * Axis J — end-game scoring. When the game ends on a `mostPointsWins` resolution,
 * each objective is evaluated per player and awards its points to whoever satisfies
 * it, before totals are compared. Conditions reuse the ordinary primitive library:
 * scoring at the end is the same question as winning, asked for points instead.
 */
export interface ObjectiveDef {
  id: string;
  /**
   * A win primitive — pays `points` once when it holds — or `adjacencyScoring`, which pays
   * `points` per adjacent pair of the player's own pieces. The counting kind is an objective
   * primitive only: it has no truth value, so it cannot appear in `winConditions`.
   */
  primitive: WinPrimitive | "adjacencyScoring";
  params?: WinParams;
  points: number;
  /**
   * Scored for this player alone (axis J). A shared goal every player is measured
   * against is the ordinary case; naming a player makes the objective personal, which
   * is what turns a cooperative game semi-cooperative — the table can succeed while
   * one player still fails. Not an interaction mode: the same `interaction:cooperative`
   * game plus one private condition (matrix §6.10).
   */
  player?: string;
}

// Axis D — Turn / Flow
export interface TurnDef {
  order: string[];
  /** simultaneous: every living player who hasn't yet acted this round may act (voting), resolved once all have. */
  mode: "sequential" | "simultaneous";
  /**
   * "initiative": the order for the next round is decided in play — players are sorted by
   * the `value` of the card each played this round (lowest first), ties keeping `order`.
   */
  orderBy?: "initiative";
}

export interface GameDefinition {
  schemaVersion: string;
  id: string;
  metadata: { name: LocalizedText } & Record<string, unknown>;
  /** Board games only. Omit for economy games. */
  board?: BoardDef;
  players: string[];
  turn: TurnDef;
  /** Board pieces; [] (or omitted) for economy games. */
  pieces?: PieceDef[];
  moves: MoveDef[];
  winConditions: WinConditionDef[];
  /** Declares a royal piece kind whose safety constrains movement (chess/janggi check). Omit for games without check. */
  royal?: { kind: string };
  /**
   * When any capturing move is legal, only capturing moves are legal (axis E —
   * mandatoryCapture). Checkers' forced capture: a legality policy of the royal
   * filter's shape, which is what makes the sacrifice a weapon — the opponent
   * has no legal way to decline the bait.
   */
  mandatoryCapture?: boolean;
  // Axis I — economy (Tier 2). Present together for card-market games.
  resourceTypes?: string[];
  supply?: Record<string, number>;
  cards?: Record<string, CardDef>;
  market?: MarketDef;
  // Axis H — randomness. Seed for the deterministic PRNG (dice/shuffle). Same seed + commands => same states (B4).
  rngSeed?: number;
  // Axis B/G — deck games (Tier 2). Per-player starting decks of card-type ids (duplicates allowed).
  playerDecks?: Record<string, string[]>;
  // Axis G/K — hidden roles + team victory (Tier 3). Each player is secretly assigned a role;
  // roleTeams maps role -> team. Presence of playerRoles implies view() redacts others' roles.
  playerRoles?: Record<string, string>;
  roleTeams?: Record<string, string>;
  /** Teams permitted to vote "fail" on a questVote round. Omit to let every team vote either option. */
  questFailTeams?: string[];
  /** Which team a questVote round's outcome credits. Omit to key teamScore by the outcome itself ("succeed"/"fail"). */
  questOutcomeTeams?: { succeed: string; fail: string };
  /** Enables the propose/approve phase ahead of questVote: the leader picks this many players; only they then vote the quest. Omit to let every living player quest directly (no proposal phase, as in avalon-mini). */
  questTeamSize?: number;
  /** Consecutive rejected proposals allowed before rejectionLimit triggers. */
  maxRejections?: number;
  // Axis C/G/J — cooperative sequence-building (Tier 3).
  /** Cards dealt to each player's hand at setup, from their own deck. */
  initialHandSize?: number;
  /**
   * Axis G — hidden kind. "own" masks every piece's kind from players who do not own
   * it: the board is fully visible, the identities on it are not. Stratego-likes are
   * often called fog of war, but nothing about the SPACE is unseen — what is hidden
   * is which piece is which, and that is a different capability (matrix §6.8).
   * The engine still resolves rules on the true kind; only `view()` redacts.
   */
  kindVisibility?: "own";
  /**
   * Whose hand cards a viewer can see. "own" (default) hides everyone else's —
   * ordinary card games. "others" inverts it: you see every hand except your own
   * (Hanabi). Legal moves for such hands are indexed by position, never by card id,
   * so a player can never name a card they cannot see.
   */
  handVisibility?: "own" | "others";
  /** Shared ascending stack built by playSequence; complete at `max`. */
  sequence?: { max: number };
  /** Fixed-length play: rounds complete when the turn order wraps, and `roundLimit` fires at this count. */
  rounds?: number;
  /** End-game scoring awarded before final comparison (see ObjectiveDef). */
  objectives?: ObjectiveDef[];
  /** Axis A/E — the ordered track `trackMove` walks (see TrackDef). */
  track?: TrackDef;
  /** Axis H — action dice: roll `count` dice from `faces` each round; moves consume matching faces via requiresDie. */
  actionDice?: { count: number; faces: string[] };
  /** Axis I — production: at each round boundary every player gains `resource` equal to their `from` stock. */
  production?: { resource: string; from: string }[];
  /**
   * Axis E — worker placement. What a board node gives the player who places on it.
   * The space, not the rule, carries the reward; placing already blocks the node for
   * everyone else, and `recall` frees it again.
   */
  nodeEffects?: Record<string, EffectDef[]>;
  /** Axis E — worker placement: pieces (of `kind`, or all) return to reserve at each round boundary. */
  recall?: { kind?: string };
  /**
   * Axis D — turn phases. A round runs through these in order; within a phase every
   * player takes one turn, and only the listed `moves` (by MoveDef id) are available.
   * The round completes when the last phase wraps, so production, recall and the die
   * re-roll still happen once per round rather than once per phase.
   */
  phases?: { id: string; moves: string[] }[];
  /**
   * Axis E — drafting. At each round boundary hands move `direction` seats along the
   * turn order, so what a player did not take is what the next player chooses from.
   * Drafting is not a verb: it is playing from hand plus this rotation.
   */
  passHands?: { direction: number };
  /** Axis D — action points: how many actions a player takes before the turn passes. */
  actionPoints?: number;
  /**
   * Axis H — random setup: the listed `nodes` are shuffled with the seeded PRNG and dealt
   * to the listed `pieces`, so where a game starts is drawn rather than written.
   */
  randomSetup?: { pieces: string[]; nodes: string[] };
  /**
   * Axis B — dice as pieces. At setup each named piece's kind is ROLLED from `faces`
   * with the seeded PRNG: a piece whose identity is dealt rather than written. The
   * rolled kind then flows through every kind-filtered rule unchanged, so a pattern
   * that demands a value is an ordinary kind filter and nothing in the engine knows
   * what a die is. Requires `rngSeed` (B4).
   */
  diceSetup?: { pieces: string[]; faces: string[] };
  /**
   * Axis E — captureByRank: each kind's combat rank. Contact compares the two
   * pieces' ranks and removes the lower (a tie removes both). A kind with no move
   * rule but a high rank is a bomb: it never moves and everything that touches it
   * dies. Cyclic exceptions (Stratego's spy>marshal, miner>bomb) are NOT expressible
   * by a scalar rank and are recorded as an honest reduction, not smuggled in.
   */
  ranks?: Record<string, number>;
  /**
   * Axis E — auction. The market's front card is the lot, and `bid` commits an amount
   * of `resource` to win it; the standing high bid is beaten or declined, and the lot
   * is charged and awarded when the turn order wraps (once-around). The player pays
   * only on winning, which is what makes an auction different from a cost.
   */
  auction?: { resource: string };
  /** Axis C — modular boards: named node/edge groups a module effect can add during play. */
  modules?: Record<string, { nodes: string[]; edges: [string, string][] }>;
  /**
   * Axis C — campaign. Starting state carried in from a previous session, merged over the
   * setup this definition would otherwise produce. A campaign is a sequence of definitions
   * that seed from what the last one left behind.
   */
  initialState?: Partial<GameState>;
}

export interface GameState {
  status: "playing" | "ended";
  winner: string | null;
  /** Index into turn.order of the player to move. */
  turnIndex: number;
  /** pieceId -> current board node, or null when the piece is in reserve. */
  pieces: Record<string, string | null>;
  // Tier 2 economy state (present only for economy games).
  resources?: Record<string, Record<string, number>>;
  bonuses?: Record<string, Record<string, number>>;
  points?: Record<string, number>;
  supply?: Record<string, number>;
  /** Face-up market cards. */
  market?: string[];
  /** Working draw-pile order; present only when the deck was shuffled at setup (else the definition's order is used). */
  deck?: string[];
  /** Index of the next card to draw from the deck. */
  deckPos?: number;
  // Axis H / press-luck state.
  /** Deterministic PRNG state; advanced on each random draw (dice roll). */
  rng?: number;
  /** Unbanked points accumulated this turn (press-your-luck). */
  pending?: number;
  /** Rolled action dice available to spend; refilled each round. */
  dicePool?: string[];
  // Axis B/G — deck-game zones (per player).
  deckZone?: Record<string, string[]>;
  hand?: Record<string, string[]>;
  discard?: Record<string, string[]>;
  // Axis G/D/K — hidden roles + simultaneous voting + team victory (Tier 3).
  roles?: Record<string, string>;
  alive?: Record<string, boolean>;
  /** In-progress round votes: voter -> target. Cleared once the round resolves. */
  votes?: Record<string, string>;
  /** Team-keyed accumulated score (quest successes/fails). Distinct from player-keyed `points`. */
  teamScore?: Record<string, number>;
  /** Completed quest-vote rounds. */
  round?: number;
  // Cooperative sequence state (only present when def.sequence is set).
  /** Highest value played onto the shared stack so far. */
  stackTop?: number;
  /** Misplays accumulated by the group. */
  strikes?: number;
  // Leader/proposal phase (only present when def.questTeamSize is set).
  leaderIndex?: number;
  proposedTeam?: string[];
  rejectionStreak?: number;
  phase?: "propose" | "approve" | "quest";
  /** Index into def.phases — which phase of the round is being played (axis D). */
  phaseIndex?: number;
  /** Actions left in the current player's turn (axis D — action points). */
  apLeft?: number;
  /** Consecutive passes; play continues until everyone declines in turn (axis D). */
  passStreak?: number;
  /** Seat order for the current round when it is decided in play (axis D — variable order). */
  order?: string[];
  /** Initiative values declared this round, by player (axis D — variable order). */
  initiative?: Record<string, number>;
  /** Kind overrides for transformed pieces (promotion): effective kind = kinds[id] ?? pieces[].kind. */
  kinds?: Record<string, string>;
  /** Pieces that have moved at least once (present only when a rule declares unmovedOnly). */
  moved?: Record<string, boolean>;
  /** The previous move command (present only when a rule declares lastMoveThrough). */
  lastMove?: { piece: string; from: string; to: string } | null;
  /** Standing high bid on the current lot (present only when a definition declares an auction). */
  highBid?: number;
  /** Who holds the standing high bid, or null when nobody has bid on this lot yet. */
  highBidder?: string | null;
  /** The piece mid-capture-chain, or null (present only when a rule declares chainCapture). */
  chained?: string | null;
  /** Board nodes/edges added by modules during play (axis C — modular). */
  addedNodes?: string[];
  addedEdges?: [string, string][];
}

export interface MoveCommand {
  type: "move";
  piece: string;
  to: string;
}
export interface PlaceCommand {
  type: "place";
  to: string;
}
export interface GainCommand {
  type: "gain";
  resource: string;
}
export interface BuyCommand {
  type: "buy";
  card: string;
}
export interface RollCommand {
  type: "roll";
}
export interface TrackMoveCommand {
  type: "trackMove";
  /** Which of the player's pawns walks. The choice a race game actually offers. */
  piece: string;
}
export interface HoldCommand {
  type: "hold";
}
export interface DrawCommand {
  type: "draw";
}
export interface PlayCommand {
  type: "play";
  card: string;
}
export interface VoteCommand {
  type: "vote";
  /** The acting player. Simultaneous rounds have no single implicit mover, so the voter is explicit. */
  voter: string;
  target: string;
}
export interface QuestVoteCommand {
  type: "questVote";
  voter: string;
  choice: "succeed" | "fail";
}
export interface ProposeCommand {
  type: "propose";
  leader: string;
  team: string[];
}
export interface ApproveCommand {
  type: "approve";
  voter: string;
  choice: "approve" | "reject";
}
/**
 * Commit `amount` to win the current lot (axis E — bid). Unlike every other command,
 * whose payload is a selection from a set the rule fixes, this one carries a number
 * the player chooses — bounded by the standing bid below and their purse above.
 */
export interface BidCommand {
  type: "bid";
  amount: number;
}
/** Decline to act (axis E — pass). */
export interface PassCommand {
  type: "pass";
}
export interface PlaySequenceCommand {
  type: "playSequence";
  /** Hand position, not a card id — the actor may not be able to see the card. */
  index: number;
}
/** Take a declared exchange with another player (axis E — trade). */
export interface TradeCommand {
  type: "trade";
  with: string;
}
export type Command =
  | MoveCommand
  | PlaceCommand
  | GainCommand
  | BuyCommand
  | RollCommand
  | TrackMoveCommand
  | HoldCommand
  | DrawCommand
  | PlayCommand
  | VoteCommand
  | QuestVoteCommand
  | ProposeCommand
  | ApproveCommand
  | PlaySequenceCommand
  | TradeCommand
  | BidCommand
  | PassCommand;

export interface LegalMove {
  rule: MoveRule;
  /** Present for moves that reposition a specific on-board piece. */
  piece?: string;
  to?: string;
  /** Present for vote moves: the acting player (there is no single "active player" in simultaneous rounds). */
  voter?: string;
  /** Present for propose moves: the candidate quest team. */
  team?: string[];
  /** Present for hand moves addressed by position rather than card id (hands the actor cannot see). */
  index?: number;
  /** Piece id removed as a result (capture); absent for non-capturing moves. */
  captures?: string;
  /** Piece ids sent back to their starting node (hitReturn) — removed from nothing. */
  returns?: string[];
  /** This move's rule declares chainCapture: a continuable capture keeps the turn. */
  chain?: boolean;
  /** Present for placements restricted to one piece kind: which kind leaves the reserve. */
  kind?: string;
  /** Present for bids: the quantity this move commits. The one payload a player names. */
  amount?: number;
  /** Present for byRank captures: resolution compares ranks instead of replacing. */
  resolve?: "byRank";
  /** Action-die face this move will consume from the pool. */
  die?: string;
  /** Resources this move will cost its player (moves[].cost). */
  cost?: Record<string, number>;
  /** Effects this move fires on execution, and their gate (moves[].effects / moves[].when). */
  effects?: EffectDef[];
  when?: MoveWhen;
  /** Destination for a bought card (moves[].into). */
  into?: "discard" | "hand";
  /** Present for gain moves (resource taken). */
  resource?: string;
  /** Present for buy moves (card purchased). */
  card?: string;
  /** Present for trade moves: the partner, and the two sides of the exchange. */
  with?: string;
  give?: Record<string, number>;
  get?: Record<string, number>;
}
