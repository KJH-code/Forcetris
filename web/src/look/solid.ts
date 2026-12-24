import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Look {
	color?: string;
	glow?: number;
	ao?: number;
	at?: [number, number, number];
	turn?: [number, number, number];
}

// Everything the hall is built from carries its own colour and glow, so a
// whole room can go to the card as one mesh.
export function dress(geo: THREE.BufferGeometry, { color = '#4a4145', glow = 0, ao = 1, at, turn }: Look, wear?: (i: number) => number): THREE.BufferGeometry {
	const out = geo.index ? geo.toNonIndexed() : geo;
	for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
	if (turn) out.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)));
	if (at) out.translate(...at);
	const n = out.attributes.position!.count;
	const c = new THREE.Color(color);
	const col = new Float32Array(n * 3);
	const surf = new Float32Array(n * 4);
	for (let i = 0; i < n; i++) {
		col.set([c.r, c.g, c.b], i * 3);
		surf.set([wear ? wear(i) : 0, ao, glow, 0], i * 4);
	}
	out.setAttribute('color', new THREE.BufferAttribute(col, 3));
	out.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4));
	return out;
}

// A cast bar: a box whose edges have been knocked off, and shine for it.
export function bar(w: number, h: number, d: number, bevel: number, look: Look = {}): THREE.BufferGeometry {
	const b = Math.min(bevel, w / 2.2, h / 2.2, d / 2.2);
	const pos: number[] = [];
	const worn: number[] = [];
	const size = [w / 2, h / 2, d / 2];
	const point = (corner: number, axis: number) =>
		size.map((s, k) => (corner & (1 << k) ? 1 : -1) * (k === axis ? s : s - b));
	const a = new THREE.Vector3();
	const e = new THREE.Vector3();
	const f = new THREE.Vector3();
	const tri = (p: number[], q: number[], r: number[], wear: number) => {
		a.fromArray(p);
		e.fromArray(q).sub(a);
		f.fromArray(r).sub(a);
		const flip = e.cross(f).dot(a) < 0;
		for (const v of flip ? [p, r, q] : [p, q, r]) {
			pos.push(...v);
			worn.push(wear);
		}
	};
	for (let axis = 0; axis < 3; axis++) {
		const u = 1 << ((axis + 1) % 3);
		const v = 1 << ((axis + 2) % 3);
		for (const s of [0, 1 << axis]) {
			const [p, q, r, t] = [point(s, axis), point(s | u, axis), point(s | u | v, axis), point(s | v, axis)];
			tri(p, q, r, 0);
			tri(p, r, t, 0);
		}
		// The four edges that run along this axis.
		const [bx, cx] = [(axis + 1) % 3, (axis + 2) % 3];
		for (const s of [0, u, v, u | v]) {
			const [p, q, r, t] = [point(s, bx), point(s | (1 << axis), bx), point(s | (1 << axis), cx), point(s, cx)];
			tri(p, q, r, 1);
			tri(p, r, t, 1);
		}
	}
	for (let c = 0; c < 8; c++) tri(point(c, 0), point(c, 1), point(c, 2), 1);
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	geo.computeVertexNormals();
	return dress(geo, look, (i) => worn[i]!);
}

export const weld = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts)!;

// The unit block, as corner signs and bevel directions (see iron.ts). No back.
export function blockGeometry(): THREE.BufferGeometry {
	const pos: number[] = [];
	const nor: number[] = [];
	const a = new THREE.Vector3();
	const e = new THREE.Vector3();
	const f = new THREE.Vector3();
	const spot = (corner: number, axis: number) => [0, 1, 2].map((k) => (corner & (1 << k) ? 1 : -1) * (k === axis ? 1 : 0.8));
	const tri = (...v: [number, number][]) => {
		const [p, q, r] = v.map(([c, ax]) => spot(c, ax)) as [number[], number[], number[]];
		a.fromArray(p);
		e.fromArray(q).sub(a);
		f.fromArray(r).sub(a);
		if (e.cross(f).dot(a) < 0) v.reverse();
		for (const [c, ax] of v) {
			pos.push(c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1);
			nor.push(...[0, 1, 2].map((k) => (k === ax ? (c & (1 << k) ? 1 : -1) : 0)));
		}
	};
	for (let axis = 0; axis < 3; axis++) {
		const u = 1 << ((axis + 1) % 3);
		const v = 1 << ((axis + 2) % 3);
		for (const s of [0, 1 << axis]) {
			if (axis === 2 && s === 0) continue;
			tri([s, axis], [s | u, axis], [s | u | v, axis]);
			tri([s, axis], [s | u | v, axis], [s | v, axis]);
		}
		const [bx, cx] = [(axis + 1) % 3, (axis + 2) % 3];
		for (const s of [0, u, v, u | v]) {
			const t = s | (1 << axis);
			tri([s, bx], [t, bx], [t, cx]);
			tri([s, bx], [t, cx], [s, cx]);
		}
	}
	for (let c = 0; c < 8; c++) tri([c, 0], [c, 1], [c, 2]);
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
	return geo;
}
