import { type Arm, arrival, strandGap, strands } from './arsenal';
import { INK, type Ink } from './ink';
import { clamp, diamond, flame, hash, slam, star } from './shapes';
import type { Rect } from './types';

// What the weapons throw in place of the fireballs. All of it is laid down
// behind the cells, the page and the foe; the part of it that is in front of
// a foe is an effect of its own, below, on the canvas that lies over the page.

export interface Blow {
	arm: Arm;
	tier: number;
	foe: number;
	weak: boolean;
	eaten: boolean; // By a shield, all of it.
	spin: number;
	combo: number;
	x: number; // Where it leaves the well.
	y: number;
	at: Rect; // The foe.
	cell: number;
	seed: number;
	spread: number; // How wide the well is, for the strands that start beside the first.
}
interface Flying extends Blow {
	age: number;
	due: number;
	landed: number; // Strands of it down; one is all there is of anything but a chain.
	tx: number;
	ty: number;
	way: number; // The way it was thrown...
	angle: number; // ...and the way it lies now.
	long: number;
}

const FIRE = [INK.ember, INK.flame, INK.straw, INK.white] as const;
const RUN = 0.1; // Seconds a needle's tail takes to follow its point.
const LASH = 0.17; // Seconds a chain takes to be pulled home.
const CUT = 0.12; // Seconds the end of a stream takes to get there.
const holdOf = (spin: number) => (spin ? 0.2 : 0.12);
const gripOf = (combo: number) => (combo > 0 ? 0.16 : 0.05);
const burnOf = (tier: number) => 0.2 + 0.04 * tier;
const needleWide = (tier: number, spin: number, cell: number) => (4.6 + 1.3 * tier) * [1, 1.65, 2][spin]! * Math.max(0.8, cell / 27);
const linkLong = (tier: number, combo: number, cell: number) => (combo > 0 ? 10.5 + 1.4 * tier : 8.5) * Math.max(0.85, cell / 27);

// A foe is thrown by what hits it, and whatever is in it or round it goes with
// it. Near enough to battle/posture.ts: the page does not tell us where it is.
const GIVES = [0.075, 0.18, 0.33, 0.5] as const;
function give(at: Rect, tier: number, angle: number, s: number): [number, number] {
	if (s <= 0) return [0, 0];
	const far = GIVES[tier]! * Math.exp(-6.5 * s) * (Math.cos(8.8 * s) + 1.4 * Math.sin(8.8 * s));
	// Beside the well it is thrown away from it; over the well, up and back.
	return Math.cos(angle) > 0.7 ? [at.w * far, 0] : [at.w * far * 0.6, -at.h * far * 0.28];
}

export class Arms {
	private live: Flying[] = [];
	still = false; // Reduced motion: it arrives, and nothing about it spins or licks.
	fine = 1; // How much of what is only for show there is to be, 0..1.
	onLand: (blow: Blow, angle: number, x: number, y: number) => void = () => {};
	// The strands after the first: `strand` counts from 1.
	onLash: (blow: Blow, strand: number, angle: number, x: number, y: number) => void = () => {};

	swing(blow: Blow): void {
		const tx = blow.at.x + blow.at.w / 2;
		const ty = blow.at.y + blow.at.h / 2;
		const angle = Math.atan2(ty - blow.y, tx - blow.x);
		this.live.push({
			...blow, age: 0, due: arrival(blow.tier), landed: 0, tx, ty,
			way: angle, angle, long: Math.max(1, Math.hypot(tx - blow.x, ty - blow.y)),
		});
	}

	throw(dt: number, ink: Ink): void {
		if (!this.live.length) return;
		for (const one of this.live) {
			one.age += dt;
			if (one.landed === 0 && one.age >= one.due) {
				one.landed = 1;
				this.onLand(one, one.way, one.tx, one.ty);
			}
			if (one.arm === 'chain' && !one.eaten) {
				while (one.landed && one.landed < strands(one.combo) && one.age >= one.due + one.landed * strandGap(one.combo)) this.onLash(one, one.landed++, one.way, one.tx, one.ty);
			}
			if (one.landed && !one.eaten && !this.still) {
				const [dx, dy] = give(one.at, one.tier, one.way, one.age - one.due);
				one.tx = one.at.x + one.at.w / 2 + dx;
				one.ty = one.at.y + one.at.h / 2 + dy;
				one.angle = Math.atan2(one.ty - one.y, one.tx - one.x);
				one.long = Math.max(1, Math.hypot(one.tx - one.x, one.ty - one.y));
			}
			if (one.arm === 'awl') awl(ink, one, this.still);
			else if (one.arm === 'chain') chains(ink, one, this.still, this.fine);
			else torch(ink, one, this.still, this.fine);
		}
		this.live = this.live.filter((one) => one.age < one.due + 0.8);
	}

	clear(): void {
		this.live = [];
	}
}

// --- The awl. ------------------------------------------------------------------

// The part of a needle between `from` and `to` of its line, thickest a little
// behind the point. Both canvases cut their piece from the same one.
function needle(ink: Ink, x: number, y: number, angle: number, tail: number, tip: number, wide: number, from: number, to: number, turn: number): void {
	const long = tip - tail;
	if (long < 2) return;
	const nose = Math.min(long * 0.5, wide * 9);
	const thick = (d: number) => (d > tip - nose ? (tip - d) / nose : 0.3 + (0.7 * (d - tail)) / Math.max(1, long - nose)) * wide;
	const [a, b] = [Math.max(from, tail), Math.min(to, tip)];
	if (b <= a) return;
	const shoulder = clamp(tip - nose, a, b);
	ink.frame(x, y, 1, 1, angle);
	const cut = a > tail ? 0 : 1; // Where the other canvas goes on with it there is no end to draw.
	const half = (up: number, down: number, color: number, more = 0) => {
		ink.at(a - more * cut, up * (thick(a) + more)).at(shoulder, up * (thick(shoulder) + more)).at(b + (b === tip ? more * 3 : 0), up * (thick(b) + (b === tip ? 0 : more)))
			.at(b + (b === tip ? more * 3 : 0), down * (thick(b) + (b === tip ? 0 : more))).at(shoulder, down * (thick(shoulder) + more)).at(a - more * cut, down * (thick(a) + more)).fill(color);
	};
	half(-1, 1, INK.black, Math.max(1.6, wide * 0.34));
	half(-1, 1, INK.ash);
	half(-1, 0.1, INK.white);
	if (turn >= 0) {
		// Flutes, running up it as it turns.
		const pitch = wide * 3.4;
		for (let d = a - (a % pitch) + ((turn * pitch) % pitch) - pitch; d < b; d += pitch) {
			const [d0, d1] = [d, d + pitch * 0.9];
			if (d0 < a || d1 > b) continue;
			ink.at(d0, -thick(d0)).at(d0 + pitch * 0.3, -thick(d0 + pitch * 0.3)).at(d1, thick(d1)).at(d1 - pitch * 0.3, thick(d1 - pitch * 0.3)).fill(INK.shade);
		}
	}
	ink.home();
}

// Where the ends of it are: drawn back, let go, through, and gone after itself.
function reach(age: number, due: number, long: number, past: number, cell: number, hold: number): [number, number] {
	const p = age / due;
	const s = age - due;
	if (p < 0.7) {
		const k = p / 0.7;
		return [-cell * 0.9 * k, cell * (0.4 + 2.2 * k)];
	}
	if (s < 0) {
		const k = (p - 0.7) / 0.3;
		return [-cell * 0.9 * (1 - k), cell * 2.6 + (long - cell * 2.6) * k * (0.35 + 0.65 * k)];
	}
	const run = clamp((s - hold) / RUN);
	const end = long + past;
	return [end * run * run, long + past * slam(s / 0.06)];
}

function awl(ink: Ink, f: Flying, still: boolean): void {
	const { x, y, angle, long, cell, tier, spin, seed } = f;
	const wide = needleWide(tier, spin, cell);
	const big = Math.max(f.at.w, f.at.h);
	const s = f.age - f.due;
	const hold = holdOf(spin);
	const c = Math.cos(angle);
	const n = Math.sin(angle);
	const on = (d: number, off: number): [number, number] => [x + c * d - n * off, y + n * d + c * off];
	if (f.eaten && s >= 0) {
		// It stops at the shield, and comes apart backwards in three.
		const k = clamp(s / 0.3);
		if (k >= 1) return;
		for (let i = 0; i < 3; i++) {
			const each = long * 0.16 * (1 - k);
			const [px, py] = on(long - big * 0.45 - (i + 0.6) * long * 0.17 - k * long * 0.12, (i - 1) * k * cell * 2.4 + (hash(i, seed) - 0.5) * cell * k);
			needle(ink, px, py, angle + (hash(i, seed + 3) - 0.5) * k * 3, -each / 2, each / 2, wide * (1 - k), -each, each, -1);
		}
		return;
	}
	const past = big * (spin ? 0.95 : 0.8);
	const [tail, tip] = reach(f.age, f.due, f.eaten ? long - big * 0.45 : long, past, cell, hold);
	const shot = f.age / f.due >= 0.7;
	if (shot && tip - tail > cell) {
		// The air it tears: one long blade of heat down each side.
		const hot = s < 0 ? 1 : 1 - clamp(s / 0.13);
		if (hot > 0) {
			for (let layer = 0; layer < 2; layer++) {
				const fat = wide * (layer ? 1.9 : 3) * hot;
				const from = tip - (tip - tail) * (layer ? 0.6 : 0.85);
				ink.at(...on(from, 0)).at(...on(tip - wide * 8, -fat)).at(...on(tip, 0)).at(...on(tip - wide * 8, fat)).fill(FIRE[layer]!);
			}
		}
	}
	const turn = spin ? (still ? 0.3 : f.age * 11) : -1;
	const curl = spin && shot ? 1 - clamp((s - hold * 0.6) / 0.24) : 0;
	const coil = (front: boolean) => {
		// What the turning throws off: two ribbons round the shaft.
		const step = wide * 1.7;
		const amp = wide * (2 + 0.5 * spin) * (s > 0 ? 1 + s * 2.4 : 1);
		const phase = still ? 0 : f.age * 34;
		const begin = Math.max(tail, tip - cell * 17);
		for (let i = 0, d = begin; d < tip - wide * 4; i++, d += step) {
			for (const way of [0, Math.PI]) {
				const a0 = d / (wide * 3.4) - phase + way;
				const a1 = (d + step) / (wide * 3.4) - phase + way;
				if (Math.cos((a0 + a1) / 2) > 0 !== front) continue;
				const thick = wide * (front ? 0.62 : 0.4) * curl * clamp((d - begin) / (cell * 5));
				if (thick < 0.6) continue;
				ink.at(...on(d, Math.sin(a0) * amp)).at(...on(d + step * 1.06, Math.sin(a1) * amp)).pen(thick * 2, front ? INK.flame : INK.ember, false);
				if (front) ink.at(...on(d, Math.sin(a0) * amp)).at(...on(d + step * 1.06, Math.sin(a1) * amp)).pen(thick * 0.9, INK.straw, false);
			}
		}
	};
	if (curl > 0) coil(false);
	needle(ink, x, y, angle, tail, tip, wide * (s > 0 ? 1 - 0.5 * clamp((s - hold) / RUN) : 1), tail, tip, turn);
	if (curl > 0) coil(true);
	const gone = clamp((s - hold - RUN * 0.5) / (spin ? 0.34 : 0.14));
	if (s > hold + RUN * 0.5 && gone < 1) {
		// The line it took, still hanging there after it.
		const lines = spin ? 3 : 1;
		for (let i = 0; i < lines; i++) {
			const off = (i - (lines - 1) / 2) * wide * 2.1 * (1 + gone);
			const from = long * (0.42 + 0.2 * hash(i, seed) + 0.3 * gone);
			const to = long + past * (0.7 + 0.3 * hash(i, seed + 4));
			const [ax, ay] = on((from + to) / 2, off);
			diamond(ink, ax, ay, (to - from) / 2, wide * (spin ? 0.6 : 0.34) * (1 - gone), angle, i === 1 || !spin ? INK.straw : INK.ember);
		}
	}
}

// --- The chain. ----------------------------------------------------------------

const RING = [-1, -0.34, -0.62, -0.72, 0.62, -0.72, 1, -0.34, 1, 0.34, 0.62, 0.72, -0.62, 0.72, -1, 0.34];
// Links along a line of points, every other one seen from the edge. `hot`: how
// many at the far end are still glowing from the throw.
const line = new Float32Array(400);
let dots = 0;
const dot = (x: number, y: number) => {
	if (dots >= 200) return;
	line[dots * 2] = x;
	line[dots * 2 + 1] = y;
	dots++;
};
function links(ink: Ink, unit: number, hot: number): [number, number, number] {
	const pitch = unit * 1.55;
	let whole = 0;
	for (let i = 1; i < dots; i++) whole += Math.hypot(line[i * 2]! - line[i * 2 - 2]!, line[i * 2 + 1]! - line[i * 2 - 1]!);
	const count = Math.floor(whole / pitch);
	let i = 1;
	let done = 0;
	let end: [number, number, number] = [line[0]!, line[1]!, 0];
	const draw = (k: number, x: number, y: number, a: number) => {
		const left = count - k;
		const lit = left < hot ? (left < hot * 0.34 ? INK.straw : left < hot * 0.67 ? INK.flame : INK.ember) : INK.pale;
		if (k & 1) {
			ink.frame(x, y, unit * 1.12, unit * 0.4, a).at(-1, -1).at(1, -1).at(1, 1).at(-1, 1).fill(INK.black);
			ink.frame(x, y, unit * 0.98, unit * 0.18, a).at(-1, -1).at(1, -1).at(1, 1).at(-1, 1).fill(lit);
			return;
		}
		ink.frame(x, y, unit * 1.2, unit * 1.12, a).trace(RING).fill(INK.black);
		ink.frame(x, y, unit, unit * 0.86, a).trace(RING).fill(lit);
		// The side of it away from the light.
		ink.at(-0.62, 0.72).at(0.62, 0.72).at(1, 0.34).at(1, 0.1).at(-1, 0.1).at(-1, 0.34).fill(left < hot ? INK.ember : INK.edge);
		ink.frame(x, y, unit * 0.5, unit * 0.3, a).trace(RING).fill(INK.black);
	};
	for (let k = 0; k <= count; k++) {
		const want = k * pitch;
		for (; i < dots; i++) {
			const [x0, y0, x1, y1] = [line[i * 2 - 2]!, line[i * 2 - 1]!, line[i * 2]!, line[i * 2 + 1]!];
			const each = Math.hypot(x1 - x0, y1 - y0);
			if (done + each < want) {
				done += each;
				continue;
			}
			const u = each ? (want - done) / each : 0;
			const a = Math.atan2(y1 - y0, x1 - x0);
			end = [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, a];
			draw(k, ...end);
			break;
		}
	}
	ink.home();
	return end;
}
// What is at the end of it: a hooked blade, iron on its back and hot in its edge.
function hook(ink: Ink, x: number, y: number, unit: number, turn: number): void {
	ink.frame(x, y, unit * 2.5, unit * 2.5, turn).at(-0.7, -0.42).at(0.3, -0.78).at(1.5, 0).at(0.3, 0.78).at(-0.7, 0.42).fill(INK.black);
	ink.at(-0.5, -0.25).at(0.24, -0.52).at(1.18, 0).at(-0.5, 0).fill(INK.white);
	ink.at(-0.5, 0.25).at(0.24, 0.52).at(1.18, 0).at(-0.5, 0).fill(INK.flame).home();
}

// The way one strand is wound round a foe, by the angle along it.
interface Wind {
	x: number;
	y: number;
	rx: number;
	ry: number;
	tilt: number;
	from: number;
	way: number;
	turns: number; // Radians.
}
const LEVEL = [-0.02, 0.14, -0.14, 0.02, 0.2];
function wind(at: Rect, angle: number, strand: number, combo: number): Wind {
	const way = strand & 1 ? -1 : 1;
	return {
		x: at.x + at.w / 2, y: at.y + at.h * (0.5 + LEVEL[strand % 5]!), rx: at.w * (0.41 + 0.015 * strand), ry: at.h * 0.13, tilt: way * (0.24 + 0.05 * strand),
		// On at the side it comes from.
		from: Math.cos(angle) >= 0 ? Math.PI : 0, way: Math.cos(angle) >= 0 ? -1 : 1, turns: combo > 0 ? Math.PI * 1.9 : Math.PI * 0.8,
	};
}
const round = (w: Wind, a: number, tight: number): [number, number] => {
	const px = Math.cos(a) * w.rx * tight;
	const py = Math.sin(a) * w.ry;
	return [w.x + px * Math.cos(w.tilt) - py * Math.sin(w.tilt), w.y + px * Math.sin(w.tilt) + py * Math.cos(w.tilt)];
};
// How far round it is, `s` seconds after it got there.
function wound(s: number, combo: number): number {
	const grip = gripOf(combo);
	return Math.min(1, slam(s / 0.11)) * (1 - clamp((s - grip) / (LASH * 0.6)));
}
function coils(ink: Ink, w: Wind, s: number, combo: number, unit: number, front: boolean): void {
	const far = wound(s, combo) * w.turns;
	if (s < 0 || far <= 0.05) return;
	const tight = 1.12 - 0.14 * slam(s / 0.14);
	const steps = 22;
	dots = 0;
	let end = false;
	// Nearer than the foe while it is low on its ring: one run of it at a time.
	for (let i = 0; i <= steps; i++) {
		const a = w.from + w.way * far * (i / steps);
		if (Math.sin(a) > -0.02 === front) {
			dot(...round(w, a, tight));
			end = i === steps;
		} else if (dots) {
			if (dots > 1) links(ink, unit, 0);
			dots = 0;
		}
	}
	if (dots > 1) {
		const [x, y, a] = links(ink, unit, end ? 5 : 0);
		if (end) hook(ink, x, y, unit, a);
	}
}

function chains(ink: Ink, f: Flying, still: boolean, fine: number): void {
	const n = strands(f.combo);
	const gap = strandGap(f.combo);
	const unit = linkLong(f.tier, f.combo, f.cell);
	const at = { x: f.tx - f.at.w / 2, y: f.ty - f.at.h / 2, w: f.at.w, h: f.at.h };
	for (let i = 0; i < n; i++) {
		const due = f.due + i * gap;
		// The longer the run, the later it leaves: there no later all the same.
		const flight = f.due * (0.72 - 0.07 * (n - 1));
		const p = (f.age - due + flight) / flight;
		const s = f.age - due;
		if (p <= 0 || (f.eaten && i > 0)) continue;
		const grip = f.eaten ? 0 : gripOf(f.combo);
		const back = clamp((s - grip) / LASH);
		if (back >= 1) continue;
		const w = wind(at, f.way, i, f.combo);
		const x0 = i ? f.x + (hash(i, f.seed) - 0.5) * f.spread * 0.8 : f.x;
		const y0 = f.y;
		const [x2, y2] = f.eaten ? [f.tx - Math.cos(f.angle) * f.at.w * 0.45, f.ty - Math.sin(f.angle) * f.at.h * 0.45] : round(w, w.from, 1);
		const side = i & 1 ? 1 : -1;
		const bend = side * (0.2 + 0.09 * i) * (s > 0 ? 1 - 0.85 * slam(s / 0.1) : 1);
		const [dx, dy] = [x2 - x0, y2 - y0];
		const [mx, my] = [x0 + dx * 0.5 - dy * bend, y0 + dy * 0.5 + dx * bend];
		const go = p < 1 ? p * p * (0.4 + 0.6 * p) : 1 - back * back;
		const wave = still ? 0 : (p < 1 ? 1 - p * 0.55 : 0.5 * back) * Math.min(46, Math.hypot(dx, dy) * 0.1);
		const steps = 26;
		dots = 0;
		for (let j = 0; j <= steps; j++) {
			const t = (j / steps) * go;
			const u = 1 - t;
			const v = Math.sin(j * 0.62 - f.age * 38 + i) * wave * Math.sin((j / steps) * Math.PI);
			const long = Math.hypot(dx, dy) || 1;
			dot(u * u * x0 + 2 * u * t * mx + t * t * x2 - (dy / long) * v, u * u * y0 + 2 * u * t * my + t * t * y2 + (dx / long) * v);
		}
		if (p < 1 || back > 0) {
			// The crack of it: a blade of heat behind the end, down the same curve.
			for (let layer = 0; layer < 2; layer++) {
				const from = layer ? 15 : 9;
				for (let j = from; j < dots; j++) {
					const k = Math.min(dots - 1, j + 1);
					const a = Math.atan2(line[k * 2 + 1]! - line[k * 2 - 1]!, line[k * 2]! - line[k * 2 - 2]!);
					const thick = unit * (layer ? 1.1 : 2) * ((j - from) / (dots - 1 - from)) * (p < 1 ? 1 : 1 - back);
					ink.at(line[j * 2]! - Math.sin(a) * thick, line[j * 2 + 1]! + Math.cos(a) * thick).at(line[j * 2]! + Math.sin(a) * thick, line[j * 2 + 1]! - Math.cos(a) * thick);
				}
				ink.fillStrip(FIRE[layer]!);
			}
		}
		const [ex, ey, a] = links(ink, unit * (fine < 0.5 ? 1.25 : 1), p < 1 ? 9 : 0);
		if (p < 1 || back > 0 || f.eaten) hook(ink, ex, ey, unit, a);
		else coils(ink, w, s, f.combo, unit, false);
	}
}

// --- The torch. ----------------------------------------------------------------

const JET = [15, 22, 31, 42] as const; // Half as wide as it gets, by tier.

type Stream = Pick<Flying, 'x' | 'y' | 'tx' | 'ty' | 'long' | 'cell' | 'tier' | 'seed' | 'age' | 'due' | 'at' | 'eaten'>;
// `from`: only what is past there. The rest is on the other canvas.
function torch(ink: Ink, f: Stream, still: boolean, fine: number, from = 0): void {
	const { x, y, tx, ty, long, cell, tier, seed, age, due } = f;
	const s = age - due;
	const p = age / due;
	const out = clamp((s - burnOf(tier)) / CUT);
	if (out >= 1) return;
	const room = Math.max(0.72, cell / 27);
	const fat = Math.max(3, Math.min(JET[tier]! * room, Math.min(f.at.w, f.at.h) * 0.4));
	if (p < 0.36) {
		// It takes a breath first, down in the row.
		const k = p / 0.36;
		for (let layer = 0; layer < 3; layer++) flame(ink, x, y + cell * 0.5, fat * [1, 0.66, 0.36][layer]! * (0.4 + 0.6 * k), cell * [2.6, 1.8, 1][layer]! * k, seed + layer, still ? 0 : age * 2, FIRE[layer]!);
		return;
	}
	const k = clamp((p - 0.36) / 0.64);
	const stop = f.eaten ? 1 - (Math.min(f.at.w, f.at.h) * 0.42) / long : 1;
	const head = long * stop * k * (0.5 + 0.5 * k);
	const tail = long * out * out;
	// It rises a little on its way, as fire does.
	const lift = Math.min(long * 0.09, cell * 2.4);
	const [nx, ny] = [-(ty - y) / long, (tx - x) / long];
	const up = ny > 0 ? -1 : 1;
	const on = (d: number, off: number): [number, number] => {
		const u = d / long;
		const arch = off + up * lift * 4 * u * (1 - u);
		return [x + (tx - x) * u + nx * arch, y + (ty - y) * u + ny * arch];
	};
	const gap = Math.max(fat * (fine < 0.5 ? 1.25 : 0.8), long / 34);
	const flow = still ? 0 : age * 1500 * room;
	for (let layer = 0; layer < 4; layer++) {
		const wide = fat * [1, 0.7, 0.42, 0.18][layer]!;
		// The hotter it is the shorter: it goes out from the edges in.
		const start = tail + (head - tail) * 0.03 * layer * (out ? 4 : 1);
		const [a, b] = [Math.max(from, start), head - (k < 1 ? fat * 0.9 * layer : 0)];
		if (b - a < fat * 0.5) continue;
		const thick = (d: number) => wide * (0.34 + 0.66 * Math.min(1, d / (long * 0.7))) * clamp((d - start) / (fat * 1.6), out > 0 ? 0 : 0.6);
		const edge = (d: number, side: number) => {
			const tooth = Math.round((d - flow) / gap);
			return side * thick(d) * (tooth & 1 ? 1.28 : 0.7) * (0.82 + 0.36 * hash(tooth, seed + layer * 7 + side));
		};
		const first = Math.ceil((a - flow) / gap);
		const neck = b - (k < 1 ? fat * 1.5 : 0);
		ink.at(...on(a, -thick(a))).at(...on(a, thick(a)));
		for (let i = first; i * gap + flow < neck; i++) {
			const d = i * gap + flow;
			// The teeth lean the way it is going.
			ink.at(...on(d, edge(d, -1))).at(...on(Math.min(neck, d + gap * 0.35), edge(d, 1)));
		}
		if (k < 1) ink.at(...on(b, 0)).at(...on(b, 0));
		else ink.at(...on(b, -thick(b))).at(...on(b, thick(b)));
		ink.fillStrip(FIRE[layer]!);
	}
}

// --- In front of the foe. --------------------------------------------------------

export interface Front {
	x: number;
	y: number;
	w: number;
	h: number;
	age: number;
	span: number;
	seed: number;
	a: number; // The way it came.
	b: number; // Tier.
	c: number; // Spin, or strand and combo.
	d: number; // How big a cell is.
	e: number; // How far it had come.
}
// The middle of the foe as it is thrown, and the way there from where it came.
function riding(f: Front, still: boolean, late = 0): [number, number, number, number] {
	const [dx, dy] = still ? [0, 0] : give(f, f.b, f.a, f.age + late);
	const [mx, my] = [f.x + f.w / 2, f.y + f.h / 2];
	const [ox, oy] = [Math.cos(f.a) * f.e + dx, Math.sin(f.a) * f.e + dy];
	return [mx + dx, my + dy, Math.atan2(oy, ox), Math.hypot(ox, oy)];
}

// The needle as far as the hole it made, and the hole.
export function stab(ink: Ink, f: Front, still: boolean): void {
	const { age, b: tier, c: spin, seed } = f;
	const [cx, cy, angle, long] = riding(f, still);
	const big = Math.max(f.w, f.h);
	const wide = needleWide(tier, spin, f.d);
	const hold = holdOf(spin);
	const run = clamp((age - hold) / RUN);
	const t = age / f.span;
	const left = 1 - clamp((t - 0.55) / 0.45);
	const bite = wide * (spin ? 3 : 2.3) * slam(age / 0.05) * left;
	// Torn along the line, wider the way it went.
	for (let layer = 0; layer < 3; layer++) {
		const r = bite * [1.5, 1.05, 0.6][layer]!;
		ink.frame(cx, cy, r * 1.35, r * 0.8, angle);
		for (let i = 0; i < 12; i++) {
			const at = (i / 12) * Math.PI * 2;
			const d = i & 1 ? 0.5 : 0.75 + 0.45 * hash(i, seed);
			ink.at(Math.cos(at) * d, Math.sin(at) * d);
		}
		ink.fillFrom(0, 0, [INK.ember, INK.straw, INK.black][layer]!);
	}
	ink.home();
	// Its line is measured from the hole: the rest of it is under the page.
	const past = big * (spin ? 0.95 : 0.8);
	const tail = (long + past) * run * run;
	const fat = wide * (1 - 0.5 * run);
	const [ox, oy] = [cx - Math.cos(angle) * long, cy - Math.sin(angle) * long];
	if (tail < long) needle(ink, ox, oy, angle, tail, long + past * slam(age / 0.06), fat, long - Math.min(f.w, f.h) * 0.5, long + wide * 0.8, spin ? (still ? 0.3 : (arrival(tier) + age) * 11) : -1);
}
// The flash of it, drawn out along the way it went.
export function thrust(ink: Ink, f: Front, still: boolean): void {
	const t = f.age / f.span;
	const k = slam(t * 5) * (1 - clamp((t - 0.42) / 0.58));
	const r = Math.min(f.w, f.h) / 2;
	const n = 2 + Math.min(2, Math.round(f.b));
	const [cx, cy] = struck(f, still);
	for (let i = 0; i < n; i++) {
		const s = r * [1, 0.7, 0.44, 0.22][i]! * k;
		ink.frame(cx, cy, s * 1.9, s * 0.72, f.a);
		for (let q = 0; q < 8; q++) {
			const at = (q / 8) * Math.PI * 2;
			ink.at(Math.cos(at) * (q & 1 ? 0.3 : 1), Math.sin(at) * (q & 1 ? 0.3 : 1));
		}
		ink.fillFrom(0, 0, FIRE[i]!);
	}
	ink.home();
}
// The mark a flash is of goes with the body too. d, e: how big that is.
const struck = (f: Front, still: boolean): [number, number] => {
	const [dx, dy] = still ? [0, 0] : give({ x: 0, y: 0, w: f.d, h: f.e }, f.b, f.c, f.age);
	return [f.x + f.w / 2 + dx, f.y + f.h / 2 + dy];
};

// The near half of one strand. c: strand and combo in one.
export function coil(ink: Ink, f: Front, still: boolean): void {
	const strand = f.c % 10;
	const combo = Math.floor(f.c / 10);
	const [mx, my] = riding(f, still, strand * strandGap(combo));
	coils(ink, wind({ x: mx - f.w / 2, y: my - f.h / 2, w: f.w, h: f.h }, f.a, strand, combo), f.age, combo, linkLong(f.b, combo, f.d), true);
}
// The mark of a lash: one long cut across, the way it was wound.
export function lash(ink: Ink, f: Front, still: boolean): void {
	const t = f.age / f.span;
	const k = slam(t * 6);
	const thin = 1 - clamp((t - 0.3) / 0.7);
	const r = Math.min(f.w, f.h) / 2;
	const n = 2 + Math.min(2, Math.round(f.b));
	const [cx, cy] = struck(f, still);
	for (let i = 0; i < n; i++) {
		const s = [1, 0.8, 0.58, 0.36][i]!;
		ink.frame(cx, cy, r * 1.75 * s * k, r * 0.5 * s * thin, f.a);
		ink.at(-1, 0.55).at(-0.3, -0.5).at(0.35, -0.72).at(1, -0.1).at(0.34, 0.2).at(-0.24, 0.34).fillFrom(0, -0.1, FIRE[i]!);
	}
	ink.home();
	if (f.b >= 1.5) star(ink, cx, cy, r * 0.8 * k * thin, f.a + 0.5, INK.white, 4, 0.2);
}

// What a stream does against a body, and what stays on it afterwards.
export function scorch(ink: Ink, f: Front, still: boolean): void {
	const { age, b: tier, seed } = f;
	const [cx, cy, angle, long] = riding(f, still);
	const small = Math.min(f.w, f.h);
	const beat = still ? 0 : Math.floor(age * 14);
	const pour = 1 - clamp((age - burnOf(tier)) / CUT);
	// It has caught: licks up off the shoulders and the foot of it.
	const lit = slam((age - 0.04) / 0.16) * (1 - clamp((age - f.span * 0.55) / (f.span * 0.45)));
	const lick = (x: number, foot: number, wide: number, tall: number, own: number, color: number) => {
		// Cut to a point below as well: a flat foot in mid air is a sticker.
		ink.wedge(x - wide * 1.02, foot - 0.5, x + wide, foot - 0.5, x + (hash(own, seed) - 0.5) * wide, foot + Math.min(wide, tall * 0.4), color);
		flame(ink, x, foot, wide, tall, own, still ? 0 : age, color);
	};
	// One bank of it on the floor it stands on, and one crest where it was hit: never a
	// flame standing by itself, or it is a badge and not a fire.
	const dx = cx - f.x - f.w / 2;
	const n = lit > 0 ? 6 : 0;
	for (let layer = 0; layer < 3; layer++) {
		const k = [1, 0.68, 0.38][layer]!;
		for (let i = 0; i < n; i++) {
			const u = ((i + 0.5 + 0.25 * (layer & 1)) / n) * 2 - 1;
			const tall = f.h * (0.32 + 0.05 * tier) * (0.55 + 0.75 * hash(i, seed)) * lit * k;
			flame(ink, f.x + f.w / 2 + dx * 0.4 + u * f.w * 0.36, f.y + f.h, f.w * 0.115 * (0.75 + 0.25 * k), tall, seed + i + layer * 40, still ? 0 : age, FIRE[layer]!);
		}
	}
	for (let layer = 0; layer < 3; layer++) {
		const k = [1, 0.64, 0.34][layer]!;
		for (let i = 0; i < n / 2; i++) {
			const tall = f.h * (0.2 + 0.05 * tier) * [0.7, 1, 0.6][i]! * lit * k;
			lick(cx + (i - 1) * f.w * 0.085 * k, cy + small * 0.05, f.w * 0.085 * (0.4 + 0.6 * k) * lit, tall, seed + 70 + i + layer * 40, FIRE[layer]!);
		}
	}
	if (pour > 0) {
		// The last of it, on this side of the body.
		const x = cx - Math.cos(angle) * long;
		const y = cy - Math.sin(angle) * long;
		torch(ink, { x, y, tx: cx, ty: cy, long, cell: f.d, tier, seed, age: arrival(tier) + age, due: arrival(tier), at: f, eaten: false }, still, 1, long - small * 0.5);
		// Broken on it, and off to both sides.
		const k = slam(age / 0.07) * (0.55 + 0.45 * pour);
		const reach = small * (0.24 + 0.06 * tier) * k;
		for (let layer = 0; layer < 4; layer++) {
			const r = reach * [1, 0.74, 0.5, 0.26][layer]!;
			ink.frame(cx - Math.cos(angle) * reach * 0.15, cy - Math.sin(angle) * reach * 0.15, r, r, angle);
			// Tongues out of one root, bent back by the stream behind them.
			for (let i = 0; i <= 14; i++) {
				const v = (i / 14) * 2 - 1;
				const at = v * 2.1;
				const far = i & 1 ? 0.9 + 0.42 * hash(i + beat * 18, seed + layer) * (0.45 + 0.55 * Math.abs(v)) : 0.5;
				const swept = i & 1 ? 0.34 * Math.abs(v) : 0;
				ink.at(Math.cos(at) * far * 0.8 + swept, Math.sin(at) * far * 1.15);
			}
			ink.at(-0.7, 0).fillFrom(0, 0, FIRE[layer]!);
		}
		ink.home();
	}
}
