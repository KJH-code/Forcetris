import type { CoreState, DareInfo, MapNode, NodeKind, ResultState, RuleId, RunState } from '../core/types';
import type { ScreenName } from '../screens/types';

// Made-up states, one per thing a screen can look like. The lab shows them
// and the tests press their buttons.

type Door = [NodeKind, string, (RuleId | '')?];

const kinds: Door[][] = [
	[['battle', 'c1s1'], ['battle', 'c1s2'], ['battle', 'c1s3']],
	[['battle', 'c1s3'], ['event', ''], ['battle', 'c1s4'], ['battle', 'c1s2']],
	[['battle', 'c1s10'], ['forge', ''], ['battle', 'c1s5']],
	[['battle', 'c1s11'], ['battle', 'c1s6'], ['event', ''], ['battle', 'c1s9']],
	[['battle', 'c1s7'], ['miniboss', 'c1m1'], ['battle', 'c1s6']],
	[['boss', 'c1s8']],
];

// A chapter of ten: a watch half way that nobody gets round, a rest over it.
const tall: Door[][] = [
	[['battle', 'c1s1'], ['battle', 'c1s2'], ['battle', 'c1k1']],
	[['battle', 'c1s4', 'combo'], ['rush', 'c1s1'], ['event', ''], ['battle', 'c1s2']],
	[['battle', 'c1s10', 'quad'], ['elite', 'c1s4', 'glass'], ['battle', 'c1s5'], ['vault', 'vault']],
	[['bomb', 'c1s6', 'tide'], ['battle', 'c1s3'], ['battle', 'c1s9', 'brittle']],
	[['miniboss', 'c1m1'], ['miniboss', 'c1m2']],
	[['vault', 'vault'], ['forge', ''], ['event', '']],
	[['battle', 'c1s7', 'dark'], ['elite', 'c1s9', 'spin'], ['battle', 'c1s6', 'heavy'], ['bomb', 'c1s10']],
	[['rush', 'c1s5', 'bellows'], ['battle', 'c1s11'], ['forge', '']],
	[['elite', 'c1s7', 'nohold'], ['battle', 'c1s9', 'spin'], ['battle', 'c1s6', 'quad']],
	[['boss', 'c1s8'], ['boss', 'c1b2'], ['boss', 'c1b3']],
];

// The core's own rule for joining rows: the lanes tile the row above.
export function buildMap(path: number[], crowns = 1): MapNode[] {
	return join([...kinds.slice(0, 5), crowns === 1
		? kinds[5]!
		: (['c1s8', 'c1m2', 'c1m3'].slice(0, crowns).map((id) => ['boss', id]) as Door[])], path);
}
export const buildRoad = (path: number[]): MapNode[] => join(tall, path);

function join(rows: Door[][], path: number[]): MapNode[] {
	const starts = rows.map((_, r) => rows.slice(0, r).reduce((sum, row) => sum + row.length, 0));
	const nodes: MapNode[] = rows.flatMap((row, depth) =>
		row.map(([kind, stage, rule = ''], lane) => {
			const above = rows[depth + 1]?.length ?? 0;
			const low = Math.floor((lane * above) / row.length);
			const high = Math.floor(((lane + 1) * above - 1) / row.length);
			const next = [];
			for (let up = low; up <= high; up++) next.push(starts[depth + 1]! + up);
			return {
				at: starts[depth]! + lane,
				depth,
				lane,
				kind,
				stage,
				goal: !stage
					? ''
					: kind === 'battle' && (stage === 'c1s2' || stage === 'c1s5')
						? 'dig'
						: kind === 'battle' && stage === 'c1s11'
							? 'survive'
							: 'fight',
				rule,
				next,
				pickable: false,
				done: false,
			} satisfies MapNode;
		}),
	);
	path.forEach((lane, depth) => (nodes[starts[depth]! + lane]!.done = true));
	const last = path.length ? nodes[starts[path.length - 1]! + path.at(-1)!] : null;
	for (const node of nodes)
		if (node.depth === path.length) node.pickable = last ? last.next.includes(node.at) : true;
	return nodes;
}

const BUILD = ['four_hammer', 'spark_rain', 'thick_wick', 'plain_edge', 'opener', 'downstacker', 'downstacker', 'deep_bank', 'executioner', 'slow_burn'];

const run: RunState = {
	chapter: 0,
	difficulty: 1,
	endless: false,
	ring: 0,
	depth: 2,
	lives: 3,
	embers: 46,
	deaths: 1,
	seconds: 412,
	tempers: ['spark', 'bellows', 'bellows', 'breaker', 'glass_edge', 'every_twist'],
	weapon: 'hammer',
	oils: [],
	oilCosts: { hot: 16, frost: 18 },
	map: buildMap([1, 1]),
	owed: false,
	blaze: 5,
	blazeStart: 4,
	rows: 6,
	place: 1,
};
const road: RunState = { ...run, rows: 10, depth: 3, map: buildRoad([1, 1, 1]) };

export const base: CoreState = {
	phase: 'idle',
	dirty: false,
	firstRun: false,
	slag: 214,
	stars: { c1s1: 3, c1s2: 2, c1s3: 3, c1s4: 1, c1s8: 2, c1m1: 1 },
	chapters: [
		{ id: 'c1', open: true, stars: 27, starsMax: 51 },
		{ id: 'c2', open: true, stars: 4, starsMax: 54 },
		{ id: 'c3', open: false, stars: 0, starsMax: 48 },
	],
	endless: { open: true, best: 23 },
	anvil: [
		{ id: 'wick', level: 2, levels: 5, cost: 150, tool: false },
		{ id: 'bank', level: 1, levels: 4, cost: 90, tool: false },
		{ id: 'bellows', level: 0, levels: 4, cost: 30, tool: false },
		{ id: 'sense', level: 3, levels: 4, cost: 350, tool: false },
		{ id: 'preheat', level: 1, levels: 1, cost: 0, tool: false },
		{ id: 'lifeblood', level: 1, levels: 2, cost: 210, tool: false },
		{ id: 'warchest', level: 2, levels: 4, cost: 240, tool: false },
		{ id: 'tool_shear', level: 1, levels: 1, cost: 0, tool: true },
		{ id: 'tool_cull', level: 0, levels: 1, cost: 110, tool: true },
		{ id: 'tool_flare', level: 0, levels: 1, cost: 130, tool: true },
	],
	tool: 'tool_shear',
	weapon: 'hammer',
	dare: null,
	run: null,
	draft: null,
	visit: null,
	room: null,
	result: null,
	daily: { done: false, score: 0, streak: 6 },
	ladder: { F: 3, E: 3, D: 2, C: 1 },
	records: null,
};

const fresh: CoreState = {
	...base,
	firstRun: true,
	slag: 0,
	stars: {},
	chapters: base.chapters.map((chapter, at) => ({ ...chapter, open: at === 0, stars: 0 })),
	endless: { open: false, best: 0 },
	anvil: base.anvil.map((item) => ({ ...item, level: 0, cost: Math.max(item.cost, 25) })),
	tool: '',
	daily: { done: false, score: 0, streak: 0 },
	ladder: {},
};

const climbing: CoreState = { ...base, run };

const won: ResultState = {
	stage: 'c1s3',
	mode: 'road',
	won: true,
	stars: 2,
	starMarks: [true, false, true],
	seconds: 58,
	lines: 31,
	pieces: 84,
	score: 21480,
	attack: 26,
	damage: 1240,
	bestHit: 312,
	breaks: 2,
	maxCombo: 6,
	pps: 1.44,
	apm: 26.9,
	finesse: 87,
	slag: 9,
	embers: 14,
	blaze: { from: 5, to: 6 },
	place: -1,
	runOver: false,
	runWon: false,
	verdict: null,
	curse: '',
	canRetry: false,
	duel: null,
	vault: null,
	code: 'A1b2C3d4-_E5f6G7h8',
	dared: null,
};

const lost: ResultState = {
	...won, won: false, stars: 0, starMarks: [false, false, false], bestHit: 128, damage: 610, breaks: 0,
	slag: 0, embers: 0, canRetry: true, code: '',
};

const table = [
	['KJH', 1284500, 142, 18000], ['ANVIL', 961200, 120, 18000], ['WWWWWWWW', 740030, 101, 18000],
	['MIN', 512400, 88, 18000], ['', 401100, 71, 18000], ['EMBER', 300220, 64, 18000],
	['J', 210000, 51, 18000], ['SEO', 154300, 43, 18000], ['PARK', 90210, 30, 18000], ['LEE', 41200, 18, 18000],
].map(([name, score, lines, centis]) => ({ name, score, lines, centis }) as {
	name: string; score: number; lines: number; centis: number;
});

const recorded: CoreState = {
	...base,
	records: {
		tables: { sprint: table, endless: table.slice(2), rising: table.slice(5), dig: [], bunker: [], duel: [] },
		totals: { games: 318, seconds: 97400, pieces: 48210, lines: 18342, attack: 9120 },
		bests: { pps: 1.92, apm: 48.2, score: 1284500, tr: 11200 },
		recent: [
			{ played: '2026-12-23T21:10:00', mode: 'campaign', seconds: 412, score: 88200, pps: 1.44, apm: 26, won: -1 },
			{ played: '2026-12-23T20:58:00', mode: 'duel', seconds: 96, score: 0, pps: 1.61, apm: 41, won: 1 },
			{ played: '2026-12-23T20:51:00', mode: 'duel', seconds: 71, score: 0, pps: 1.52, apm: 30, won: 0 },
			{ played: '2026-12-22T18:02:00', mode: 'blaze', seconds: 180, score: 1284500, pps: 1.92, apm: 48, won: -1 },
			{ played: '2026-12-22T17:40:00', mode: 'ignition', seconds: 1312, score: 401100, pps: 1.31, apm: 22, won: -1 },
			{ played: '2026-12-21T17:40:00', mode: 'cheese_race', seconds: 142, score: 12100, pps: 1.2, apm: 18, won: -1 },
		],
	},
};

const forge: CoreState = {
	...climbing,
	visit: {
		kind: 'forge', canDraw: true, copyCost: 18, meltCost: 23, curseCost: 69, lifeCost: 40, canLife: true,
		hotCost: 16, frostCost: 18,
		copyable: ['spark', 'breaker', 'glass_edge'],
		meltable: ['spark', 'bellows', 'breaker', 'glass_edge', 'every_twist'],
	},
};

function visiting(id: 'scrap_dealer' | 'tithe' | 'stray_spark' | 'quench_trough', canAccept = true, done = false, gained = ''): CoreState {
	return { ...climbing, visit: { kind: 'event', id, canAccept, done, gained } };
}

function dealt(offers: string[], change = {}): CoreState {
	return {
		...climbing,
		draft: {
			offers, rerollCost: 11, extraCost: 34, canReroll: true, canExtra: true, extra: false, picks: 1, skipPays: 9,
			embers: run.embers, ...change,
		},
	};
}

function ended(result: Partial<ResultState>, from = won, change: Partial<CoreState> = {}): CoreState {
	return { ...climbing, phase: 'result', result: { ...from, ...result }, ...change };
}

const dare: DareInfo = {
	mode: 'road', stage: 'c1s8', kind: 'boss', rule: '', goal: 'fight', blaze: 7, place: 1, weapon: 'awl',
	tempers: BUILD, tool: 'tool_shear', by: 'time', mark: 58.42,
};
const scored: DareInfo = {
	...dare, mode: 'sprint', stage: '', kind: 'battle', goal: 'score', blaze: -1, place: 0, weapon: '', tempers: [], tool: '', by: 'score', mark: 1284500,
};

// The end of an answer: there may be a climb waiting at home all the while.
function answered(to: DareInfo, mine: number, beat: boolean, from = won): CoreState {
	return ended(
		{ stage: to.stage, mode: to.mode, stars: 0, slag: 0, embers: 0, blaze: null, canRetry: true, code: beat ? won.code : '', dared: { by: to.by, mine, theirs: to.mark, beat } },
		from,
		{ dare: to },
	);
}

const verdict = { grade: 'A', score: 81, rows: 6, deaths: 1, seconds: 702 };

export const cases: Partial<Record<ScreenName, Record<string, CoreState>>> = {
	home: { back: base, first: fresh, resume: climbing },
	map: {
		climb: climbing,
		road: { ...climbing, run: road },
		roadDoor: { ...climbing, run: { ...road, depth: 0, tempers: [], map: buildRoad([]) } },
		roadHalf: { ...climbing, run: { ...road, depth: 5, place: 2, chapter: 1, map: buildRoad([1, 1, 1, 1, 0]) } },
		roadTop: { ...climbing, run: { ...road, depth: 9, place: 3, chapter: 2, blaze: 11, map: buildRoad([1, 1, 1, 1, 0, 1, 1, 1, 1]) } },
		hot: { ...climbing, run: { ...run, blaze: 9, tempers: BUILD } },
		endless: { ...climbing, run: { ...run, endless: true, difficulty: 2, ring: 2, blaze: 17, blazeStart: 17 } },
		unlit: { ...climbing, run: { ...run, blaze: -1 } },
		door: { ...climbing, run: { ...run, depth: 0, tempers: [], map: buildMap([]) } },
		crowns: { ...climbing, run: { ...run, depth: 5, difficulty: 0, embers: 3, map: buildMap([1, 1, 1, 1, 1], 3) } },
		depart: base,
		first: fresh,
	},
	draft: {
		hand: dealt(['executioner', 'linked_chain', 'bellows']),
		// Every way a hand can meet a build.
		build: { ...dealt(['breaker', 'white_heat', 'downstacker']), run: { ...run, tempers: BUILD } },
		poor: dealt(['cold_forge', 'stride_creed', 'floor_sweep'], { canReroll: false, canExtra: false, embers: 4 }),
		two: dealt(['four_hammer', 'thick_wick'], { extra: true, canReroll: false }),
		elite: dealt(['four_hammer', 'thick_wick', 'riposte'], { picks: 2 }),
	},
	forge: {
		rich: forge,
		build: { ...forge, run: { ...run, tempers: BUILD }, visit: { ...forge.visit!, meltable: BUILD, copyable: BUILD } as CoreState['visit'] },
		poor: {
			...forge,
			run: { ...run, embers: 5, tempers: [] },
			visit: { ...forge.visit!, canDraw: false, canLife: false, copyable: [], meltable: [] } as CoreState['visit'],
		},
	},
	event: {
		dealer: visiting('scrap_dealer'),
		tithe: visiting('tithe', false),
		spark: visiting('stray_spark'),
		trough: visiting('quench_trough'),
		gained: visiting('stray_spark', false, true, 'riposte'),
		done: visiting('scrap_dealer', false, true),
	},
	result: {
		won: ended({}, won, { run: { ...run, owed: true } }),
		leapt: ended({ blaze: { from: 9, to: 11 } }, won, { run: { ...run, owed: true } }),
		lost: ended({ blaze: { from: 5, to: 4 } }, lost),
		still: ended({ blaze: { from: 5, to: 5 } }),
		unlit: ended({ blaze: null }),
		conquered: ended({ stage: 'c1s8', stars: 3, starMarks: [true, true, true], bestHit: 1480, runOver: true, runWon: true, verdict, slag: 62 }, won, { run: null }),
		over: ended({ stage: 'c1m1', runOver: true, canRetry: false, verdict: { ...verdict, grade: 'C', rows: 4, deaths: 3 }, slag: 21 }, lost, { run: null }),
		cursed: ended({ curse: 'crossed_wires' }),
		vault: ended({ stage: 'vault', stars: 0, starMarks: [false, false, false], blaze: null, code: '', vault: { layers: 3, oil: 'hot' } }, won, { run: { ...road, owed: true } }),
		vaultOne: ended({ stage: 'vault', stars: 0, starMarks: [false, false, false], blaze: null, code: '', vault: { layers: 1, oil: '' } }, won, { run: road }),
		vaultNone: ended({ stage: 'vault', stars: 0, starMarks: [false, false, false], blaze: null, embers: 0, code: '', vault: { layers: 0, oil: '' } }, won, { run: road }),
		sprint: ended({ mode: 'sprint', stage: '', score: 1284500, place: 0, canRetry: true, embers: 0, blaze: null }, won, { run: null }),
		dareWon: answered(dare, 51.3, true),
		dareLost: answered(dare, 61.62, false),
		dareFell: answered(dare, 33.1, false, lost),
		dareEven: answered(dare, 58.42, false),
		dareScore: answered(scored, 1302880, true),
		dareScoreLost: answered(scored, 960400, false),
		duel: ended({ mode: 'duel', stage: '', duel: { won: 1, lost: 2 }, embers: 0, blaze: null }, lost, { run: null }),
	},
	dare: {
		boss: { ...base, dare },
		plain: { ...fresh, dare: { ...dare, stage: 'c1s3', kind: 'battle', place: 1, weapon: 'hammer', tempers: [], tool: '', blaze: 1, mark: 41 } },
		ruled: { ...climbing, dare: { ...dare, stage: 'c1s7', kind: 'elite', rule: 'glass', place: 3, weapon: 'chain', mark: 134.06 } },
		dig: { ...base, dare: { ...dare, stage: 'c1s2', kind: 'battle', goal: 'dig', weapon: '', tempers: [], tool: '' } },
		score: { ...base, dare: scored },
	},
	anvil: { some: base, poor: fresh },
	quick: { today: base, done: { ...base, daily: { done: true, score: 128400, streak: 7 } }, first: fresh },
	settings: { all: base },
	records: { full: recorded, empty: { ...base, records: null } },
};
