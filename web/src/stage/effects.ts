import { coil, lash, scorch, stab, thrust } from './arms';
import { INK, type Ink } from './ink';
import { ladle, tipped } from './places';
import { clamp, crown, diamond, hash, heatInk, plate, ragged, slam, star } from './shapes';

// What a slot can be showing. One big shape says what happened; it lands at
// once, holds still long enough to be read, and then comes apart.
export type FxKind =
	| 'pillar' | 'spin' | 'tear' | 'trail' | 'impact' | 'blast'
	| 'hit' | 'ring' | 'claw' | 'gather' | 'shear' | 'hammer' | 'geyser'
	| 'bolt' | 'ladle'
	| 'stab' | 'thrust' | 'coil' | 'lash' | 'scorch';

interface Slot {
	kind: FxKind;
	x: number;
	y: number;
	w: number;
	h: number;
	age: number;
	span: number; // 0 when free.
	seed: number;
	a: number;
	b: number;
	c: number;
	d: number;
	e: number;
}

const LAYERS = [INK.ember, INK.flame, INK.straw, INK.white] as const;
const COOL = [INK.quench, INK.quench, INK.frost, INK.white] as const;

export class Effects {
	private readonly slots: Slot[] = [];
	still = false; // Reduced motion, for what would turn or lick.

	constructor(count: number) {
		for (let i = 0; i < count; i++) {
			this.slots.push({ kind: 'hit', x: 0, y: 0, w: 0, h: 0, age: 0, span: 0, seed: 0, a: 0, b: 0, c: 0, d: 0, e: 0 });
		}
	}

	spawn(kind: FxKind, x: number, y: number, w: number, h: number, span: number, seed: number, a = 0, b = 0, c = 0, d = 0, e = 0): void {
		// Full pool: the one nearest its end gives up its place.
		let best = this.slots[0]!;
		for (const slot of this.slots) {
			if (slot.span === 0) {
				best = slot;
				break;
			}
			if (slot.age / slot.span > best.age / best.span) best = slot;
		}
		best.kind = kind;
		best.x = x;
		best.y = y;
		best.w = w;
		best.h = h;
		best.age = 0;
		best.span = span;
		best.seed = Math.floor(seed * 100);
		best.a = a;
		best.b = b;
		best.c = c;
		best.d = d;
		best.e = e;
	}

	step(dt: number): boolean {
		let live = false;
		for (const slot of this.slots) {
			if (slot.span === 0) continue;
			slot.age += dt;
			if (slot.age >= slot.span) slot.span = 0;
			else live = true;
		}
		return live;
	}

	draw(ink: Ink): void {
		for (const slot of this.slots) if (slot.span > 0) paint(ink, slot, slot.age / slot.span, this.still);
	}

	clear(): void {
		for (const slot of this.slots) slot.span = 0;
	}
}

function paint(ink: Ink, f: Slot, t: number, still: boolean): void {
	const { x, y, w, h, seed } = f;
	const cx = x + w / 2;
	const cy = y + h / 2;
	const r = Math.min(w, h) / 2;
	switch (f.kind) {
		case 'pillar':
			return pillar(ink, f, t);
		case 'tear':
			return tear(ink, f, t);
		case 'blast': {
			// One star as big as the foe was, then its own points fly off it.
			const n = 9;
			if (t < 0.4) {
				const k = slam(t * 7);
				for (let i = 0; i < 4; i++) {
					const late = clamp((t - 0.26 + i * 0.02) / 0.14);
					ragged(ink, cx, cy, r * [1, 0.76, 0.52, 0.27][i]! * k * (1 - 0.3 * late * i), seed + i, n, 0.5, LAYERS[i]!);
				}
			} else {
				const k = (t - 0.4) / 0.6;
				const go = 1 - (1 - k) * (1 - k);
				for (let i = 0; i < n * 2; i++) {
					const a = ((i + 0.5 * hash(i, seed)) / (n * 2)) * Math.PI * 2;
					const far = r * (0.52 + (0.5 + 0.5 * hash(i, seed + 2)) * go * 0.75);
					const s = r * (0.13 + 0.15 * hash(i, seed + 5)) * (1 - k);
					diamond(ink, cx + Math.cos(a) * far, cy + Math.sin(a) * far, s, s * 0.42, a, i % 3 ? INK.ember : INK.flame);
					diamond(ink, cx + Math.cos(a) * far * 0.8, cy + Math.sin(a) * far * 0.8, s * 0.6, s * 0.28, a + 0.4, i % 2 ? INK.straw : INK.flame);
				}
			}
			return;
		}
		case 'hit': {
			// The stray spark, driven in. a: tier, b: a shield ate it.
			const colors = f.b ? COOL : LAYERS;
			const k = slam(t * 5) * (1 - clamp((t - 0.42) / 0.58));
			const turn = (hash(seed) - 0.5) * 0.5;
			const n = 2 + Math.min(2, Math.round(f.a));
			if (f.a >= 1.5) {
				star(ink, cx, cy, r * 0.62 * k, turn + Math.PI / 4, colors[0], 4, 0.3);
				star(ink, cx, cy, r * 0.42 * k, turn + Math.PI / 4, colors[1], 4, 0.3);
			}
			for (let i = 0; i < n; i++) star(ink, cx, cy, r * [1, 0.68, 0.42, 0.2][i]! * k, turn, colors[i]!, 4, 0.3);
			if (f.b) {
				// The plate it broke on.
				const s = r * 0.8 * slam(t * 6);
				for (const q of [0, 1, 2, 3]) {
					const a = (q / 4) * Math.PI * 2 + Math.PI / 4;
					const away = s * (0.85 + 0.5 * t);
					ink.frame(cx + Math.cos(a) * away, cy + Math.sin(a) * away, s * 0.3 * (1 - t), s * 0.3 * (1 - t), a);
					ink.at(-0.4, -1.3).at(0.4, -0.8).at(0.4, 0.8).at(-0.4, 1.3).fill(q % 2 ? INK.quench : INK.frost).home();
				}
			}
			return;
		}
		case 'spin': {
			// A saw: it bites, turns three notches and flies apart.
			const notch = Math.floor(t * 9);
			const inch = clamp((t * 9 - notch) * 3);
			const turn = (notch - 1 + inch) * 0.62;
			const away = clamp((t - 0.55) / 0.45);
			const s = r * 0.92 * slam(t * 7);
			for (let layer = 0; layer < 3; layer++) {
				const k = s * [1, 0.74, 0.5][layer]!;
				for (let i = 0; i < 4; i++) {
					const a = turn + (i / 4) * Math.PI * 2;
					const off = r * 0.55 * away;
					ink.frame(cx + Math.cos(a) * off, cy + Math.sin(a) * off, k * (1 - away), k * (1 - away), a + away * 1.2);
					// A hooked blade: long back, short belly.
					ink.at(0, -0.24).at(0.42, -0.3).at(0.86, -0.62).at(0.8, -0.1).at(0.46, 0.24).at(0, 0.2).fillFrom(0.44, -0.04, LAYERS[layer]!);
				}
			}
			ink.home();
			if (away < 0.5) star(ink, cx, cy, s * 0.36 * (1 - away * 2), -turn, INK.white, 4, 0.42);
			return;
		}
		case 'trail': {
			// Where it came down: blades standing over each column, cut short
			// from the top as it settles.
			const n = Math.max(1, Math.round(f.a));
			const each = w / n;
			for (let i = 0; i < n; i++) {
				const px = x + (i + 0.5) * each;
				const long = h * (0.55 + 0.45 * hash(i, seed)) * (1 - t) * (1 - t);
				ink.wedge(px - each * 0.36, y + h, px + each * 0.36, y + h, px, y + h - long, INK.ember);
				ink.wedge(px - each * 0.2, y + h, px + each * 0.2, y + h, px, y + h - long * 0.72, INK.straw);
			}
			return;
		}
		case 'impact': {
			// Splinters kicked up along the line of contact, tallest at the ends.
			const n = 5;
			const k = slam(t * 5) * (1 - clamp((t - 0.35) / 0.65));
			for (const side of [-1, 1]) {
				for (let i = 0; i < n; i++) {
					const out = (0.34 + (i / n) * 0.62) * (0.75 + 0.35 * t);
					const px = cx + side * out * (w / 2);
					const tall = h * 0.5 * f.a * k * (0.35 + 0.65 * hash(i + (side + 1) * 9, seed));
					const thick = w * 0.028;
					ink.wedge(px - thick, cy, px + thick, cy, px + side * tall * 0.9, cy - tall, i & 1 ? INK.flame : INK.ember);
					ink.wedge(px - thick * 0.5, cy, px + thick * 0.5, cy, px + side * tall * 0.5, cy - tall * 0.55, INK.straw);
				}
			}
			const bar = h * 0.045 * (1 - t);
			ink.quad(cx - w * 0.5 * k, cy, cx, cy - bar, cx + w * 0.5 * k, cy, cx, cy + bar, INK.white);
			return;
		}
		case 'ring': {
			// A star's outline running outwards. b: cold.
			const go = 1 - Math.pow(1 - t, 2.4);
			const thick = r * (f.a || 0.2) * (1 - t);
			const colors = f.b ? COOL : LAYERS;
			crown(ink, cx, cy, r * go, thick, seed, colors[0]);
			crown(ink, cx, cy, r * go * 0.985, thick * 0.62, seed, colors[1]);
			crown(ink, cx, cy, r * go * 0.97, thick * 0.28, seed, colors[2]);
			return;
		}
		case 'claw': {
			// Three gouges, one after the other, across the whole well.
			for (let i = 0; i < 3; i++) {
				const grown = clamp(t * 7 - i * 0.5);
				if (grown <= 0) continue;
				const left = 1 - clamp((t - 0.5) / 0.5);
				const x0 = x + w * (0.1 + i * 0.2);
				const y0 = y + h * (0.12 + 0.05 * i);
				const x1 = x0 + w * 0.42 * grown;
				const y1 = y0 + h * 0.72 * grown;
				const mx = x0 + (x1 - x0) * 0.42;
				const my = y0 + (y1 - y0) * 0.5;
				for (let pass = 0; pass < 3; pass++) {
					const thick = w * [0.082, 0.058, 0.022][pass]! * left;
					ink.at(x0, y0).at(mx + thick, my - thick * 0.6).at(x1, y1).at(mx - thick, my + thick * 0.6).fill(pass === 0 ? INK.black : pass === 1 ? INK.alarm : INK.white);
				}
			}
			return;
		}
		case 'gather': {
			// Splinters drawn in; with a: they close into a shield.
			const k = clamp(t * 1.6);
			for (let i = 0; i < 12; i++) {
				const a = (i / 12) * Math.PI * 2 + hash(i, seed) * 0.4;
				const far = r * (1 - k * k) * (0.7 + 0.3 * hash(i, seed + 2)) + r * 0.12;
				const s = r * 0.17 * (1 - clamp((t - 0.36) / 0.12));
				diamond(ink, cx + Math.cos(a) * far, cy + Math.sin(a) * far, s, s * 0.34, a, i & 1 ? INK.quench : INK.frost);
			}
			if (t < 0.38) return;
			const s = r * 0.78 * slam((t - 0.38) * 5);
			const thin = 1 - clamp((t - 0.7) / 0.3);
			if (f.a > 0) {
				for (let i = 0; i < 6; i++) {
					const a0 = (i / 6) * Math.PI * 2;
					const a1 = ((i + 0.9) / 6) * Math.PI * 2;
					const inner = s * (1 - 0.17 * thin);
					ink.quad(cx + Math.cos(a0) * s, cy + Math.sin(a0) * s, cx + Math.cos(a1) * s, cy + Math.sin(a1) * s, cx + Math.cos(a1) * inner, cy + Math.sin(a1) * inner, cx + Math.cos(a0) * inner, cy + Math.sin(a0) * inner, i & 1 ? INK.quench : INK.frost);
				}
			} else {
				star(ink, cx, cy, s * 0.8 * thin, 0, INK.quench, 4, 0.3);
				star(ink, cx, cy, s * 0.46 * thin, 0, INK.frost, 4, 0.3);
			}
			return;
		}
		case 'hammer': {
			// Swung in from the right by the end of its haft, and stood there for
			// as long as it takes to see it. a: when it lands, of its whole time.
			const down = clamp(t / f.a);
			const gone = clamp((t - 0.72) / 0.28);
			const bounce = Math.sin(clamp((t - f.a) / 0.16) * Math.PI) * 0.16;
			const s = r * (1 - gone);
			ink.frame(x + w, cy, s, s, (1 - down * down * down) * 1.9 + bounce);
			// Along its own haft: the head is out at -1, and strikes downwards.
			ink.at(-2.06, -0.16).at(0, -0.12).at(0, 0.12).at(-2.06, 0.16).fill(INK.black);
			ink.at(-2.0, -0.09).at(-0.06, -0.06).at(-0.06, 0.06).at(-2.0, 0.09).fill(INK.soot7);
			ink.at(-2.42, -0.86).at(-1.58, -0.86).at(-1.44, -0.62).at(-1.44, 0.7).at(-1.6, 0.94).at(-2.4, 0.94).at(-2.56, 0.7).at(-2.56, -0.62).fill(INK.black);
			ink.at(-2.36, -0.78).at(-1.64, -0.78).at(-1.52, -0.56).at(-1.52, 0.6).at(-2.48, 0.6).at(-2.48, -0.56).fill(INK.shade);
			ink.at(-2.36, -0.78).at(-2.1, -0.78).at(-2.2, 0.6).at(-2.48, 0.6).at(-2.48, -0.56).fill(INK.ash);
			ink.at(-2.48, 0.62).at(-1.52, 0.62).at(-1.62, 0.87).at(-2.38, 0.87).fill(t < f.a + 0.2 ? INK.white : INK.flame);
			ink.home();
			return;
		}
		case 'geyser': {
			// Fire out of the floor, in three blades.
			const up = slam(t * 5) * (1 - clamp((t - 0.45) / 0.55));
			for (let layer = 0; layer < 3; layer++) {
				for (let i = 0; i < 5; i++) {
					const px = x + w * (0.14 + 0.18 * i);
					const tall = h * (0.5 + 0.5 * hash(i, seed)) * up * [1, 0.74, 0.44][layer]! * (i === 2 ? 1.15 : 1);
					const thick = w * [0.13, 0.085, 0.045][layer]!;
					ink.wedge(px - thick, y + h, px + thick, y + h, px + (i - 2) * w * 0.05, y + h - tall, LAYERS[layer]!);
				}
			}
			return;
		}
		case 'bolt': {
			// From one corner of its box to the other. a: when it gets there, of
			// its whole time. It jumps to another way once, and is gone.
			if (t < f.a) return;
			const k = (t - f.a) / (1 - f.a);
			const own = seed + (k > 0.3 ? 40 : 0);
			const long = Math.hypot(w, h) || 1;
			const [nx, ny] = [-h / long, w / long];
			const n = 7;
			const at = (i: number): [number, number] => {
				const off = i % n ? (hash(i, own) - 0.5) * Math.min(long * 0.24, 90) : 0;
				const along = i % n ? i / n + (hash(i, own + 3) - 0.5) * 0.07 : i / n;
				return [x + w * along + nx * off, y + h * along + ny * off];
			};
			const thin = 1 - clamp((k - 0.4) / 0.6);
			for (let layer = 0; layer < 3; layer++) {
				const thick = Math.max(4, Math.min(20, long * 0.07)) * [1, 0.62, 0.3][layer]! * thin;
				for (let i = 0; i <= n; i++) ink.at(...at(i));
				ink.pen(thick, COOL[layer + 1]!, false);
				if (k > 0.55 || layer === 0) continue;
				for (const i of [2, 4, 5]) {
					// What misses goes off to the side in splinters.
					const [bx, by] = at(i);
					const out = (hash(i, own + 9) < 0.5 ? -1 : 1) * long * (0.12 + 0.12 * hash(i, own + 11));
					ink.at(bx, by).at(bx + (w / long) * long * 0.08 + nx * out * 0.6, by + (h / long) * long * 0.05 + ny * out * 0.6).at(bx + (w / long) * long * 0.15 + nx * out, by + (h / long) * long * 0.15 + ny * out).pen(thick * 0.5, COOL[layer + 1]!, false);
				}
			}
			return;
		}
		case 'ladle': {
			// The pot, tipped, and what comes out of it, over the foe its box is
			// round. a, b: where the pot hangs, c: how big it is.
			const since = f.age;
			const { a: px, b: py, c: size } = f;
			const over = tipped(since);
			const lx = px - size * (0.5 + 0.55 * over);
			const ly = py + size * (0.2 * over);
			const down = clamp((since - 0.04) / 0.1);
			const stop = clamp((since - 0.52) / 0.24);
			const foot = y + h * 0.4;
			if (down > 0 && stop < 1) {
				const y0 = ly + (foot - ly) * stop * stop;
				const y1 = ly + (foot - ly) * down;
				const flick = Math.floor(since * 22);
				for (let layer = 0; layer < 4; layer++) {
					const half = size * [0.62, 0.46, 0.3, 0.14][layer]! * (1 - stop * 0.5);
					for (let i = 0; i <= 5; i++) {
						const yy = y0 + ((y1 - y0) * i) / 5;
						const slide = (cx - lx) * 0.18 * (i / 5);
						ink.at(lx + slide - half * (0.75 + 0.5 * hash(i, flick + layer)), yy).at(lx + slide + half * (0.75 + 0.5 * hash(i + 9, flick + layer)), yy);
					}
					ink.fillStrip(LAYERS[layer]!);
				}
			}
			if (since > 0.12 && stop < 1) {
				// Off its shoulders: a crown of splashes, and runs down both sides.
				const k = slam((since - 0.12) * 6) * (1 - stop);
				for (let i = 0; i < 9; i++) {
					const a = Math.PI * (1.02 + (0.96 * i) / 8);
					const far = w * (0.2 + 0.16 * hash(i, seed + Math.floor(since * 14))) * k;
					const [bx, by] = [lx + (cx - lx) * 0.18 + (i - 4) * size * 0.14, foot];
					for (let layer = 0; layer < 2; layer++) {
						const thick = size * (layer ? 0.09 : 0.19) * k;
						ink.wedge(bx - thick, by + thick, bx + thick, by + thick, bx + Math.cos(a) * far * (layer ? 0.7 : 1), by + Math.sin(a) * far * (layer ? 0.7 : 1), layer ? INK.straw : INK.ember);
					}
				}
				// One pool with fingers: long ones and short ones, pointed at the end.
				const run = 1 - (1 - clamp((since - 0.13) * 2.6)) ** 2;
				const mid = lx + (cx - lx) * 0.3;
				for (let layer = 0; layer < 3; layer++) {
					const half = w * [0.27, 0.22, 0.15][layer]! * slam((since - 0.12) * 8) * (1 - stop * 0.8);
					const teeth = 6;
					for (let i = 0; i < teeth; i++) {
						const u0 = (i / teeth) * 2 - 1;
						const u1 = ((i + 1) / teeth) * 2 - 1;
						const top = (v: number) => foot + h * 0.13 * v * v - h * 0.03 + layer * h * 0.012;
						const drop = h * (0.1 + 0.42 * hash(i, seed + 5) * (i % 2 ? 1 : 0.45)) * run * [1, 0.78, 0.5][layer]! * (1 - stop * 0.4);
						const tip = (u0 + u1) / 2 + (hash(i, seed + 8) - 0.5) * 0.1;
						ink.at(mid + u0 * half, top(u0)).at(mid + u1 * half, top(u1)).at(mid + u1 * half, top(u1) + drop * 0.22).at(mid + tip * half + size * 0.05, top(tip) + drop * 0.8).at(mid + tip * half, top(tip) + drop).at(mid + tip * half - size * 0.05, top(tip) + drop * 0.8).at(mid + u0 * half, top(u0) + drop * 0.22).fillFrom(mid + tip * half, top(tip) + drop * 0.1, LAYERS[layer]!);
					}
				}
			}
			ladle(ink, px, py, size, over, 1 - clamp(since - 0.3), 2.4);
			return;
		}
		case 'shear': {
			// One stroke of a blade along the bottom row.
			const go = clamp(t * 3);
			const left = 1 - clamp((t - 0.4) / 0.6);
			const tip = x + w * go;
			const back = x + w * clamp(t * 3 - 0.9);
			ink.at(back, cy).at(tip - h, cy - h * 0.5 * left).at(tip + h * 0.6, cy).at(tip - h, cy + h * 0.5 * left).fill(INK.flame);
			ink.at(back, cy).at(tip - h, cy - h * 0.26 * left).at(tip + h * 0.4, cy).at(tip - h, cy + h * 0.26 * left).fill(INK.white);
			return;
		}
		case 'stab':
			return stab(ink, f, still);
		case 'thrust':
			return thrust(ink, f, still);
		case 'coil':
			return coil(ink, f, still);
		case 'lash':
			return lash(ink, f, still);
		case 'scorch':
			return scorch(ink, f, still);
	}
}

// Driven in from above, held, and broken across into slabs. a: the bore as
// a share of the width.
function pillar(ink: Ink, f: Slot, t: number): void {
	const { x, y, w, h, seed } = f;
	const cx = x + w / 2;
	const down = clamp(t / 0.1);
	const parts = 9;
	const swell = 1 + 0.16 * (1 - clamp((t - 0.08) / 0.1));
	const side = (i: number, dir: number) => (i & 1 ? 1 : 0.72) + 0.24 * hash(i * 2 + (dir > 0 ? 1 : 0), seed);
	for (let layer = 0; layer < 3; layer++) {
		const bore = w * f.a * 0.5 * [1, 0.7, 0.38][layer]! * swell;
		const color = [INK.ember, INK.flame, layer === 2 && t < 0.3 ? INK.white : INK.straw][layer]!;
		for (let i = 0; i < parts; i++) {
			// The core goes last; the slabs go from the top.
			const gone = clamp((t - 0.36 - layer * 0.07 - 0.028 * i) / 0.3);
			if (gone >= 1) continue;
			const y0 = y + (h * i * down) / parts;
			const y1 = y + (h * (i + 1) * down) / parts;
			const tip = i === parts - 1;
			const mid = (y0 + y1) / 2;
			const s = 1 - gone;
			const slide = gone * w * 0.14 * (hash(i, seed + layer) < 0.5 ? -1 : 1);
			const tilt = (hash(i, seed + 40) - 0.5) * gone * 1.1;
			ink.frame(cx + slide, mid + gone * h * 0.03, s, s, tilt);
			const half = (y1 - y0) / 2;
			const l0 = -bore * side(i, -1);
			const r0 = bore * side(i, 1);
			if (tip && down < 1) ink.at(l0, -half).at(r0, -half).at(0, half * 1.6).fill(color);
			else {
				const l1 = -bore * side(i + 1, -1);
				const r1 = bore * side(i + 1, 1);
				// One that starts on the screen comes to a point there.
				if (i === 0 && y > 0) {
					ink.at(0, -half - bore).at(r1, half + 0.5).at(l1, half + 0.5).fill(color);
					continue;
				}
				// A slanted joint, so that the break is a break.
				ink.at(l0, -half - 0.5).at(r0, -half - 0.5).at(r1, half + 0.5).at(l1, half + 0.5).fill(color);
			}
		}
	}
	ink.home();
	if (t > 0.08 && t < 0.62) {
		// What it does to the floor of the well.
		const k = slam((t - 0.08) * 8) * (1 - clamp((t - 0.36) / 0.26));
		const floor = y + h;
		for (let i = 0; i < 9; i++) {
			const a = Math.PI * (1.04 + (0.92 * i) / 8);
			const long = w * (0.34 + 0.2 * hash(i, seed + 9)) * k;
			const px = cx + (i - 4) * w * 0.075;
			const thick = w * 0.04 * k;
			ink.wedge(px - thick, floor, px + thick, floor, px + Math.cos(a) * long, floor + Math.sin(a) * long, i & 1 ? INK.ember : INK.flame);
			ink.wedge(px - thick * 0.5, floor, px + thick * 0.5, floor, px + Math.cos(a) * long * 0.6, floor + Math.sin(a) * long * 0.6, INK.straw);
		}
	}
}

// Rows going white and coming apart. a: the well as a share of the width,
// b: how many rows.
function tear(ink: Ink, f: Slot, t: number): void {
	const { x, y, w, h, seed } = f;
	const rows = Math.max(1, f.b);
	const each = h / rows;
	const cx = x + w / 2;
	const well = w * f.a;
	if (t < 0.26) {
		// The strike: one bar, a little too big for its hole.
		const k = slam(t * 14);
		const half = (well / 2) * k;
		const fat = 1 + 0.2 * (1 - clamp(t / 0.16));
		for (let layer = 0; layer < 2; layer++) {
			const over = layer ? 0 : each * 0.75;
			const hy = (h / 2) * fat - (layer ? each * 0.08 : 0);
			const my = y + h / 2;
			ink.at(cx - half, my - hy).at(cx + half, my - hy).at(cx + half + over, my).at(cx + half, my + hy).at(cx - half, my + hy).at(cx - half - over, my).fill(layer ? INK.white : INK.flame);
		}
		return;
	}
	const k = (t - 0.26) / 0.74;
	const go = 1 - (1 - k) * (1 - k);
	const cell = well / 10;
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < 10; c++) {
			const out = c - 4.5;
			const own = seed + r * 20 + c;
			const px = cx + out * cell + Math.sign(out) * go * cell * (1.2 + 4.2 * hash(own, 1)) * (0.4 + Math.abs(out) * 0.17);
			const py = y + (r + 0.5) * each + go * cell * (hash(own, 2) - 0.62) * 2.4 + k * k * cell * 1.4;
			const s = cell * (0.62 + 0.3 * hash(own, 3)) * (1 - k * k);
			const color = heatInk(1 - k * (0.8 + 0.5 * hash(own, 4)));
			const turn = go * (hash(own, 5) - 0.5) * 5;
			if (own % 3 === 0) {
				ink.frame(px, py, s, s, turn).at(-0.8, 0.6).at(0, -0.8).at(0.8, 0.5).fill(color).home();
			} else diamond(ink, px, py, s, s * 0.55, turn, color);
		}
	}
}

// The wipe: sheets of tin fire drawn up across everything, and off again.
// 0..1 covers, 1..2 uncovers.
export function pour(ink: Ink, width: number, height: number, t: number): void {
	const teeth = width > height ? 9 : 5;
	const deep = Math.min(width, height) * 0.3;
	const reach = height + deep * 2.2;
	const lag = [0, 0.11, 0.24];
	const edge = (i: number, layer: number, base: number, flip: number) => {
		const tall = i & 1 ? 0.55 + 0.45 * hash(i, 31 + layer) : 0.12 * hash(i, 37 + layer);
		return base - tall * deep * flip;
	};
	for (let layer = 0; layer < 3; layer++) {
		const color = LAYERS[layer]!;
		const rise = clamp((Math.min(t, 1) - lag[layer]! * 0.8) / (1 - lag[layer]! * 0.8));
		// Every sheet is all the way up at 1, whatever it started behind.
		const top = height + deep - reach * rise;
		// The last one up is the first one gone.
		const fall = clamp((t - 1 - lag[2 - layer]! * 0.8) / (1 - lag[2]! * 0.8));
		const foot = t <= 1 ? height + 4 : height + deep - reach * fall;
		if (t > 1 && foot <= -deep) continue;
		const n = teeth * 2;
		for (let i = 0; i <= n; i++) {
			const px = (i / n) * (width + 40) - 20;
			ink.at(px, t >= 1 ? -4 - deep : edge(i, layer, top, 1)).at(px, t <= 1 ? foot : edge(i, layer, foot, 1));
		}
		ink.fillStrip(color);
	}
}

export function shield(ink: Ink, width: number, height: number, color: number): void {
	plate(ink, 0, 0, width, height, 0).fill(color);
}
