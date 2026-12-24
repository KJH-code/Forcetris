import { Children, createElement, Fragment, isValidElement, type ReactNode } from 'react';
import * as THREE from 'three';
import { casting } from '../foes/cast';
import { apply, type Matrix, matrix, rings, SAME, times, within } from '../foes/fracture';
import { Edge, Eye, Fire, Iron, Part, Pit, Rod, Seam, Shade, Shell, Twin } from '../foes/kit';

export type PlateKind = 'iron' | 'edge' | 'shade' | 'pit' | 'fire' | 'eye' | 'seam';

// One shape of the drawing, in tens of its pixels, feet at y = 0.
export interface Plate {
	kind: PlateKind;
	outer: THREE.Vector2[]; // Counter-clockwise.
	holes: THREE.Vector2[][]; // Clockwise.
	part: number;
	path: number; // Shapes drawn in one stroke stay on one piece of iron.
}

const GROUND = 188;
const KINDS = new Map<unknown, PlateKind>([
	[Iron, 'iron'], [Edge, 'edge'], [Shade, 'shade'], [Pit, 'pit'], [Fire, 'fire'], [Eye, 'eye'], [Seam, 'seam'], [Rod, 'iron'],
]);
const MIRROR: Matrix = [-1, 0, 0, 1, 200, 0];

const area = (p: THREE.Vector2[]) => THREE.ShapeUtils.area(p);

function tidy(points: THREE.Vector2[], ccw: boolean): THREE.Vector2[] {
	const out: THREE.Vector2[] = [];
	for (const p of points) if (!out.length || out[out.length - 1]!.distanceTo(p) > 0.02) out.push(p);
	while (out.length > 1 && out[0]!.distanceTo(out[out.length - 1]!) < 0.02) out.pop();
	return area(out) > 0 === ccw ? out : out.reverse();
}

// The outline of a stroked line, mitred, as the drawing's own strokes are.
function ribbon(drawn: THREE.Vector2[], width: number): { outer: THREE.Vector2[]; holes: THREE.Vector2[][] } | null {
	// Closing a path says its first point twice.
	const line = drawn.filter((p, i) => !i || p.distanceTo(drawn[i - 1]!) > 0.02);
	const closed = line.length > 3 && line[0]!.distanceTo(line[line.length - 1]!) < 0.02;
	const p = closed ? line.slice(0, -1) : line;
	if (p.length < 2) return null;
	const left: THREE.Vector2[] = [];
	const right: THREE.Vector2[] = [];
	for (let i = 0; i < p.length; i++) {
		const a = p[i - 1] ?? (closed ? p[p.length - 1] : undefined);
		const b = p[i + 1] ?? (closed ? p[0] : undefined);
		const here = p[i]!;
		const din = a ? here.clone().sub(a).normalize() : null;
		const dout = b ? b.clone().sub(here).normalize() : null;
		const d = (din ?? dout)!.clone().add((dout ?? din)!);
		if (d.length() < 0.01) d.copy(din!);
		d.normalize();
		const n = new THREE.Vector2(-d.y, d.x);
		const straight = din ?? dout!;
		const cos = Math.max(0.42, Math.abs(n.x * -straight.y + n.y * straight.x));
		left.push(here.clone().addScaledVector(n, width / 2 / cos));
		right.push(here.clone().addScaledVector(n, -width / 2 / cos));
	}
	if (!closed) return { outer: tidy([...left, ...right.reverse()], true), holes: [] };
	const [big, small] = Math.abs(area(left)) > Math.abs(area(right)) ? [left, right] : [right, left];
	return { outer: tidy(big, true), holes: [tidy(small, false)] };
}

// Where a pen went, for the lines that are drawn rather than filled.
function strokes(d: string): THREE.Vector2[][] {
	const out: THREE.Vector2[][] = [];
	let line: THREE.Vector2[] = [];
	let [x, y] = [0, 0];
	for (const [, letter, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
		const n = (rest!.match(/-?(?:\d*\.\d+|\d+)/g) ?? []).map(Number);
		if (letter === 'M' || letter === 'L') {
			for (let i = 0; i < n.length; i += 2) {
				if (letter === 'M' && !i) out.push((line = []));
				line.push(new THREE.Vector2((x = n[i]!), (y = n[i + 1]!)));
			}
		} else if (letter === 'H' || letter === 'V') {
			for (const one of n) line.push(new THREE.Vector2((x = letter === 'H' ? one : x), (y = letter === 'V' ? one : y)));
		} else if (letter === 'Z' || letter === 'z') line.push(line[0]!.clone());
		else throw new Error(`plates: ${letter} in ${d}`);
	}
	return out;
}

type Props = { children?: ReactNode; d?: string; t?: string; w?: number; transform?: string; until?: number; bare?: ReactNode };

// Reads the drawing itself and takes the shapes out of it, so every foe that
// can be drawn on the page can be cast here too, with nothing by hand. `phase`
// is how many layers of its shell are gone.
export function readFoe(foe: string, index = 0, phase = 0): { plates: Plate[]; tint: number } {
	const { draw, size = 1, tint } = casting(foe);
	const plates: Plate[] = [];
	let parts = 0;
	let paths = 0;
	const read = (node: ReactNode, at: Matrix, part: number): void => {
		if (Array.isArray(node)) return node.forEach((one) => read(one, at, part));
		if (!isValidElement<Props>(node)) return;
		const { type, props } = node;
		const all = (children: ReactNode, by = at, own = part) => Children.forEach(children, (one) => read(one, by, own));
		const kind = KINDS.get(type);
		if (kind) {
			const path = ++paths;
			const own = times(at, matrix(props.t));
			const place = (x: number, y: number) => {
				const [px, py] = apply(own, [x, y]);
				return new THREE.Vector2((px - 100) / 10, (GROUND - py) / 10);
			};
			if (type === Seam || type === Rod) {
				for (const line of strokes(props.d!)) {
					const made = ribbon(line.map((p) => place(p.x, p.y)), (props.w ?? (type === Seam ? 3 : 10)) / 10);
					if (made) plates.push({ kind, ...made, part, path });
				}
				return;
			}
			// A ring inside another is a hole in it.
			const drawn = rings(props.d!).filter((ring) => ring.length > 2);
			const depth = drawn.map((ring) => drawn.filter((big) => big !== ring && ring.every((p) => within(p, big))).length);
			drawn.forEach((ring, i) => {
				if (depth[i]! & 1) return;
				const outer = tidy(ring.map(([x, y]) => place(x, y)), true);
				if (outer.length < 3 || area(outer) < 0.01) return;
				const holes = drawn.filter((small, k) => depth[k] === depth[i]! + 1 && small.every((p) => within(p, ring)));
				plates.push({ kind, outer, holes: holes.map((h) => tidy(h.map(([x, y]) => place(x, y)), false)), part, path });
			});
		} else if (type === Part) all(props.children, at, parts++);
		else if (type === Twin) {
			all(props.children);
			all(props.children, times(at, MIRROR));
		} else if (type === Shell) all(phase < props.until! ? props.children : props.bare);
		else if (type === 'g') all(props.children, times(at, matrix(props.transform)));
		else if (type === Fragment || typeof type === 'string') all(props.children);
		else read((type as (props: Props) => ReactNode)(props), at, part);
	};
	read(createElement(draw, { index }), times(SAME, [size, 0, 0, size, 100 - 100 * size, GROUND - GROUND * size]), -1);
	return { plates, tint: { hot: 0, cold: 1, pale: 2 }[tint] };
}
