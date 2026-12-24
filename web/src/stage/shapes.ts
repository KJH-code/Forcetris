import { INK, type Ink } from './ink';

// The handful of forms everything is cut from, matching src/icons/shapes.ts.

export const hash = (a: number, b = 0): number => {
	let h = Math.imul((a * 7919) | 0, 374761393) ^ Math.imul((b * 6007) | 0, 668265263);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
// Fast, a hair too far, and still: how a heavy thing arrives.
export const slam = (t: number) => {
	const k = clamp(t);
	return k < 0.6 ? (k / 0.6) * 1.08 : 1.08 - ((k - 0.6) / 0.4) * 0.08;
};
const out3 = (t: number) => 1 - Math.pow(1 - clamp(t), 3);

const FIRE = [INK.ember, INK.flame, INK.straw, INK.white] as const;
// Four steps of cooling, never a slope.
export const heatInk = (left: number) => FIRE[left > 0.75 ? 3 : left > 0.5 ? 2 : left > 0.22 ? 1 : 0]!;
// The underside of a plate with a fire below it.
export const underInk = (heat: number, cold: number) =>
	heat < 0.14 ? cold : heat < 0.36 ? INK.blood : heat < 0.68 ? INK.ember : heat < 0.92 ? INK.flame : INK.straw;

// A plate with its corner sheared off at 45 degrees.
export function plate(ink: Ink, x: number, y: number, w: number, h: number, cut: number, corner: 'tr' | 'br' | 'bl' | 'all' = 'tr'): Ink {
	const tl = corner === 'all' ? cut : 0;
	const tr = corner === 'tr' || corner === 'all' ? cut : 0;
	const br = corner === 'br' || corner === 'all' ? cut : 0;
	const bl = corner === 'bl' || corner === 'all' ? cut : 0;
	return ink.at(x + tl, y).at(x + w - tr, y).at(x + w, y + tr).at(x + w, y + h - br).at(x + w - br, y + h).at(x + bl, y + h).at(x, y + h - bl).at(x, y + tl);
}

const DIAMOND = [0, -1, 1, 0, 0, 1, -1, 0];
export function diamond(ink: Ink, x: number, y: number, long: number, wide: number, turn: number, color: number): void {
	ink.frame(x, y, long, wide, turn).trace(DIAMOND).fill(color).home();
}

// The stray spark's star: four long points with a tight waist.
export function star(ink: Ink, x: number, y: number, r: number, turn: number, color: number, points = 4, waist = 0.26): void {
	ink.frame(x, y, r, r, turn);
	for (let i = 0; i < points * 2; i++) {
		const a = (i / (points * 2)) * Math.PI * 2;
		const d = i & 1 ? waist : 1;
		ink.at(Math.sin(a) * d, -Math.cos(a) * d);
	}
	ink.fillFrom(0, 0, color).home();
}
// The same star with every point cut to its own length.
export function ragged(ink: Ink, x: number, y: number, r: number, seed: number, points: number, waist: number, color: number): void {
	ink.frame(x, y, r);
	for (let i = 0; i < points * 2; i++) {
		const a = ((i + (hash(i, seed) - 0.5) * 0.7) / (points * 2)) * Math.PI * 2;
		const d = i & 1 ? waist * (0.8 + 0.4 * hash(i, seed + 3)) : 0.62 + 0.38 * hash(i, seed + 7);
		ink.at(Math.sin(a) * d, -Math.cos(a) * d);
	}
	ink.fillFrom(0, 0, color).home();
}

// The wick's flame, cut with a chisel: a fat foot, a notch low on one side
// and one point that leans.
const FLAME = [-0.62, 0, -1, -0.24, -0.86, -0.52, -0.54, -0.4, -0.4, -0.72, 0.06, -1, 0.34, -0.66, 0.5, -0.76, 0.96, -0.38, 0.98, -0.2, 0.6, 0];
const SWAY = [0, 0, 0.4, 0.1, 0.5, 0.8, 0.3, 0.2, 0.5, 0.6, 1, 1, 0.6, 0.4, 0.8, 0.8, 0.4, 0.4, 0.2, 0, 0, 0];
// Poses jump nine times a second and settle at once, like a flag of tin.
export const BEAT = 9;
export function flame(ink: Ink, x: number, foot: number, wide: number, tall: number, seed: number, time: number, color: number): void {
	const clock = time * BEAT + hash(seed) * 5;
	const beat = Math.floor(clock);
	const k = out3((clock - beat) * 2.2);
	const mirror = hash(seed, 1) < 0.5 ? -1 : 1;
	for (let i = 0; i < FLAME.length; i += 2) {
		const jx = (hash(seed + i, beat) - 0.5) * (1 - k) + (hash(seed + i, beat + 1) - 0.5) * k;
		const jy = (hash(seed + i + 50, beat) - 0.5) * (1 - k) + (hash(seed + i + 50, beat + 1) - 0.5) * k;
		ink.at(x + mirror * wide * (FLAME[i]! + jx * 0.42 * SWAY[i]!), foot + tall * (FLAME[i + 1]! + jy * 0.3 * SWAY[i + 1]!));
	}
	ink.fillFrom(x, foot - tall * 0.22, color);
}

// A bank of fire standing on a line: ember behind, flame, straw in front.
// `height` is how tall the tallest back flame may get.
export function fire(ink: Ink, x0: number, x1: number, foot: number, height: number, unit: number, seed: number, time: number, layers = 3, spread = 1): void {
	if (height < 2) return;
	const steps = [1, 0.64, 0.36, 0.2];
	for (let layer = 0; layer < layers; layer++) {
		const tall = height * steps[layer]!;
		const gap = unit * (1.5 - layer * 0.26) * spread;
		const n = Math.ceil((x1 - x0) / gap) + 1;
		const color = FIRE[layer]!;
		for (let i = 0; i < n; i++) {
			const own = seed + layer * 100 + i;
			const h = hash(own, 9);
			// Some stand high and most do not, or it is a hedge.
			const mine = tall * (0.34 + 0.66 * h * h);
			const wide = Math.min(gap * 0.95, Math.max(unit * 0.34, mine * 0.36)) * (0.75 + 0.35 * hash(own, 4));
			flame(ink, x0 + (i + 0.5 * (hash(own, 2) - 0.5) + 0.25 * (layer & 1)) * gap, foot, wide, mine, own, time, color);
		}
	}
}

// A split in iron: it runs straight, turns hard and thins to nothing.
export function split(ink: Ink, x: number, y: number, angle: number, long: number, wide: number, seed: number, grown: number, color: number): void {
	const legs = 5;
	const reach = clamp(grown) * legs;
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	for (let i = 0; i <= legs; i++) {
		const k = Math.min(i, reach);
		const along = (k / legs) * long;
		const off = i === 0 ? 0 : (i & 1 ? 1 : -1) * long * 0.075 * (0.6 + 0.9 * hash(i, seed)) * (k < i ? k - Math.floor(k) : 1);
		const w = wide * Math.max(0, 1 - k / Math.max(0.6, reach));
		const px = x + c * along - s * off;
		const py = y + s * along + c * off;
		ink.at(px - s * w, py + c * w).at(px + s * w, py - c * w);
		if (k < i) break;
	}
	ink.fillStrip(color);
}

// The spark's outline on its own: four long points and four short ones,
// running outwards.
export function crown(ink: Ink, x: number, y: number, r: number, thick: number, seed: number, color: number): void {
	const n = 16;
	for (let i = 0; i <= n; i++) {
		const j = i % n;
		const a = (j / n) * Math.PI * 2 + 0.08 + 0.12 * hash(seed);
		const outer = r * (j & 1 ? 0.52 : j & 2 ? 0.74 : 1);
		const inner = Math.max(0, outer - thick * (j & 1 ? 0.7 : j & 2 ? 1.1 : 1.8));
		const c = Math.cos(a);
		const s = Math.sin(a);
		ink.at(x + c * outer, y + s * outer).at(x + c * inner, y + s * inner);
	}
	ink.fillStrip(color);
}

export function chain(ink: Ink, x: number, y0: number, y1: number, unit: number, color: number): void {
	const pitch = unit * 1.5;
	for (let i = 0, y = y1 - pitch; y > y0 - pitch; i++, y -= pitch) {
		const w = i & 1 ? unit * 0.16 : unit * 0.5;
		const h = unit * 1.05;
		if (i & 1) ink.box(x - w, y, w * 2, h, color);
		else {
			const c = unit * 0.2;
			const b = unit * 0.24;
			// A link with a hole in it: four bars and their corners.
			ink.quad(x - w + c, y, x + w - c, y, x + w - b, y + b, x - w + b, y + b, color);
			ink.quad(x - w + b, y + h - b, x + w - b, y + h - b, x + w - c, y + h, x - w + c, y + h, color);
			ink.at(x - w + c, y).at(x - w + b, y + b).at(x - w + b, y + h - b).at(x - w + c, y + h).at(x - w, y + h - c).at(x - w, y + c).fill(color);
			ink.at(x + w - c, y).at(x + w - b, y + b).at(x + w - b, y + h - b).at(x + w - c, y + h).at(x + w, y + h - c).at(x + w, y + c).fill(color);
		}
	}
}
