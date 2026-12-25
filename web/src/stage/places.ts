import type { Place } from '../core/types';
import { blend, INK, type Ink, pack } from './ink';
import { HEAT } from './palette';
import { chain, clamp, diamond, fire, hash, plate, slam } from './shapes';
import type { Rect, StageLayout } from './types';

// Whose walls the well stands in. Each place is laid down whole every frame,
// like the forge it shares its floor with, and each has one thing in it that
// strikes: what leads up to that is drawn here, and the blow itself in
// effects.ts, over the foe.

const tone = (a: number, b: number, k: number) => pack(blend(a, b, k));
// Iron at night: the same soot, seen by a cold moon.
const NIGHT = {
	sky: tone(HEAT.soot900, HEAT.quench, 0.17),
	high: tone(HEAT.soot900, HEAT.quench, 0.11),
	halo: tone(HEAT.soot900, HEAT.quench, 0.25),
	glow: tone(HEAT.soot900, HEAT.quench, 0.36),
	moon: tone(HEAT.quench, HEAT.frost, 0.62),
	dent: tone(HEAT.quench, HEAT.frost, 0.3),
	warm: tone(blend(HEAT.soot900, HEAT.quench, 0.12), HEAT.blood, 0.3),
	hot: tone(blend(HEAT.soot900, HEAT.quench, 0.06), HEAT.ember, 0.42),
	far: tone(HEAT.soot900, HEAT.quench, 0.105),
	mid: tone(HEAT.soot900, HEAT.quench, 0.05),
	near: tone(HEAT.soot800, HEAT.quench, 0.05),
	face: tone(HEAT.soot700, HEAT.quench, 0.1),
	lit: tone(HEAT.soot600, HEAT.quench, 0.42),
	cloud: tone(HEAT.soot800, HEAT.quench, 0.13),
	belly: tone(HEAT.soot700, HEAT.quench, 0.22),
	rain: tone(HEAT.soot600, HEAT.quench, 0.72),
} as const;
// The heart burns white, and the bones across it are what is left of the dark.
const PALE = {
	core: pack(HEAT.whiteHot),
	inner: tone(HEAT.straw, HEAT.whiteHot, 0.66),
	mid: tone(HEAT.straw, HEAT.whiteHot, 0.28),
	outer: tone(HEAT.flame, HEAT.straw, 0.72),
	rim: tone(HEAT.flame, HEAT.straw, 0.3),
	bone: tone(HEAT.soot800, HEAT.flame, 0.1),
	far: tone(HEAT.flame, HEAT.soot700, 0.42),
	muscle: tone(HEAT.blood, HEAT.ember, 0.4),
	dark: tone(HEAT.soot900, HEAT.blood, 0.62),
	ash: tone(HEAT.soot700, HEAT.flame, 0.24),
} as const;

export const FLOOR: Record<Place, { slab: number; flag: number; lip: number }> = {
	0: { slab: INK.soot7, flag: INK.soot75, lip: INK.edge },
	1: { slab: NIGHT.near, flag: NIGHT.mid, lip: NIGHT.lit },
	2: { slab: INK.soot7, flag: INK.soot75, lip: INK.edge },
	3: { slab: INK.soot8, flag: PALE.bone, lip: INK.straw },
};

// Behind the cards and the verdict, kept under whatever is read on top of it:
// the far slab and its lit edge, then the near one's.
export const PLATES: Record<Place, readonly [number, number, number, number]> = {
	0: [INK.pit, INK.soot75, INK.soot8, INK.soot7],
	1: [NIGHT.high, NIGHT.lit, NIGHT.far, NIGHT.glow],
	2: [INK.pit, INK.blood, INK.soot8, INK.soot7],
	3: [PALE.bone, PALE.outer, INK.soot75, PALE.far],
};

export const OMEN = 1.5; // Seconds of warning before a place strikes.

// How the place stands with its blow.
export interface Trap {
	left: number; // Seconds until it falls, or -1.
	since: number; // Seconds since it last fell.
}
export const omen = ({ left }: Trap) => (left < 0 ? 0 : clamp(1 - left / OMEN));

// Where things are, for the picture and for the blow alike.
export interface Site {
	width: number;
	height: number;
	floor: number;
	wide: boolean;
	u: number;
	line: number;
	foe: Rect; // Where whoever is here stands; the scenery is set round it.
	ground: number; // The line far things rise from: on a tall screen, the ledge.
	// What strikes, and from where.
	mast: { x: number; y: number };
	ladle: { x: number; rest: number; y: number; size: number };
	heart: { x: number; y: number; r: number };
}

export function siteOf(width: number, height: number, floor: number, layout: StageLayout | null, u: number, line: number): Site {
	const wide = width > height;
	const all = layout?.foes ?? [];
	let foe: Rect = wide ? { x: width * 0.66, y: floor - height * 0.5, w: height * 0.5, h: height * 0.5 } : { x: width * 0.5, y: 10, w: width * 0.4, h: Math.min(floor, height * 0.24) };
	if (all.length) {
		const x = Math.min(...all.map((r) => r.x));
		const y = Math.min(...all.map((r) => r.y));
		foe = { x, y, w: Math.max(...all.map((r) => r.x + r.w)) - x, h: Math.max(...all.map((r) => r.y + r.h)) - y };
	}
	const ground = wide ? floor : Math.min(floor, foe.y + foe.h);
	const size = wide ? u * 1.75 : clamp(foe.h * 0.17, 14, u * 2);
	return {
		width, height, floor, wide, u, line, foe, ground,
		mast: wide ? { x: Math.min(width - u * 1.7, foe.x + foe.w * 0.98), y: foe.y - foe.h * 0.12 } : { x: foe.x + foe.w * 0.06, y: ground - foe.h * 0.86 },
		ladle: { x: foe.x + foe.w * (wide ? 0.76 : 0.42), rest: foe.x + foe.w * (wide ? 0.98 : 0.1), y: wide ? foe.y + size * 0.1 : foe.y + size * 1.1, size },
		heart: { x: foe.x + foe.w / 2, y: foe.y + foe.h * (wide ? 0.4 : 0.46), r: Math.min(foe.w, foe.h) * (wide ? 0.62 : 0.6) },
	};
}

export interface Air {
	time: number;
	heat: number;
	trap: Trap;
	fine: number; // 0..2: how much of what only floats about there is.
	still: boolean; // Reduced motion: nothing sways, falls or beats.
}

// --- 1. The outer yard. ---

// A girder: two rails and the lacing between them.
function truss(ink: Ink, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, bays: number, thick: number, color: number): void {
	const long = Math.hypot(x1 - x0, y1 - y0) || 1;
	const [nx, ny] = [-(y1 - y0) / long, (x1 - x0) / long];
	const rail = (t: number, side: number): [number, number] => {
		const w = (w0 + (w1 - w0) * t) * side;
		return [x0 + (x1 - x0) * t + nx * w, y0 + (y1 - y0) * t + ny * w];
	};
	for (const side of [-1, 1]) ink.at(...rail(0, side)).at(...rail(1, side)).pen(thick, color, false);
	for (let i = 0; i <= bays; i++) ink.at(...rail(i / bays, i & 1 ? 1 : -1));
	ink.pen(thick * 0.7, color, false);
}

function pylon(ink: Ink, x: number, top: number, foot: number, w: number, thick: number, color: number): void {
	const h = foot - top;
	truss(ink, x, foot, x, top + h * 0.3, w, w * 0.34, 7, thick, color);
	truss(ink, x, top + h * 0.3, x, top + h * 0.05, w * 0.34, w * 0.1, 4, thick, color);
	ink.at(x, top + h * 0.06).at(x, top).pen(thick * 1.3, color, false);
	for (const [y, reach] of [[0.13, 0.95], [0.24, 1.3], [0.35, 1.05]] as const) {
		const yy = top + h * y;
		for (const side of [-1, 1]) {
			ink.wedge(x, yy - thick, x, yy + h * 0.035, x + side * w * reach, yy, color);
			ink.box(x + side * w * reach - thick * 0.7, yy, thick * 1.4, h * 0.035, color);
		}
	}
}

// A tower crane, with its hook out over the yard.
function crane(ink: Ink, x: number, top: number, foot: number, reach: number, w: number, thick: number, color: number, swing: number): void {
	const dir = Math.sign(reach);
	truss(ink, x, foot, x, top, w, w, Math.max(5, Math.round((foot - top) / (w * 2.4))), thick, color);
	truss(ink, x - dir * Math.abs(reach) * 0.34, top, x + reach, top, w * 0.7, w * 0.4, 13, thick, color);
	ink.box(Math.min(x - dir * Math.abs(reach) * 0.34, x - dir * Math.abs(reach) * 0.18), top, Math.abs(reach) * 0.16, w * 2.6, color);
	const peak = top - w * 4.2;
	ink.at(x - w, top).at(x, peak).at(x + w, top).pen(thick, color, false);
	ink.at(x - dir * Math.abs(reach) * 0.3, top).at(x, peak).at(x + reach * 0.72, top).pen(thick * 0.7, color, false);
	ink.box(x - w * 1.2, top, w * 2.4, w * 2.2, color);
	const hook = x + reach * 0.8;
	const low = top + (foot - top) * 0.34;
	ink.at(hook, top).at(hook + swing, low).pen(thick * 0.7, color, false);
	plate(ink, hook + swing - w * 1.3, low, w * 2.6, w * 1.7, w * 0.6, 'all').fill(color);
}

// Heaps of what nobody wanted: a crooked ridge, and the longer things in it.
function heap(ink: Ink, x0: number, x1: number, foot: number, tall: number, step: number, seed: number, color: number, lit: number | null, line: number): void {
	const n = Math.ceil((x1 - x0) / step);
	const at = (i: number): [number, number] => [x0 + (i + 0.6 * (hash(i, seed) - 0.5)) * step, foot - tall * (0.3 + 0.7 * hash(Math.floor(i / 2), seed + 1)) * (i & 1 ? 1 : 0.66 + 0.2 * hash(i, seed + 2))];
	for (let i = 0; i < n; i++) {
		const own = hash(i, seed + 5);
		if (own > 0.42) continue;
		// Beams and pipes on end.
		const [x, y] = at(i);
		const lean = (hash(i, seed + 6) - 0.5) * 1.5;
		const long = tall * (0.35 + 0.5 * hash(i, seed + 7));
		const w = step * 0.13;
		ink.frame(x, y + tall * 0.12, 1, 1, lean);
		ink.box(-w, -long, w * 2, long + tall * 0.2, color);
		if (own < 0.2) ink.box(-w * 2.1, -long, w * 4.2, w * 1.3, color);
		if (lit !== null) ink.box(w * 0.4, -long, w * 0.6, long * 0.9, lit);
		ink.home();
	}
	for (let i = 0; i <= n; i++) {
		const [x, y] = at(i);
		ink.at(x, y).at(x, foot + 2);
	}
	ink.fillStrip(color);
	if (lit === null) return;
	for (let i = 0; i < n; i++) {
		const [ax, ay] = at(i);
		const [bx, by] = at(i + 1);
		// The moon is up to the right: only what faces it is lit.
		if (by > ay) ink.quad(ax, ay, bx, by, bx - step * 0.16, by + step * 0.16, ax, ay + step * 0.3, lit);
		if (hash(i, seed + 9) < 0.5) ink.at(ax, ay).at(ax + step * 0.3, foot).pen(line * 0.7, INK.black, false);
	}
	for (let i = 0; i <= n; i++) ink.at(...at(i));
	ink.pen(line, INK.black, false);
}

function octagon(ink: Ink, x: number, y: number, r: number, color: number): void {
	for (let i = 0; i < 8; i++) {
		const a = ((i + 0.5) / 8) * Math.PI * 2;
		ink.at(x + Math.cos(a) * r, y + Math.sin(a) * r);
	}
	ink.fill(color);
}

function yard(ink: Ink, s: Site, air: Air): void {
	const { width, height, u, line, foe, ground, wide, mast } = s;
	const off = 80;
	const tall = ground;
	const { since } = air.trap;
	const near = omen(air.trap);
	const flash = !air.still && since < 0.09;
	const after = !air.still && since < 0.34;
	ink.box(-off, -off, width + off * 2, height + off * 2, flash ? NIGHT.moon : after ? NIGHT.glow : NIGHT.sky);
	if (!flash) {
		ink.quad(-off, -off, width + off, -off, width + off, tall * 0.2, -off, tall * 0.3, after ? NIGHT.halo : NIGHT.high);
		// The furnaces are over there, under the edge of the sky.
		ink.quad(-off, ground - tall * 0.36, width + off, ground - tall * 0.3, width + off, height, -off, height, NIGHT.warm);
		ink.quad(-off, ground - tall * 0.15, width + off, ground - tall * 0.2, width + off, height, -off, height, NIGHT.hot);
	}
	const mr = wide ? foe.w * 0.27 : foe.h * 0.3;
	const mx = wide ? foe.x + foe.w * 0.76 : foe.x + foe.w * 0.2;
	const my = wide ? foe.y + foe.h * 0.08 : foe.y + foe.h * 0.36;
	if (!flash) {
		octagon(ink, mx, my, mr * 1.62, after ? NIGHT.dent : NIGHT.halo);
		octagon(ink, mx, my, mr * 1.28, NIGHT.glow);
	}
	octagon(ink, mx, my, mr, NIGHT.moon);
	ink.at(mx - mr * 0.92, my + mr * 0.38).at(mx - mr * 0.38, my + mr * 0.92).at(mx + mr * 0.38, my + mr * 0.92).at(mx + mr * 0.1, my + mr * 0.6).at(mx - mr * 0.45, my + mr * 0.45).fill(NIGHT.dent);
	for (const [x, y, r] of [[-0.3, -0.35, 0.2], [0.35, 0.1, 0.26], [-0.12, 0.2, 0.12]] as const) octagon(ink, mx + x * mr, my + y * mr, r * mr, NIGHT.dent);

	// Three yards deep, each darker than the one behind.
	const sway = air.still ? 0 : Math.sin(air.time * 0.7);
	const thin = Math.max(1.5, u * 0.075);
	const spots = wide ? [0.05, 0.3, 0.56, 0.72, 0.93] : [0.04, 0.4, 0.62, 0.95];
	let was: [number, number] | null = null;
	for (const [i, x] of spots.entries()) {
		const h = tall * (0.34 + 0.1 * hash(i, 41));
		const px = x * width;
		pylon(ink, px, ground - h, ground, u * 0.55, thin * 0.8, NIGHT.far);
		// Wires hang between them.
		const end: [number, number] = [px, ground - h * 0.78];
		if (was) ink.at(...was).at((was[0] + px) / 2, Math.max(was[1], end[1]) + u * 0.7).at(...end).pen(thin * 0.6, NIGHT.far, false);
		was = end;
	}
	heap(ink, -off, width + off, ground, tall * 0.17, u * 1.5, 3, NIGHT.far, null, line);
	if (wide) {
		crane(ink, foe.x + foe.w * 0.13, foe.y - foe.h * 0.06, ground, -width * 0.2, u * 0.32, thin * 1.3, NIGHT.mid, sway * u * 0.3);
		crane(ink, width * 0.05, tall * 0.3, ground, width * 0.16, u * 0.36, thin * 1.4, NIGHT.mid, -sway * u * 0.3);
	} else crane(ink, width * 0.36, tall * 0.2, ground, width * 0.42, u * 0.22, thin * 1.2, NIGHT.mid, sway * u * 0.2);
	heap(ink, -off, width + off, ground, tall * (wide ? 0.2 : 0.3), u * 1.15, 17, NIGHT.mid, null, line);

	// The mast that takes the blow, close enough to have rivets.
	const live = !air.still && since < 0.2;
	const w = wide ? u * 1.5 : u * 0.9;
	pylon(ink, mast.x, mast.y, ground, w, thin * (wide ? 3.4 : 2.6), INK.black);
	pylon(ink, mast.x, mast.y, ground, w, thin * (wide ? 1.9 : 1.4), live ? INK.white : near > 0.55 ? INK.quench : NIGHT.lit);
	diamond(ink, mast.x, mast.y, u * 0.24, u * 0.24, 0, live || near > 0.3 ? INK.frost : NIGHT.lit);
	if (near > 0.3 && !air.still) {
		// It has begun to crawl with it.
		const beat = Math.floor(air.time * 11);
		for (let i = 0; i < 3 + 5 * near; i++) {
			const y = mast.y + (ground - mast.y) * 0.6 * hash(i, beat);
			const x = mast.x + (hash(i, beat + 3) - 0.5) * w * 1.6;
			const r = u * (0.2 + 0.5 * near * hash(i, beat + 5));
			ink.at(x - r, y).at(x - r * 0.2, y - r * 0.6).at(x + r * 0.1, y + r * 0.3).at(x + r, y - r * 0.3).pen(thin * 1.3, INK.frost, false);
		}
	}
	heap(ink, -off, width + off, ground + 2, tall * (wide ? 0.13 : 0.2), u * 1.9, 29, NIGHT.near, NIGHT.lit, line);
	if (!wide) {
		// Under the ledge the heaps go on down.
		ink.box(-off, ground, width + off * 2, s.floor - ground, NIGHT.mid);
		for (let i = 0, y = ground + u; y < s.floor; i++, y += u * 2.4) heap(ink, -off, width + off, y + u * 2.4, u * 2.2, u * 1.7, 50 + i, i & 1 ? NIGHT.near : NIGHT.face, null, line);
	}

	// A lid of cloud. What is coming is seen in it first: twice, from inside.
	const glimmer = !air.still && (since < 0.09 || (near > 0.16 && near < 0.26) || (near > 0.6 && near < 0.72));
	const drift = air.still ? 0 : air.time * u * 0.12;
	const deep = wide ? tall * 0.1 : tall * 0.12;
	for (let layer = 0; layer < 2; layer++) {
		const step = u * (layer ? 3.2 : 4.4);
		const slide = (drift * (layer ? 1 : 0.5)) % (step * 2);
		const n = Math.ceil((width + off * 2) / step) + 5;
		// Sunk towards the mast as it gathers.
		const at = (i: number): [number, number] => {
			const k = i - Math.floor((drift * (layer ? 1 : 0.5)) / (step * 2)) * 2;
			const x = -off - step * 2 + i * step + slide;
			const pull = near * u * 1.5 * Math.max(0, 1 - Math.abs(x - mast.x) / (u * 9));
			return [x, deep * (layer ? 0.75 : 1.35) * ((k & 1 ? 0.62 : 1) + 0.4 * hash(k, 80 + layer)) + pull];
		};
		for (let i = 0; i < n; i++) ink.at(at(i)[0], -off).at(...at(i));
		ink.fillStrip(layer ? NIGHT.cloud : glimmer ? INK.frost : NIGHT.belly);
		if (layer) for (let i = 0; i + 1 < n; i++) {
			const [ax, ay] = at(i);
			const [bx, by] = at(i + 1);
			ink.quad(ax, ay, bx, by, bx, by - u * 0.22, ax, ay - u * 0.22, glimmer ? NIGHT.moon : NIGHT.belly);
		}
		for (let i = 0; i < n; i++) ink.at(...at(i));
		ink.pen(line * 0.8, INK.black, false);
	}

	// Rain, in two sheets. The well and its columns are laid over it later.
	if (air.still) return;
	const count = [40, 90, 140][air.fine]! * (wide ? 1 : 0.6);
	for (let i = 0; i < count; i++) {
		const close = i % 3 === 0;
		const fall = close ? 1.9 : 1.25;
		const run = (air.time * fall * (0.85 + 0.3 * hash(i, 91)) + hash(i, 92)) % 1;
		const lap = Math.floor(air.time * fall * (0.85 + 0.3 * hash(i, 91)) + hash(i, 92));
		const long = u * (close ? 1.9 : 1.1);
		const y = run * (s.floor + long);
		const x = hash(i * 7 + lap, 93) * (width + u * 8) - y * 0.16;
		ink.at(x, y).at(x - long * 0.16, y + long).pen(close ? 2.6 : 1.6, close ? NIGHT.rain : NIGHT.lit, false);
	}
	for (let i = 0; i < count / 4; i++) {
		// Where it lands.
		const clock = air.time * 3 + hash(i, 95);
		const t = clock % 1;
		const x = hash(i, Math.floor(clock) + 7) * width;
		const y = !wide && i & 1 ? ground : s.floor;
		for (const side of [-1, 1]) diamond(ink, x + side * t * u * 0.45, y - Math.sin(t * Math.PI) * u * 0.34, u * 0.09 * (1 - t), u * 0.05, 0.6 * side, NIGHT.moon);
	}
}

// --- 2. The deep forge: the hall in forge.ts, and what runs through it. ---

function fall(ink: Ink, x: number, top: number, foot: number, w: number, seed: number, air: Air): void {
	const long = foot - top;
	if (long < 4) return;
	const run = air.still ? 0 : air.time * 2.4;
	const n = Math.max(4, Math.round(long / (w * 0.9)));
	for (let layer = 0; layer < 3; layer++) {
		const half = w * [0.62, 0.42, 0.2][layer]!;
		for (let i = 0; i <= n; i++) {
			// Notches that go down with the metal.
			const k = i - run;
			const cell = Math.floor(k);
			const y = top + ((i - (k - cell) + 1) / n) * long;
			const yy = clamp(y, top, foot);
			const l = half * (0.72 + 0.56 * hash(cell & 255, seed + layer));
			const r = half * (0.72 + 0.56 * hash(cell & 255, seed + layer + 9));
			ink.at(x - l, yy).at(x + r, yy);
		}
		ink.fillStrip([INK.ember, INK.flame, INK.straw][layer]!);
	}
	for (let i = 0; i < 3; i++) {
		const t = air.still ? hash(i, seed) : (air.time * 0.85 + i / 3) % 1;
		diamond(ink, x + (hash(i, seed) - 0.5) * w * 0.3, top + long * t * t, w * 0.5, w * 0.09, Math.PI / 2, INK.white);
	}
	fire(ink, x - w * 1.3, x + w * 1.3, foot + 2, w * 1.5, w * 0.42, seed + 60, air.still ? 0 : air.time, 4);
}

// The lip it runs over.
function spout(ink: Ink, x: number, y: number, w: number, line: number): void {
	for (let pass = 0; pass < 2; pass++) {
		ink.at(x - w * 1.25, y - w * 0.9).at(x + w * 1.25, y - w * 0.9).at(x + w * 0.8, y + w * 0.25).at(x - w * 0.8, y + w * 0.25);
		if (pass) ink.pen(line);
		else ink.fill(INK.iron);
	}
	ink.quad(x - w * 1.25, y - w * 0.9, x + w * 1.25, y - w * 0.9, x + w * 1.14, y - w * 0.62, x - w * 1.14, y - w * 0.62, INK.edge);
	ink.quad(x - w * 0.72, y + w * 0.02, x + w * 0.72, y + w * 0.02, x + w * 0.62, y + w * 0.27, x - w * 0.62, y + w * 0.27, INK.straw);
}

// A pot of it. `tilt` 0..1 is upright to pouring, to the left.
export function ladle(ink: Ink, x: number, y: number, size: number, tilt: number, hot: number, line: number): void {
	const lean = -tilt * 1.35;
	const shape = (pass: number, k: number) => {
		ink.frame(x, y, size * k, size * k, lean);
		ink.at(-1, -0.72).at(0.92, -0.72).at(0.72, 0.62).at(0.42, 0.9).at(-0.42, 0.9).at(-0.72, 0.62);
		if (pass) ink.pen(line * 2);
		else ink.fill(INK.iron);
	};
	shape(1, 1);
	shape(0, 1);
	ink.at(0.2, -0.72).at(0.92, -0.72).at(0.72, 0.62).at(0.42, 0.9).at(0.1, 0.9).fill(INK.shade);
	ink.at(-1, -0.72).at(-0.72, -0.72).at(-0.5, 0.75).at(-0.72, 0.62).fill(INK.edge);
	ink.box(-0.92, -0.16, 1.76, 0.26, INK.soot7);
	// The rim, and what shows over it.
	ink.at(-1.2, -0.98).at(1.02, -0.92).at(0.98, -0.66).at(-1.02, -0.66).fill(INK.black);
	ink.at(-1.1, -0.92).at(0.94, -0.86).at(0.92, -0.74).at(-0.98, -0.74).fill(hot > 0.66 ? INK.white : hot > 0.3 ? INK.straw : INK.flame);
	if (hot > 0.3) ink.at(-0.6, 0.2).at(-0.44, 0.16).at(-0.3, 0.5).at(-0.4, 0.58).fill(INK.ember).at(0.1, 0.18).at(0.24, 0.18).at(0.16, 0.66).at(0.08, 0.5).fill(INK.ember);
	ink.home();
	for (const side of [-1, 1]) octagon(ink, x + side * size * 0.98, y, size * 0.17, INK.black);
	for (const side of [-1, 1]) octagon(ink, x + side * size * 0.98, y, size * 0.1, INK.ash);
}

// How far over it is, seconds after the event: over at once, and slowly back.
export const POUR = 1.05;
export const tipped = (since: number) => slam(since * 9) * (1 - clamp((since - 0.66) / 0.36));

function deep(ink: Ink, s: Site, air: Air): void {
	const { width, u, line, foe, floor, ground, wide, ladle: pot } = s;
	const { since } = air.trap;
	const near = omen(air.trap);
	if (wide) {
		fall(ink, foe.x + foe.w * 0.1, foe.y + foe.h * 0.16, floor, u * 1.25, 11, air);
		spout(ink, foe.x + foe.w * 0.1, foe.y + foe.h * 0.16, u * 1.25, line);
		fall(ink, width * 0.012, floor * 0.42, floor, u * 1.1, 23, air);
		spout(ink, width * 0.012, floor * 0.42, u * 1.1, line);
	} else {
		fall(ink, foe.x + foe.w * 0.02, foe.h * 0.3, ground, u * 0.8, 11, air);
		spout(ink, foe.x + foe.w * 0.02, foe.h * 0.3, u * 0.8, line);
		fall(ink, width - u * 0.4, foe.h * 0.36, ground, u * 0.7, 37, air);
		fall(ink, width - u * 1.9, ground + u * 2, floor, u * 1.15, 23, air);
	}
	// The rail, and the pot on it.
	const rail = wide ? u * 1.5 : u * 0.35;
	ink.box(-80, rail, width + 160, u * 0.34, INK.edge);
	ink.at(-80, rail + u * 0.34).at(width + 80, rail + u * 0.34).pen(line, INK.black, false);
	const back = clamp((since - POUR) / 1.4);
	const gone = Math.max(1 - back * back * (3 - 2 * back), near * near * (3 - 2 * near));
	const x = pot.rest + (pot.x - pot.rest) * (since < POUR ? 1 : gone);
	const swing = air.still ? 0 : Math.sin(air.time * 1.3) * pot.size * 0.05 * (1 - near) + Math.sin(air.time * 31) * near * pot.size * 0.03;
	ink.box(x - pot.size * 1.2, rail - u * 0.12, pot.size * 2.4, u * 0.6, INK.iron);
	for (const side of [-1, 1]) chain(ink, x + swing + side * pot.size * 0.98, rail + u * 0.4, pot.y - pot.size * 0.05, pot.size * 0.3, INK.edge);
	if (since < POUR) return; // It is in front, pouring.
	ladle(ink, x + swing, pot.y, pot.size, near * 0.16, near, line);
}

// --- 3. The white heart. ---

// Slow, and in two: the second beat is the lesser.
function beat(time: number): number {
	const t = (time % 1.9) / 1.9;
	const one = Math.max(0, 1 - Math.abs(t - 0.06) / 0.06);
	const two = Math.max(0, 1 - Math.abs(t - 0.24) / 0.07);
	return one + two * 0.55;
}

// The muscle and not the card: a blunt head, and the point off to one side.
const HEART = [-1, -0.3, -0.88, -0.68, -0.5, -0.86, -0.1, -0.74, 0.24, -0.8, 0.62, -0.7, 0.92, -0.42, 1, 0.04, 0.8, 0.5, 0.3, 1.04, -0.52, 0.62];
const FACETS = [PALE.muscle, INK.ember, INK.ember, PALE.muscle, INK.ember, INK.ember, PALE.muscle, PALE.dark, PALE.dark, INK.blood, INK.blood];

function pump(ink: Ink, s: Site, air: Air): void {
	const { x, y, r } = s.heart;
	const { line } = s;
	const { since } = air.trap;
	const near = omen(air.trap);
	// It draws itself up, and does not beat again until it does.
	let k = 1 + 0.035 * (air.still ? 0 : beat(air.time)) * (1 - near) + 0.2 * near * near;
	if (!air.still && since < 0.9) k = since < 0.07 ? 1.2 - (since / 0.07) * 0.42 : 0.78 + 0.22 * slam((since - 0.07) * 3.4);
	const white = near > 0.62 || since < 0.3;
	// Pipes first, up into the dark.
	for (const [px, lean, w] of [[-0.42, -0.35, 0.17], [0.02, 0.12, 0.22], [0.5, 0.5, 0.15]] as const) {
		const [bx, by] = [x + px * r * k, y - r * 0.42 * k];
		const [tx, ty] = [x + (px + lean) * r, y - r * 1.55];
		const half = w * r;
		for (let pass = 0; pass < 2; pass++) {
			ink.at(bx - half, by).at(tx - half * 0.8, ty).at(tx + half * 0.8, ty).at(bx + half, by);
			if (pass) ink.pen(line * 1.4);
			else ink.fill(PALE.bone);
		}
		ink.quad(bx - half, by, tx - half * 0.8, ty, tx - half * 0.35, ty, bx - half * 0.5, by, INK.edge);
	}
	const n = HEART.length / 2;
	const at = (i: number): [number, number] => [x + HEART[(i % n) * 2]! * r * k, y + HEART[(i % n) * 2 + 1]! * r * k];
	const mid: [number, number] = [x - r * 0.04 * k, y + r * 0.04 * k];
	for (let i = 0; i < n; i++) ink.at(...at(i));
	ink.pen(line * 3);
	for (let i = 0; i < n; i++) ink.wedge(...mid, ...at(i), ...at(i + 1), FACETS[i]!);
	// The creases, open wider the fuller it is.
	const open = line * (0.9 + 2.6 * near + (since < 0.3 ? 2 : 0));
	for (const i of [1, 3, 5, 7, 9, 10]) {
		const [ex, ey] = at(i);
		const jog: [number, number] = [mid[0] + (ex - mid[0]) * 0.5 + (hash(i, 7) - 0.5) * r * 0.16, mid[1] + (ey - mid[1]) * 0.5 + (hash(i, 8) - 0.5) * r * 0.16];
		ink.at(...mid).at(...jog).at(mid[0] + (ex - mid[0]) * 0.86, mid[1] + (ey - mid[1]) * 0.86).pen(open, white ? INK.white : INK.flame, false);
	}
	octagon(ink, ...mid, r * (0.1 + 0.12 * near) * k, white ? INK.white : INK.straw);
	// Somebody forged it: two straps hold it shut, and they are strained.
	const on = (px: number, py: number): [number, number] => [x + px * r * k, y + py * r * k];
	for (const [ax, ay, bx, by, cx, cy] of [[-0.99, -0.36, -0.1, -0.24, 0.98, -0.12], [-0.74, 0.3, 0.06, 0.52, 0.72, 0.58]] as const) {
		const w = 0.075;
		for (let pass = 0; pass < 2; pass++) {
			ink.at(...on(ax, ay - w)).at(...on(bx, by - w)).at(...on(cx, cy - w)).at(...on(cx, cy + w)).at(...on(bx, by + w)).at(...on(ax, ay + w));
			if (pass) ink.pen(line * 1.3);
			else ink.fillFrom(...on(bx, by), INK.iron);
		}
		ink.at(...on(ax, ay - w)).at(...on(ax, ay - w * 0.3)).at(...on(bx, by - w)).at(...on(bx, by - w * 0.3)).at(...on(cx, cy - w)).at(...on(cx, cy - w * 0.3)).fillStrip(INK.edge);
		for (const t of [0.12, 0.42, 0.58, 0.88]) {
			const [px, py] = t < 0.5 ? [ax + (bx - ax) * t * 2, ay + (by - ay) * t * 2] : [bx + (cx - bx) * (t * 2 - 1), by + (cy - by) * (t * 2 - 1)];
			octagon(ink, ...on(px, py + w * 0.3), r * 0.026, INK.black);
		}
	}
}

// One bone, from the spine round to the floor: thick at the bend.
function rib(ink: Ink, cx: number, top: number, foot: number, reach: number, thick: number, line: number, face: number, lit: number | null): void {
	const h = foot - top;
	const way = [[0, 0.03], [0.5, 0], [0.9, 0.2], [1, 0.5], [0.86, 0.82], [0.62, 1]] as const;
	const fat = [0.7, 1, 1.15, 1, 0.8, 0.45];
	const dir = Math.sign(reach);
	const pts = way.map(([x, y], i) => {
		const [ax, ay] = way[Math.max(0, i - 1)]!;
		const [bx, by] = way[Math.min(way.length - 1, i + 1)]!;
		const [dx, dy] = [(bx - ax) * reach, (by - ay) * h];
		const long = Math.hypot(dx, dy) || 1;
		const w = thick * fat[i]!;
		return { x: cx + x * reach, y: top + y * h, nx: (-dy / long) * w * dir, ny: (dx / long) * w * dir };
	});
	for (const p of pts) ink.at(p.x + p.nx, p.y + p.ny).at(p.x - p.nx, p.y - p.ny);
	ink.fillStrip(face);
	if (lit !== null) {
		// The face turned to the heart.
		for (const p of pts) ink.at(p.x + p.nx, p.y + p.ny).at(p.x + p.nx * 0.5, p.y + p.ny * 0.5);
		ink.fillStrip(lit);
	}
	for (const side of [-1, 1]) {
		for (const p of pts) ink.at(p.x + p.nx * side, p.y + p.ny * side);
		ink.pen(line, INK.black, false);
	}
}

function chest(ink: Ink, s: Site, air: Air): void {
	const { width, height, u, line, ground, floor, wide, heart } = s;
	const off = 80;
	const { x, y, r } = heart;
	const near = omen(air.trap);
	const pulse = air.still ? 0 : beat(air.time) * (1 - near) * 0.03 + near * 0.12;
	ink.box(-off, -off, width + off * 2, height + off * 2, PALE.rim);
	octagon(ink, x, y, r * (4.6 + pulse * 3), PALE.outer);
	octagon(ink, x, y, r * (3 + pulse * 3), PALE.mid);
	octagon(ink, x, y, r * (2.1 + pulse * 3), PALE.inner);
	octagon(ink, x, y, r * (1.5 + pulse * 4), PALE.core);
	const top = wide ? -u : -u * 0.6;
	const foot = wide ? floor : ground;
	// The far side of the cage, thin in the glare, then the heart, then the near.
	for (const [i, k] of [2.5, 1.95].entries()) for (const side of [-1, 1]) rib(ink, x, top + u * (0.8 + i * 1.3), foot, side * r * k, u * (wide ? 0.32 : 0.2), line * 0.6, PALE.far, null);
	pump(ink, s, air);
	const reach = wide ? [1.16, 1.75, 2.6, 3.6, 4.8] : [1.12, 1.6, 2.3, 3.1];
	for (const k of [...reach].reverse()) for (const side of [-1, 1]) rib(ink, x, top - u * 0.2 * k, foot + u * 0.4, side * r * k, u * (wide ? 0.62 : 0.4) * (0.8 + k * 0.12), line, INK.soot8, INK.edge);
	// The spine they hang from.
	const deep = wide ? u * 1.35 : u * 0.5;
	ink.box(-off, -off, width + off * 2, off + deep, INK.soot8);
	ink.box(-off, deep - u * 0.24, width + off * 2, u * 0.24, INK.straw);
	ink.at(-off, deep).at(width + off, deep).pen(line, INK.black, false);
	for (let i = -1, step = u * 3.6; i * step < width + off; i++) {
		// A joint: a block, and the spur under it.
		const bx = i * step + step * 0.3 * hash(i, 61);
		const long = deep * (0.5 + 0.7 * hash(i, 62));
		for (let pass = 0; pass < 2; pass++) {
			ink.at(bx, -off).at(bx + step * 0.62, -off).at(bx + step * 0.62, deep * 1.12).at(bx + step * 0.4, deep * 1.12 + long).at(bx + step * 0.12, deep * 1.12);
			if (pass) ink.pen(line);
			else ink.fill(PALE.bone);
		}
		ink.quad(bx + step * 0.12, deep * 1.12, bx + step * 0.24, deep * 1.12, bx + step * 0.36, deep * 1.12 + long * 0.7, bx + step * 0.4, deep * 1.12 + long, INK.edge);
	}
	if (!wide) {
		// Under the ledge there is only bone, and the light through its joints.
		ink.box(-off, ground, width + off * 2, floor - ground, PALE.outer);
		for (let yy = ground + u * 0.4; yy < floor; yy += u * 5) {
			for (let pass = 0; pass < 2; pass++) {
				ink.at(-off, yy + u).at(width + off, yy - u * 0.6).at(width + off, yy + u * 3.8).at(-off, yy + u * 4.6);
				if (pass) ink.pen(line);
				else ink.fill(INK.soot8);
			}
			ink.quad(-off, yy + u, width + off, yy - u * 0.6, width + off, yy, -off, yy + u * 1.4, PALE.bone);
		}
	}
	// Ash. It goes up and hangs.
	const count = air.still ? 14 : [14, 26, 40][air.fine]!;
	for (let i = 0; i < count; i++) {
		const own = hash(i, 71);
		const clock = air.still ? own : air.time * (0.03 + 0.05 * hash(i, 72)) + own;
		const t = clock % 1;
		const px = (hash(i, 73) + (air.still ? 0 : Math.sin(air.time * (0.3 + own) + i) * 0.02)) * width;
		const size = u * (0.09 + 0.17 * hash(i, 74)) * Math.min(1, t * 8, (1 - t) * 8);
		diamond(ink, px, floor * (1 - t), size, size * 0.55, own * 6 + (air.still ? 0 : air.time * (own - 0.5) * 1.6), i % 3 ? PALE.ash : INK.ash);
	}
}

// The far wall of a place, and everything between it and the floor.
export const WALLS: Record<Exclude<Place, 0>, (ink: Ink, site: Site, air: Air) => void> = { 1: yard, 2: deep, 3: chest };
