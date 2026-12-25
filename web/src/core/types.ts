// The contract between the C++ core and the screens.
//
// The core hands over ids and numbers and never a sentence: every name and
// every line of text belongs to src/i18n, keyed by the ids here. When this
// file and cpp/bridge disagree, this file is right.

// --- Commands. -------------------------------------------------------------

export type Difficulty = 0 | 1 | 2; // mild, forged, white-hot
export type QuickMode = 'sprint' | 'endless' | 'rising' | 'dig' | 'bunker' | 'duel' | 'daily';

export interface Handling {
	das: number; // ms, 0..500
	arr: number; // ms, 0..200
	dcd: number; // ms, 0..200
	sdf: number; // 5..40, 40 is instant
	are: number; // ms, 0..500
}

export type Command =
	| { cmd: 'state' }
	| { cmd: 'handling'; handling: Handling }
	// The road.
	| { cmd: 'first_run' } // Chapter 1, mild, straight into the staged first room.
	| { cmd: 'new_run'; chapter: number; difficulty: Difficulty; endless?: boolean; weapon?: WeaponId } // No weapon named: the last one carried.
	| { cmd: 'enter_node'; node: number }
	| { cmd: 'abandon_run' }
	// Spoils. `draft` is non-null in the state while a hand is on the table.
	| { cmd: 'draft_take'; at: number }
	| { cmd: 'draft_reroll' }
	| { cmd: 'draft_extra' }
	| { cmd: 'draft_skip' }
	// The two stops. `visit` is non-null in the state while one is open.
	| { cmd: 'forge_draw' } // The free hand, once a visit.
	| { cmd: 'forge_melt'; temper: string } // Remove one copy (or burn off a curse).
	| { cmd: 'forge_copy'; temper: string } // Strike a second copy.
	| { cmd: 'forge_life' }
	| { cmd: 'forge_oil'; oil: 'hot' | 'frost' }
	| { cmd: 'event_accept' }
	| { cmd: 'leave_visit' }
	// A room in play.
	| { cmd: 'pause'; on: boolean }
	| { cmd: 'use_tool' }
	| { cmd: 'aim'; foe: number }
	// From the result, or a surrender mid-fight. One sent `from` the result is
	// refused once a new room is running, where it would cost a life.
	| { cmd: 'retry'; from?: 'result' }
	| { cmd: 'leave_room'; from?: 'result' } // Back to the map, or home from a quick game.
	// Between runs.
	| { cmd: 'anvil_buy'; id: string }
	| { cmd: 'tool_equip'; id: string } // Empty string carries nothing.
	| { cmd: 'quick'; mode: QuickMode; rank?: number; firstTo?: number }
	| { cmd: 'name_score'; name: string } // Up to 8 ASCII characters.
	| { cmd: 'records' } // Fills state.records.
	// A challenge in a link: the same room, kit and pieces, against somebody's
	// mark. None of them touches the climb, the slag, the stars or a record.
	| { cmd: 'dare'; code: string } // Reads one into state.dare. 'bad_code' for one cut short or made up, 'old_code' for one from another version.
	| { cmd: 'dare_go' } // Into its room. `retry` from its result deals the very same one again.
	| { cmd: 'dare_drop' } // Puts it away. Leaving its room keeps it on the table.
	| { cmd: 'wipe_save' }
	// Development only: a bot plays the player's hands. -1 turns it off.
	| { cmd: 'autopilot'; rank: number }
	// And a room out of a battle log, opened like a challenge: it counts for nothing.
	| { cmd: 'rebuild'; kit: RoomKit };

export interface Reply {
	ok: boolean;
	error?: string; // A short code: 'locked', 'poor', 'not_now', 'bad_args'...
	state: CoreState;
}

// --- State: everything the menus read. -------------------------------------

// What the climb is fought with. RENEWAL.md 2.16 has the numbers.
export type WeaponId = 'hammer' | 'awl' | 'chain' | 'torch';

// A challenge on the table.
export interface DareInfo {
	mode: 'road' | QuickMode;
	stage: string; // Stage id, or '' for a quick game.
	kind: NodeKind;
	rule: RuleId | '';
	goal: Goal;
	blaze: number; // -1 for a quick game.
	place: Place;
	weapon: WeaponId | '';
	tempers: string[]; // The build it was done with, and will be answered with.
	tool: string;
	by: 'time' | 'score'; // What is compared: the shorter time, or the higher score.
	mark: number; // Theirs, in seconds or in points.
}

export interface CoreState {
	phase: 'idle' | 'room' | 'result';
	dirty: boolean; // A save was written since the last call: sync it.
	firstRun: boolean; // No room won yet and no run open: Start is first_run.
	slag: number;
	stars: Record<string, number>; // By stage id, 0..3.
	chapters: ChapterState[];
	endless: { open: boolean; best: number };
	anvil: AnvilItem[];
	tool: string; // Carried, or ''.
	weapon: WeaponId; // The last one carried up a road: what the next choice opens on.
	dare: DareInfo | null;
	run: RunState | null;
	draft: DraftState | null;
	visit: ForgeVisit | EventVisit | null;
	room: RoomInfo | null;
	result: ResultState | null;
	daily: { done: boolean; score: number; streak: number };
	ladder: Record<string, number>; // Duel stars by rank name.
	records: RecordsState | null; // Only after the 'records' command.
}

export interface ChapterState {
	id: string; // 'c1'...
	open: boolean;
	stars: number;
	starsMax: number;
}

export interface AnvilItem {
	id: string;
	level: number;
	levels: number;
	cost: number; // Of the next level; 0 when maxed.
	tool: boolean;
}

export interface RunState {
	chapter: number;
	difficulty: Difficulty;
	endless: boolean;
	ring: number;
	depth: number; // The next row to take, 0..rows - 1.
	lives: number;
	embers: number;
	deaths: number;
	seconds: number;
	tempers: string[]; // In pick order, duplicates repeated, curses included.
	weapon: WeaponId;
	oils: string[];
	oilCosts: { hot: number; frost: number };
	map: MapNode[];
	owed: boolean; // A hand of spoils is waiting to be dealt.
	blaze: number; // How hard the next room is, 0..12; past that on the endless climb.
	blazeStart: number; // Where this climb's fire lit it. Every step above pays 10% more.
	rows: number; // How tall this map is: 10 on the road, 6 on an endless ring or a climb from an older save.
	place: Place; // Where the climb is going on.
}

// 'elite': one crowned foe, always under a rule, and two cards for it.
// 'rush': five weak ones, one after another. 'bomb': beat it before it goes off.
// 'vault': half a minute with something that does not hit back, and what is broken off it is kept.
export type NodeKind = 'battle' | 'boss' | 'forge' | 'event' | 'miniboss' | 'elite' | 'rush' | 'bomb' | 'vault';

// What one room does to the whole fight in it. RENEWAL.md 2.14 has the numbers.
export type RuleId = 'spin' | 'quad' | 'combo' | 'tide' | 'glass' | 'brittle' | 'bellows' | 'nohold' | 'dark' | 'heavy';

// Whose walls these are: the chapter's own, or 0 for the plain forge of a quick game.
export type Place = 0 | 1 | 2 | 3;
export type DeviceId = 'lightning' | 'crucible' | 'heart'; // Of places 1, 2 and 3.

export interface MapNode {
	at: number; // Index into the map.
	depth: number;
	lane: number;
	kind: NodeKind;
	stage: string; // Stage id, 'vault' for a vault, or '' for a stop.
	goal: Goal | ''; // What the room asks.
	rule: RuleId | '';
	next: number[];
	pickable: boolean;
	done: boolean;
}

export interface DraftState {
	offers: string[]; // Temper ids.
	rerollCost: number;
	extraCost: number;
	canReroll: boolean;
	canExtra: boolean;
	extra: boolean; // Another pick has been bought.
	picks: number; // Cards still to take from this hand: two of them after an elite.
	skipPays: number;
	embers: number;
}

export interface ForgeVisit {
	kind: 'forge';
	canDraw: boolean;
	copyCost: number;
	meltCost: number;
	curseCost: number;
	lifeCost: number;
	canLife: boolean;
	hotCost: number;
	frostCost: number;
	copyable: string[]; // Ids that still have a stack to give.
	meltable: string[];
}

export interface EventVisit {
	kind: 'event';
	id: 'scrap_dealer' | 'tithe' | 'stray_spark' | 'quench_trough';
	canAccept: boolean;
	done: boolean;
	gained: string; // A temper id the event gave or took, or ''.
}

export type Goal = 'fight' | 'dig' | 'survive' | 'score' | 'duel' | 'endless' | 'lines';

export interface RoomInfo {
	stage: string; // Stage id, 'vault', or '' for a quick game.
	kind: NodeKind; // 'battle' off the road.
	mode: 'road' | QuickMode;
	goal: Goal;
	role: 'room' | 'miniboss' | 'boss';
	foes: FoeInfo[]; // One for every place in the room.
	queue: FoeInfo[]; // A rush's others, in the order they step into the first one's place.
	rule: RuleId | '';
	place: Place;
	par: number; // Seconds, 0 when the room has none.
	blaze: number; // What this room is fought at, -1 off the road.
	weapon: WeaponId | ''; // '' where there is nothing to hit with one.
	dare: boolean; // Answering somebody's challenge: nothing is lost or earned.
	tool: string;
	tempers: string[];
	hints: boolean; // Nothing won or on record yet, or the staged first room: show the keys.
	kit: RoomKit | null; // What the core built it from. Nobody reads it but a battle log. Null for a duel.
}

// The same kit under the same hand, given the same keys on the same frames, is the same game.
export interface RoomKit {
	mode: string;
	stage: number; // An index, as the core counts them: -1 for a vault.
	kind: string;
	rule: string;
	endless: boolean;
	ring: number;
	blaze: number;
	staged: boolean;
	pieces: number; // Seeds, these three.
	foes: number;
	draw: number;
	weapon: string;
	tempers: string[];
	tool: string;
	wick: number;
	bank: number;
	bellows: number;
	hot: boolean;
	frost: boolean;
	place: number; // Of a vault; 0 for any other room.
}

export interface FoeInfo {
	key: string; // Stage id: names and art are keyed by it.
	maxHp: number;
	phases: number;
	turns: number[]; // The share of its life left as each phase after the first begins.
	traits: string[]; // 'proud': quads and spins hit double, small clears half. 'crowned': an elite.
	rank: number; // Duels only, -1 elsewhere.
}

export type IntentId =
	| 'strike' | 'barrage' | 'seal' | 'dark' | 'fog' | 'heavy' | 'chill'
	| 'steal' | 'bar' | 'guard' | 'mend' | 'smash' | 'counter' | 'rage';

export interface ResultState {
	stage: string;
	mode: 'road' | QuickMode;
	won: boolean;
	stars: number;
	starMarks: [boolean, boolean, boolean];
	seconds: number;
	lines: number;
	pieces: number;
	score: number;
	attack: number;
	damage: number;
	bestHit: number;
	breaks: number;
	maxCombo: number;
	pps: number;
	apm: number;
	finesse: number; // Percent.
	slag: number; // Gained.
	embers: number; // Banked.
	blaze: { from: number; to: number } | null; // How the room moved the fire; null where nothing moves it.
	place: number; // High score place, 0-based, -1 when it missed.
	runOver: boolean; // The climb ended with this room.
	runWon: boolean;
	verdict: { grade: string; score: number; rows: number; deaths: number; seconds: number } | null;
	curse: string; // A curse the climb just laid, or ''.
	canRetry: boolean;
	duel: { won: number; lost: number } | null;
	// What came off a vault: how many of its three layers, and the oil the third had in it. ''
	// with all three off: both oils were on already, and `embers` is twice as much instead.
	vault: { layers: number; oil: 'hot' | 'frost' | '' } | null;
	// This very game as a challenge, for a link: [A-Za-z0-9_-] and never long.
	// '' for what cannot be sent on: a fight lost, a vault, a duel, a daily, a
	// room outlasted, a score of nothing, or a ring burning past twelve.
	code: string;
	// Against whose mark it was, when it was an answer to one.
	dared: { by: 'time' | 'score'; mine: number; theirs: number; beat: boolean } | null;
}

export interface RecordsState {
	tables: Record<Exclude<QuickMode, 'daily'>, { name: string; score: number; lines: number; centis: number }[]>;
	totals: { games: number; seconds: number; pieces: number; lines: number; attack: number };
	bests: { pps: number; apm: number; score: number; tr: number };
	recent: { played: string; mode: string; seconds: number; score: number; pps: number; apm: number; won: number }[];
}

// --- The frame: what the stage reads sixty times a second. ------------------
//
// One flat Int32Array inside the wasm heap. The core publishes where each
// field sits (fc_layout), so neither side writes an offset down by hand.
// Cells are 0..9 left to right and 0..21 top to bottom; rows 0 and 1 are the
// hidden ones a piece spawns in. A cell holds -1 for empty, 0..6 for the
// form that filled it (I O T S Z J L), 7 for garbage, and +16 when its row
// is frozen iron.

export const WIDTH = 10;
export const HEIGHT = 22;
export const HIDDEN = 2;
export const MAX_FOES = 3;
export const PREVIEWS = 5;

export interface FrameFields {
	frame: number; // Sim frames, 50 a second.
	phase: number; // 0 no room, 1 countdown, 2 playing, 3 over (won), 4 over (lost).
	countdown: number; // Frames left before the first step.
	paused: number;
	form: number; // The piece in play, -1 between pieces.
	pieceState: number;
	pieceCells: number; // len 8: x0 y0 x1 y1 ...
	ghostCells: number; // len 8
	pieceId: number; // Goes up by one every spawn, so the view can tell pieces apart.
	soft: number; // The soft drop is held down.
	hold: number; // -1 empty.
	holdLocked: number;
	next: number; // len 5
	lines: number;
	score: number; // Low 31 bits.
	pieces: number;
	combo: number; // Links past the first, 0 when no chain is up.
	b2b: number;
	surge: number;
	pending: number; // Garbage rows waiting to rise.
	flow: number; // Permille of flowIgnite, may pass 1000.
	overdrive: number; // Frames left.
	overdriveTotal: number;
	fuse: number; // Permille of the piece's fuse left, -1 when nothing burns.
	clock: number; // ms: counts down where the mode has a clock, up elsewhere.
	goalNow: number;
	goalTotal: number;
	sealed: number; // Bit mask of columns.
	coldIron: number;
	dim: number;
	fog: number;
	holdBarred: number;
	heavy: number;
	tool: number; // 0 none, 1 ready, 2 spent.
	stack: number; // Height of the stack in rows, 0..22.
	embers: number; // This room's purse so far.
	timer: number; // Frames left on the room's own clock: a bomb's, or a vault's stay. -1 where there is none.
	timerTotal: number; // What it started from this time round.
	wave: number; // Of a rush: 0 while the first stands, then room.queue[wave - 1].
	device: number; // Frames until the place does its thing, -1 where it never will.
	target: number;
	board: number; // len 220, row major.
	// Per foe, len MAX_FOES each.
	foeCount: number;
	foeHp: number;
	foeMaxHp: number;
	foePhase: number;
	foeIntent: number; // Index into INTENTS, -1 for none.
	foePower: number;
	foeLeft: number; // Frames until it lands.
	foeSpan: number; // Frames the whole wind-up takes.
	foeBreak: number; // Permille of the break gauge, -1 when it cannot be broken.
	foeStun: number; // Frames it is still down from a break: all of them at double damage.
	foeGuard: number; // Shield left, in damage.
	foeDown: number;
	foeBurn: number; // Burn stacks, 0..20.
	foeCrack: number; // Cracks, 0 up to one short of foeCrackAt.
	foeCrackAt: number; // How many shatter it: 5, fewer with Hair Trigger.
	foeCounter: number; // Frames of the counter stance left.
	foeRage: number; // Frames of rage left.
	// A duel's other board: 220 cells for the foe being fought.
	duelBoard: number; // len 220
	duelWins: number; // len 2: mine, theirs.
	duelTo: number;
	duelPending: number; // Garbage queued on the other side.
}

export const INTENTS: IntentId[] = [
	'strike', 'barrage', 'seal', 'dark', 'fog', 'heavy', 'chill',
	'steal', 'bar', 'guard', 'mend', 'smash', 'counter', 'rage',
];

// --- Events: things that happened once, for the eyes and the ears. ----------

export type CoreEvent =
	| { t: 'cue'; name: string } // The sim's own sound cues, by file name.
	| { t: 'spawn'; form: number }
	| { t: 'lock'; form: number; cells: number[]; forced: boolean; hard: boolean }
	| {
			t: 'clear';
			rows: number[]; // Board rows, as they stood when they went.
			cells: number[]; // Those rows' cells, ten a row, before they went.
			lines: number;
			form: number;
			spin: 0 | 1 | 2; // none, mini, full
			b2b: number;
			combo: number;
			perfect: boolean;
			attack: number;
			cascade: boolean;
	  }
	| {
			t: 'damage';
			foe: number;
			amount: number;
			tier: 0 | 1 | 2 | 3; // How loud to be: small, solid, heavy, monstrous.
			from: 'clear' | 'riposte' | 'opening' | 'burn' | 'shatter' | 'card' | 'carry'; // 'carry': left over from the one before, in a rush.
			guarded: number; // Eaten by a shield.
			weak: boolean; // Landed on a staggered foe.
			hp: number;
	  }
	| { t: 'windup'; foe: number; intent: IntentId; power: number; frames: number }
	| { t: 'act'; foe: number; intent: IntentId; power: number; frames: number }
	| { t: 'broken'; foe: number; frames: number }
	// A card did something worth seeing. `amount` is what it put in: damage,
	// stacks or rows, by `what`; 'rule' is anything without a number.
	| { t: 'proc'; card: string; foe: number; what: 'damage' | 'burn' | 'crack' | 'rows' | 'gauge' | 'rule'; amount: number }
	| { t: 'shatter'; foe: number; amount: number } // Cracks went off; its damage event comes with it.
	| { t: 'countered'; foe: number; rows: number } // Hit a foe in its stance: rows on their way back.
	| { t: 'phase'; foe: number; phase: number }
	| { t: 'down'; foe: number; overkill: number }
	| { t: 'cancel'; rows: number } // Incoming rows my attack ate.
	| { t: 'incoming'; rows: number }
	| { t: 'rise'; rows: number } // Garbage came up through the floor.
	| { t: 'swept'; rows: number } // A break burned rubble out from under the stack, a row at a time.
	| { t: 'overdrive'; on: boolean }
	| { t: 'effect'; id: IntentId; on: boolean; frames: number }
	| { t: 'tool'; id: string; ok: boolean }
	| { t: 'next'; foe: number; at: number } // room.queue[at - 1] steps into that place, 45 frames after the last one fell.
	| { t: 'boom'; rows: number } // The bomb went off, and is counting again.
	| { t: 'device'; id: DeviceId; foe: number } // The place struck: a crack, three burns or a tenth of the gauge.
	| { t: 'round'; won: boolean } // One round of a duel.
	| { t: 'end'; won: boolean };
