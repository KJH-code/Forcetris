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

// A square rod from one place to another. Nobody gets near enough to these to
// see that their edges are sharp.
export function rod(from: readonly [number, number, number], to: readonly [number, number, number], thick: number, look: Look = {}): THREE.BufferGeometry {
	// Hundreds of these go into a crane: straight to numbers.
	const along = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
	const long = Math.hypot(...along) || 1;
	const [ax, ay, az] = [along[0] / long, along[1] / long, along[2] / long];
	const flat = Math.hypot(ax, az);
	const h = thick / 2;
	// Across it, level; and across both.
	const [ux, uz] = flat > 0.001 ? [az / flat, -ax / flat] : [1, 0];
	const [vx, vy, vz] = [ay * uz, az * ux - ax * uz, -ay * ux];
	const corner = (end: readonly number[], i: number, j: number) => [end[0]! + (ux * i + vx * j) * h, end[1]! + vy * j * h, end[2]! + (uz * i + vz * j) * h];
	const round = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
	const low = round.map(([i, j]) => corner(from, i, j));
	const high = round.map(([i, j]) => corner(to, i, j));
	const pos: number[] = [];
	const nor: number[] = [];
	const face = (a: number[], b: number[], c: number[], d: number[], n: readonly number[]) => {
		pos.push(...a, ...b, ...c, ...a, ...c, ...d);
		for (let i = 0; i < 6; i++) nor.push(...n);
	};
	face(high[0]!, high[1]!, high[2]!, high[3]!, [ax, ay, az]);
	face(low[3]!, low[2]!, low[1]!, low[0]!, [-ax, -ay, -az]);
	const sides = [[-vx, -vy, -vz], [ux, 0, uz], [vx, vy, vz], [-ux, 0, -uz]];
	for (let i = 0; i < 4; i++) face(low[i]!, low[(i + 1) % 4]!, high[(i + 1) % 4]!, high[i]!, sides[i]!);
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
	return dress(geo, look);
}

// Four legs and the braces between them, straight up from the ground: `wide`
// at the foot and `top` at the head.
export function truss(tall: number, wide: number, top: number, bays: number, thick: number, look: Look = {}): THREE.BufferGeometry[] {
	const out: THREE.BufferGeometry[] = [];
	const half = (y: number) => (wide + (top - wide) * (y / tall)) / 2;
	const at = (corner: number, y: number): [number, number, number] => {
		const h = half(y);
		return [corner & 1 ? h : -h, y, corner & 2 ? h : -h];
	};
	for (let c = 0; c < 4; c++) out.push(rod(at(c, 0), at(c, tall), thick * 1.5, look));
	for (let i = 0; i < bays; i++) {
		const [low, high] = [(i / bays) * tall, ((i + 1) / bays) * tall];
		for (const [a, b] of [[0, 1], [2, 3], [0, 2], [1, 3]] as const) {
			out.push(rod(at(a, high), at(b, high), thick, look));
			out.push(i & 1 ? rod(at(a, low), at(b, high), thick * 0.8, look) : rod(at(b, low), at(a, high), thick * 0.8, look));
		}
	}
	return out;
}

// Turned on a lathe with few enough sides that they show.
export function turned(profile: readonly (readonly [number, number])[], sides: number, look: Look = {}): THREE.BufferGeometry {
	const geo = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), sides).toNonIndexed();
	geo.computeVertexNormals();
	return dress(geo, look);
}

// A horn, a rib, a pipe: a few flat sides along a bent line, `wide` across the
// bend and `deep` through it, both by how far along it is, 0..1.
export function sweep(path: THREE.Vector3[], sides: number, wide: (k: number) => number, deep: (k: number) => number, look: Look = {}, lit?: (k: number, side: number) => boolean): THREE.BufferGeometry {
	const rings = path.map((p, i) => {
		const along = path[Math.min(path.length - 1, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!).normalize();
		const out = new THREE.Vector3(-along.y, along.x, 0);
		if (out.lengthSq() < 0.01) out.set(1, 0, 0);
		out.normalize();
		const side = along.clone().cross(out);
		const k = i / (path.length - 1);
		return Array.from({ length: sides }, (_, n) => {
			const a = ((n + 0.5) / sides) * Math.PI * 2;
			return p.clone().addScaledVector(out, Math.cos(a) * wide(k)).addScaledVector(side, Math.sin(a) * deep(k));
		});
	});
	const pos: number[] = [];
	const glow: number[] = [];
	const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, hot: boolean) => {
		for (const v of [a, b, c, a, c, d]) pos.push(v.x, v.y, v.z);
		for (let i = 0; i < 6; i++) glow.push(hot ? 1 : 0);
	};
	for (let i = 0; i + 1 < rings.length; i++) {
		for (let n = 0; n < sides; n++) quad(rings[i]![n]!, rings[i]![(n + 1) % sides]!, rings[i + 1]![(n + 1) % sides]!, rings[i + 1]![n]!, !!lit?.(i / (rings.length - 1), n));
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	geo.computeVertexNormals();
	const out = dress(geo, look);
	if (lit) glow.forEach((hot, i) => out.attributes.aSurf!.setZ(i, hot * (look.glow ?? 0)));
	return out;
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
