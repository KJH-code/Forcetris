import type { RoomInfo } from '../core/types';
import type { Rect, StageLayout } from '../stage/types';
import { stagecraft } from './stagecraft';

export type Cast = 'one' | 'pack' | 'duel' | 'quiet';

export interface Edges {
	t: number;
	r: number;
	b: number;
	l: number;
}
export interface FoeSpot {
	art: Rect; // Its bottom edge is the line the foe's feet are on.
	name: Rect | null;
	life: Rect;
	tally: Rect | null; // A notch for each of a rush, under the one bar they share.
	marks: Rect | null; // Burn and cracks, for a build that leaves any.
	intent: Rect;
	hit: Rect; // The whole of it, for a finger to land on.
}
export interface Arrangement {
	wide: boolean;
	cell: number;
	board: Rect;
	hold: Rect;
	next: Rect;
	foes: FoeSpot[];
	rival: Rect | null; // A duel's other board, ten by twenty.
	goal: Rect | null; // Where a room with nobody in it says how it is going.
	status: Rect;
	combo: Rect;
	shout: Rect; // For the name of a clear, struck towards its right edge.
	procs: Rect; // Where a card that did something says so, from the bottom up.
	flow: Rect;
	weapon: Rect | null; // What the blows are struck with, by the gauge.
	hints: Rect;
	tool: Rect;
	pause: Rect;
}

const BUTTON = 48;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const box = (x: number, y: number, w: number, h: number): Rect => ({
	x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h),
});

export function castOf(room: RoomInfo): Cast {
	if (room.goal === 'duel') return 'duel';
	return room.foes.length > 1 ? 'pack' : room.foes.length ? 'one' : 'quiet';
}

export function arrange(w: number, h: number, safe: Edges, cast: Cast, foes = 1, tool = true, marked = false, tallied = false, armed = false): Arrangement {
	const at = w > h * 1.05 ? desk(w, h, safe, cast, foes, tool, marked, tallied) : phone(w, h, safe, cast, foes, marked, tallied);
	// Nothing carried: the gauge takes the empty place.
	if (!tool && !at.wide) at.flow.w = at.tool.x + at.tool.w - at.flow.x;
	if (armed) {
		const { x, y, w, h } = at.flow;
		const { pause } = at;
		const beside = x + w - pause.x - pause.w - 6;
		// By the button where nothing else is: on a phone lying down the gauge
		// has not a notch to spare.
		if (at.wide && !(tool && at.tool.y === pause.y)) {
			const size = Math.min(BUTTON, beside);
			at.weapon = box(pause.x + pause.w + 6, pause.y + (BUTTON - size) / 2, size, size);
			return at;
		}
		const size = Math.min(h, Math.round(w * 0.32));
		at.weapon = { x, y: y + Math.round((h - size) / 2), w: size, h: size };
		at.flow = { x: x + size + 4, y, w: w - size - 4, h };
	}
	return at;
}

// Foes on a ledge over the well, thumbs under it.
function phone(w: number, h: number, safe: Edges, cast: Cast, foes: number, marked: boolean, tallied: boolean): Arrangement {
	const { wall, base, birth, shelf } = stagecraft();
	const high = h - safe.t - safe.b;
	const broad = w - safe.l - safe.r;
	const strip = clamp(high * 0.1, 60, 96);
	const top = cast === 'quiet' ? clamp(high * 0.17, 104, 190) : clamp(high * (cast === 'pack' ? 0.3 : 0.255), 150, 340);
	const cell = Math.floor(Math.min((high - top - strip) / (20 + base), (broad - 86) / (10 + wall * 2)));
	const well = cell * (10 + wall * 2);
	const rest = broad - well;
	const split = rest >= 136; // Room for a column on either side.
	const side = split ? Math.min(cell * 4.6, (rest - 24) / 2) : Math.min(cell * 4.6, rest - 22);
	const left = split ? safe.l + rest / 2 : safe.l + Math.max(5, (rest - 10 - side) / 2);
	const y = h - safe.b - strip - cell * (20 + base);
	const board = box(left + cell * wall, y, cell * 10, cell * 20);
	const right = board.x + board.w + cell * wall + (split ? 6 : 10);
	const near = split ? board.x - cell * wall - 6 - side : right;

	const hold = box(near, y + 2, side, side * 0.74);
	const nextY = split ? y + 2 : hold.y + hold.h + 14;
	const next = box(right, nextY, side, Math.min(side * 3.5, board.h * 0.56));
	const below = next.y + next.h + 12;
	const under = split ? 0 : Math.min(64, (board.y + board.h - below) * 0.56);
	const combo = box(right, below, side, Math.min(side * 1.15, board.y + board.h - below - under));
	const status = split
		? box(near, hold.y + hold.h + 12, side, 60)
		: box(right, board.y + board.h - under + 4, side, under - 4);

	const stripY = h - safe.b - strip + 4;
	const stripH = strip - 10;
	const pause = box(w - safe.r - 8 - BUTTON, stripY + (stripH - BUTTON) / 2, BUTTON, BUTTON);
	const tool = box(pause.x - 8 - 60, pause.y, 60, BUTTON);
	const flow = box(safe.l + 10, pause.y, tool.x - safe.l - 22, BUTTON);
	const hints = box(safe.l + 8, stripY, pause.x - safe.l - 14, stripH);
	const shout = split ? box(near, status.y + status.h + 8, side, side) : box(right - 4, below, side + 8, combo.h);

	const ledge = y - cell * shelf;
	const roof = safe.t + (cast === 'pack' ? 14 : 8);
	const room = ledge - roof;
	// A piece is born in the two rows above the well. Nothing is written over
	// it, or the first look at every piece would be half a look.
	const clear = y - cell * birth - roof;
	const x0 = safe.l + 12;
	const x1 = w - safe.r - 12;
	const out: Arrangement = {
		wide: false, cell, board, hold, next, foes: [], rival: null, goal: null, status, combo, shout, flow, weapon: null, hints, tool, pause,
		procs: box(x0, roof, x1 - x0, clear), // No room beside the well: on the ledge over it.
	};
	const mark = marked ? clamp(clear * 0.12, 15, 22) : 0;
	if (cast === 'one') {
		const size = Math.min(room, (x1 - x0) * 0.53, 340);
		const art = box(x1 - size, ledge - size, size, size);
		const words = art.x - x0 - 10;
		const name = clamp(clear * 0.18, 18, 34);
		const life = clamp(clear * 0.19, 20, 38);
		const tally = tallied ? 10 : 0;
		const under = roof + name + life + 9 + (tallied ? tally + 1 : 0);
		const drop = marked ? mark + 5 : 0;
		const tall = Math.min(clear - name - life - 10 - drop - (tallied ? tally + 1 : 0), words * 0.62, 170);
		out.foes = [{
			art,
			name: box(x0, roof, words, name),
			life: box(x0, roof + name + 3, words, life),
			tally: tallied ? box(x0, roof + name + life + 6, words, tally) : null,
			marks: marked ? box(x0, under - 1, words, mark) : null,
			intent: box(x0, under + drop, words, tall),
			hit: art,
		}];
		const from = art.x + art.w * 0.3;
		out.procs = box(from, roof, x1 - from, clear);
	} else if (cast === 'pack') {
		const pitch = (x1 - x0) / foes;
		out.foes = Array.from({ length: foes }, (_, at) => {
			const x = x0 + pitch * at;
			const life = clamp(clear * 0.14, 16, 28);
			const intent = clamp(clear * 0.29, 32, 70);
			const size = Math.min(pitch * 1.12, clear - life - intent - 4, 240);
			return {
				art: box(x + (pitch - size) / 2, roof + clear - size, size, size),
				name: null,
				tally: null,
				life: box(x + 4, roof, pitch - 8, life),
				marks: marked ? box(x + 4, roof + clear - mark, pitch - 8, mark) : null, // At its feet.
				intent: box(x + 4, roof + life + 4, pitch - 8, intent),
				hit: box(x, roof, pitch, clear),
			};
		});
		out.procs = box(x0, roof, x1 - x0, clear - (marked ? mark + 3 : 0));
	} else if (cast === 'duel') {
		const small = Math.floor(Math.min((room - 4) / (20 + base), (broad * 0.42) / 11));
		out.rival = box(x1 - small * (10 + wall) - 8, ledge - small * (20 + base), small * 10, small * 20);
		out.goal = box(x0, roof, out.rival.x - small - x0 - 10, clear);
	} else out.goal = box(x0, roof, x1 - x0, clear);
	return out;
}

// The well in the middle, the foe standing on the same floor beside it.
function desk(w: number, h: number, safe: Edges, cast: Cast, foes: number, carries: boolean, marked: boolean, tallied: boolean): Arrangement {
	const { wall, base, birth } = stagecraft();
	const high = h - safe.t - safe.b;
	const broad = w - safe.l - safe.r;
	const pad = high > 600 ? 16 : 3;
	const gap = high > 600 ? 18 : 10;
	// Wide enough for the 48px buttons on a phone lying down.
	const columns = 10 + wall * 2 + 4.6 * 2;
	const cell = Math.floor(Math.min((high - pad * 2) / (20 + base + birth), (broad - pad * 2 - gap * 4) / (columns + 9)));
	const side = cell * 4.6;
	const well = cell * (10 + wall * 2);
	const arena = Math.min(cell * (cast === 'pack' ? 19 : 15), broad - pad * 2 - gap * 4 - side * 2 - well);
	const x = safe.l + (broad - (side * 2 + well + arena + gap * 4)) / 2;
	const y = safe.t + (high - cell * (20 + base + birth)) / 2 + cell * birth;
	const board = box(x + side + gap + cell * wall, y, cell * 10, cell * 20);
	const foot = board.y + board.h;
	const floor = foot + cell * base;
	const right = board.x + board.w + cell * wall + gap;
	const hold = box(x, y, side, cell * 3.3);
	const status = box(x, hold.y + hold.h + cell * 0.5, side, Math.max(34, cell * 3));
	const next = box(right, y, side, cell * 13.6);
	const combo = box(right, next.y + next.h + cell * 0.5, side, cell * 5.4);
	const flow = box(x, foot - Math.max(44, cell * 1.7), side, Math.max(44, cell * 1.7));
	const beside = side >= BUTTON * 2 + 8;
	const pause = box(x, flow.y - 8 - BUTTON, BUTTON, BUTTON);
	const tool = beside
		? box(x + side - Math.max(BUTTON, side - BUTTON - 10), pause.y, Math.max(BUTTON, side - BUTTON - 10), BUTTON)
		: box(x, pause.y - 8 - BUTTON, Math.max(BUTTON, side), BUTTON);
	const hintsY = status.y + status.h + cell * 0.4;
	const hints = box(x, hintsY, side, Math.min(cell * 9, tool.y - hintsY - 10));

	// Beside the well, not on it, and as wide as the page lets it be.
	const iron = board.x - cell * wall - 4;
	const broadest = Math.min(iron - safe.l - 8, cell * 8);
	const shout = box(iron - broadest, status.y + status.h + cell * 0.6, broadest, cell * 4);

	// Under the clock; on a phone lying down there is no such place, and the
	// margin takes it, or else the foe's own floor.
	const ax = right + side + gap * 2;
	const under = shout.y + shout.h + 4;
	const margin = x - safe.l - 12;
	const free = (carries ? Math.min(tool.y, pause.y) : pause.y) - under - 6;
	const procs =
		free >= 64
			? box(x, under, side, free)
			: margin >= 76
				? box(x - 6 - Math.min(margin, 110), y, Math.min(margin, 110), shout.y - y - 4)
				: box(ax + arena / 2, foot - cell * 7, arena / 2, cell * 7);
	const out: Arrangement = {
		wide: true, cell, board, hold, next, foes: [], rival: null, goal: null, status, combo, shout, flow, weapon: null, hints, tool, pause, procs,
	};
	const mark = marked ? clamp(cell * 0.85, 14, 34) : 0;
	const drop = marked ? mark + cell * 0.25 : 0;
	if (cast === 'one') {
		const tally = tallied ? Math.max(9, cell * 0.4) : 0;
		const y1 = y + (tallied ? tally + 3 : 0); // All that comes under the notches.
		const name = cell * 1.5;
		const life = cell * 1.05;
		const intent = cell * 3.9;
		const size = Math.min(arena, floor - y - name - life - drop - intent - cell * 0.6 - (y1 - y));
		out.foes = [{
			art: box(ax + (arena - size) / 2, floor - size, size, size),
			name: box(ax, y, arena, name),
			life: box(ax, y + name + 4, arena, life),
			tally: tallied ? box(ax, y + name + life + 7, arena, tally) : null,
			marks: marked ? box(ax, y1 + name + life + cell * 0.35, arena, mark) : null,
			intent: box(ax, y1 + name + life + drop + cell * 0.6, Math.min(arena, cell * 11), intent),
			hit: box(ax, y, arena, board.h),
		}];
	} else if (cast === 'pack') {
		const pitch = arena / foes;
		out.foes = Array.from({ length: foes }, (_, at) => {
			// Shoulder to shoulder and past it: a pack, not a row.
			const size = Math.min(pitch * 1.3, board.h * 0.56);
			const fx = ax + pitch * at;
			// The middle one stands over the others' shoulders, not in line.
			const head = floor - size - cell * (at % 2 ? 4.4 : 2.6);
			return {
				art: box(ax + ((arena - size) * at) / Math.max(1, foes - 1), floor - size, size, size),
				name: null,
				tally: null,
				life: box(fx + 5, head, pitch - 10, cell * 0.8),
				marks: marked ? box(fx + 5, head - mark - 4, pitch - 10, mark) : null,
				intent: box(fx + 5, head + cell, pitch - 10, cell * 2.5),
				hit: box(fx, head - drop, pitch, floor - head + drop),
			};
		});
	} else if (cast === 'duel') {
		const small = Math.floor(Math.min((board.h - cell * 6) / (20 + base), arena / 11));
		out.rival = box(ax + small * wall, floor - small * (20 + base), small * 10, small * 20);
		out.goal = box(ax, y, arena, cell * 5);
	} else out.goal = box(ax, y, arena, cell * 9);
	return out;
}

export function stageLayout(from: Arrangement): StageLayout {
	const { base, rivalOnPage } = stagecraft();
	return {
		board: from.board,
		hold: from.hold,
		next: from.next,
		// A rival's board stands on the underside of its iron.
		foes: from.rival ? [{ ...from.rival, h: Math.round(from.rival.h + (from.rival.w / 10) * base) }] : from.foes.map((foe) => foe.art),
		// Where the page draws the other board itself, it is just a foe's place.
		duel: rivalOnPage ? null : from.rival,
	};
}
