import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { casting } from '../foes/cast';
import { FoeArt } from '../foes/FoeArt';
import css from '../foes/foe.module.css';

export type PlateKind = 'iron' | 'edge' | 'shade' | 'pit' | 'fire' | 'eye' | 'seam' | 'crack';

// One shape of the drawing, in tens of its pixels, feet at y = 0.
export interface Plate {
	kind: PlateKind;
	outer: THREE.Vector2[]; // Counter-clockwise.
	holes: THREE.Vector2[][]; // Clockwise.
	part: number;
	crack: number;
	path: number; // Shapes drawn in one stroke stay on one piece of iron.
}

const GROUND = 188;
const KINDS: [string | undefined, PlateKind][] = [
	[css.iron, 'iron'], [css.edge, 'edge'], [css.shade, 'shade'], [css.pit, 'pit'],
	[css.fire, 'fire'], [css.eye, 'eye'], [css.seam, 'seam'], [css.rod, 'iron'], [css.crack, 'crack'], [css.crackBed, 'pit'],
];

function matrixOf(text: string | null): THREE.Matrix3 {
	const out = new THREE.Matrix3();
	const step = new THREE.Matrix3();
	for (const [, name, inner] of (text ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
		const [a = 0, b, c] = inner!.trim().split(/[\s,]+/).map(Number);
		if (name === 'translate') step.set(1, 0, a, 0, 1, b ?? 0, 0, 0, 1);
		else if (name === 'scale') step.set(a, 0, 0, 0, b ?? a, 0, 0, 0, 1);
		else if (name === 'rotate') {
			const r = (a * Math.PI) / 180;
			const x = b ?? 0;
			const y = c ?? 0;
			const [k, s] = [Math.cos(r), Math.sin(r)];
			step.set(k, -s, x - k * x + s * y, s, k, y - s * x - k * y, 0, 0, 1);
		} else continue;
		out.multiply(step);
	}
	return out;
}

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

// Draws the foe off the page once and takes the shapes out of the picture, so
// every foe the drawings cover is covered here too, with nothing by hand.
export function readFoe(foe: string): { plates: Plate[]; tint: number } {
	const host = document.createElement('div');
	host.innerHTML = renderToStaticMarkup(createElement(FoeArt, { foe, pose: 'idle', heat: 0, hurt: 1 }));
	const plates: Plate[] = [];
	const parts: Element[] = [];
	const loader = new SVGLoader();
	let at = 0;
	for (const path of host.querySelectorAll('path')) {
		at++;
		const kind = KINDS.find(([name]) => name && path.classList.contains(name))?.[1];
		if (!kind) continue;
		const matrix = new THREE.Matrix3();
		let part = -1;
		let crack = 0;
		for (let node: Element | null = path; node && node !== host; node = node.parentElement) {
			matrix.premultiply(matrixOf(node.getAttribute('transform')));
			if (css.part && node.classList.contains(css.part) && part < 0) {
				part = parts.indexOf(node);
				if (part < 0) part = parts.push(node) - 1;
			}
			if (css.cracks && node.parentElement?.classList.contains(css.cracks)) crack = Array.prototype.indexOf.call(node.parentElement.children, node) + 1;
		}
		const place = (p: THREE.Vector2) => {
			p.applyMatrix3(matrix);
			return p.set((p.x - 100) / 10, (GROUND - p.y) / 10);
		};
		const [shape] = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${path.getAttribute('d')}"/></svg>`).paths;
		if (!shape) continue;
		const lined = kind === 'seam' || crack > 0 || path.classList.contains(css.rod!);
		if (lined) {
			const width = kind === 'crack' ? 1.15 : path.classList.contains(css.crackBed!) ? 3.2 : Number(path.getAttribute('stroke-width') ?? 3);
			for (const sub of shape.subPaths) {
				const made = ribbon(sub.getPoints(4).map((p) => place(p.clone())), width / 10);
				if (made) plates.push({ kind, ...made, part, crack, path: at });
			}
		} else {
			for (const one of shape.toShapes()) {
				const { shape: outer, holes } = one.extractPoints(4);
				const ring = tidy(outer.map((p) => place(p.clone())), true);
				if (ring.length < 3 || area(ring) < 0.01) continue;
				plates.push({ kind, outer: ring, holes: holes.map((h) => tidy(h.map((p) => place(p.clone())), false)), part, crack, path: at });
			}
		}
	}
	return { plates, tint: { hot: 0, cold: 1, pale: 2 }[casting(foe).tint] };
}
