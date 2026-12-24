import * as THREE from 'three';
import type { Dice } from './math';

// A break through a plate: a jagged line across it. Everything past the line
// is a piece that can come away. Along the line the shape is a height over a
// straight axis, so cutting any triangle by it is a few convex clips.
export interface Cut {
	o: THREE.Vector2;
	u: THREE.Vector2; // Along the break.
	n: THREE.Vector2; // Toward the piece that comes away.
	s: number[]; // Where it turns, along u,
	h: number[]; //    and how far over.
}

// x y z, then whatever else a corner carries.
export type Corner = number[];

const STEP = 1.25;

export function crackAt(dice: Dice, middle: THREE.Vector2, angle: number, far: number, reach: number): Cut {
	const n = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
	const cut: Cut = { o: middle.clone().addScaledVector(n, far), u: new THREE.Vector2(-n.y, n.x), n, s: [], h: [] };
	for (let s = -reach, i = 0; s <= reach; s += STEP * dice.span(0.6, 1.4), i++) {
		cut.s.push(s);
		cut.h.push((i & 1 ? 1 : -1) * dice.span(0.04, 0.36) + dice.jit(0.26));
	}
	return cut;
}

const along = (c: Cut, x: number, y: number) => (x - c.o.x) * c.u.x + (y - c.o.y) * c.u.y;
const over = (c: Cut, x: number, y: number) => (x - c.o.x) * c.n.x + (y - c.o.y) * c.n.y;
function line(c: Cut, s: number): number {
	const { s: at, h } = c;
	if (s <= at[0]!) return h[0]!;
	for (let i = 1; i < at.length; i++) if (s <= at[i]!) return h[i - 1]! + ((h[i]! - h[i - 1]!) * (s - at[i - 1]!)) / (at[i]! - at[i - 1]!);
	return h[h.length - 1]!;
}
// How far past the break a point is; negative stays with the body.
export const past = (c: Cut, x: number, y: number) => over(c, x, y) - line(c, along(c, x, y));

function clip(poly: Corner[], side: (p: Corner) => number): Corner[] {
	const out: Corner[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i]!;
		const b = poly[(i + 1) % poly.length]!;
		const da = side(a);
		const db = side(b);
		if (da >= 0) out.push(a);
		if (da * db < 0) {
			const k = da / (da - db);
			out.push(a.map((v, j) => v + (b[j]! - v) * k));
		}
	}
	return out;
}
const fan = (poly: Corner[], out: Corner[][]) => {
	for (let i = 2; i < poly.length; i++) out.push([poly[0]!, poly[i - 1]!, poly[i]!]);
};

export function split(tris: Corner[][], c: Cut, shift = 0): { off: Corner[][]; rest: Corner[][] } {
	const off: Corner[][] = [];
	const rest: Corner[][] = [];
	const bump = 0.72; // The line never strays further than this from its axis.
	for (const t of tris) {
		const d = t.map((p) => over(c, p[0]!, p[1]!) + shift);
		if (Math.min(...d) > bump) {
			off.push(t);
			continue;
		}
		if (Math.max(...d) < -bump) {
			rest.push(t);
			continue;
		}
		const s = t.map((p) => along(c, p[0]!, p[1]!));
		const lo = Math.min(...s);
		const hi = Math.max(...s);
		for (let i = 0; i <= c.s.length; i++) {
			const a = i ? c.s[i - 1]! : -1e6;
			const b = i < c.s.length ? c.s[i]! : 1e6;
			if (b <= lo || a >= hi) continue;
			const strip = clip(clip(t, (p) => along(c, p[0]!, p[1]!) - a), (p) => b - along(c, p[0]!, p[1]!));
			if (strip.length < 3) continue;
			const ha = i ? c.h[i - 1]! : c.h[0]!;
			const hb = i < c.s.length ? c.h[i]! : ha;
			const side = (p: Corner) => over(c, p[0]!, p[1]!) + shift - (ha + (hb - ha) * (i && i < c.s.length ? (along(c, p[0]!, p[1]!) - a) / (b - a) : 0));
			fan(clip(strip, side), off);
			fan(clip(strip, (p) => -side(p)), rest);
		}
	}
	return { off, rest };
}

// The stretches of the break that run through solid metal.
export function run(c: Cut, solid: (p: THREE.Vector2) => boolean): [THREE.Vector2, THREE.Vector2][] {
	const out: [THREE.Vector2, THREE.Vector2][] = [];
	const at = (i: number, k: number) => {
		const s = c.s[i]! + (c.s[i + 1]! - c.s[i]!) * k;
		return c.o.clone().addScaledVector(c.u, s).addScaledVector(c.n, line(c, s));
	};
	const FINE = 12;
	for (let i = 0; i + 1 < c.s.length; i++) {
		let from = -1;
		for (let k = 0; k <= FINE; k++) {
			const on = k < FINE && solid(at(i, (k + 0.5) / FINE));
			if (on && from < 0) from = k;
			// A face every few steps, to follow the plate as it rises and falls.
			if (from >= 0 && (!on || k - from >= 4)) {
				if (k > from) out.push([at(i, from / FINE), at(i, k / FINE)]);
				from = on ? k : -1;
			}
		}
	}
	return out;
}
