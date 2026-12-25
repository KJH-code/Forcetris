import * as THREE from 'three';
import { type Corner, crackAt, type Cut, past, run, split } from './fracture';
import { Dice } from './math';
import { type Plate, type PlateKind, readFoe } from './plates';

export type Role = 'core' | 'limb' | 'foot' | 'crest' | 'jaw' | 'maw' | 'fangUp' | 'fangDown' | 'eye' | 'chunk';

export interface BoneInfo {
	role: Role;
	parent: number; // -1 hangs from the body itself.
	pivot: THREE.Vector3; // Where it is joined on, in the foe's own space.
	centre: THREE.Vector3;
	half: THREE.Vector3; // Its box, for when it falls to the floor.
	side: number; // -1..1, left to right.
	area: number;
	fresh: boolean; // Grown in this phase, so it has to come out first.
	bare: boolean; // Nothing but light: there is no iron here to fall off.
	touches: number[]; // The iron that iron of its own lies against.
	out: THREE.Vector2; // Chunks only: the way it comes off.
}

export interface Anatomy {
	geometry: THREE.BufferGeometry;
	bones: BoneInfo[];
	tint: number;
	width: number;
	height: number;
	top: number;
	core: number;
	mouth: THREE.Vector3;
}

interface Solid {
	plate: Plate;
	area: number;
	centre: THREE.Vector2;
	inset: THREE.Vector2[];
	insetHoles: THREE.Vector2[][];
	bevel: number;
	slope: THREE.Vector2;
	lift: number; // z of the front plane at the centre.
	thick: number;
	tris: number[][]; // Front faces: x y z of three corners, z before `lift`.
	samples: THREE.Vector2[];
	bone: number;
	support: number;
}

const METAL = new Set<PlateKind>(['iron', 'edge', 'shade']);
const inside = (p: THREE.Vector2, ring: THREE.Vector2[]) => {
	let hit = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const a = ring[i]!;
		const b = ring[j]!;
		if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
	}
	return hit;
};
const within = (p: THREE.Vector2, plate: Plate) => inside(p, plate.outer) && !plate.holes.some((h) => inside(p, h));

function inset(ring: THREE.Vector2[], by: number): THREE.Vector2[] {
	const n = ring.length;
	return ring.map((p, i) => {
		const a = ring[(i + n - 1) % n]!;
		const b = ring[(i + 1) % n]!;
		const e1 = p.clone().sub(a).normalize();
		const e2 = b.clone().sub(p).normalize();
		const m = new THREE.Vector2(-e1.y - e2.y, e1.x + e2.x);
		const len = m.length();
		if (len < 0.05) return p.clone();
		m.divideScalar(len);
		const cos = Math.max(0.38, -e1.y * m.x + e1.x * m.y);
		return p.clone().addScaledVector(m, by / cos);
	});
}

const cross = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function carve(plate: Plate): Solid {
	const { outer, holes, kind } = plate;
	const size = Math.abs(THREE.ShapeUtils.area(outer)) - holes.reduce((sum, h) => sum + Math.abs(THREE.ShapeUtils.area(h)), 0);
	let round = 0;
	for (let i = 0; i < outer.length; i++) round += outer[i]!.distanceTo(outer[(i + 1) % outer.length]!);
	const box = new THREE.Box2().setFromPoints(outer);
	const centre = box.getCenter(new THREE.Vector2());
	// The balance point sits better on lopsided plates than the box does.
	const mass = new THREE.Vector2();
	let total = 0;
	for (let i = 0; i < outer.length; i++) {
		const a = outer[i]!;
		const b = outer[(i + 1) % outer.length]!;
		const w = a.x * b.y - b.x * a.y;
		total += w;
		mass.x += (a.x + b.x) * w;
		mass.y += (a.y + b.y) * w;
	}
	if (Math.abs(total) > 0.01) centre.copy(mass.divideScalar(3 * total));

	let bevel = Math.min({ iron: 0.34, edge: 0.2, shade: 0.3, pit: 0.03, fire: 0.05, eye: 0.09, seam: 0.05 }[kind], (size / round) * 0.62);
	let ring = inset(outer, bevel);
	let ringHoles = holes.map((h) => inset(h, bevel));
	for (let tries = 0; tries < 5; tries++) {
		// An inset that turned inside out somewhere cannot be capped.
		const folded = ring.some((p, i) => {
			const q = ring[(i + 1) % ring.length]!;
			const o = outer[(i + 1) % outer.length]!.clone().sub(outer[i]!);
			return q.clone().sub(p).dot(o) < 0;
		});
		if (!folded) break;
		bevel *= 0.5;
		ring = inset(outer, bevel);
		ringHoles = holes.map((h) => inset(h, bevel));
	}

	const slope = new THREE.Vector2();
	if (kind === 'edge') slope.set(0, -0.34);
	else if (kind === 'shade') slope.set(-0.26 * Math.sign(centre.x || 1), 0.14);
	else if (kind === 'iron') slope.set(THREE.MathUtils.clamp(-centre.x * 0.035, -0.28, 0.28), THREE.MathUtils.clamp((8 - centre.y) * 0.02, -0.14, 0.14));
	if (size < 3) slope.multiplyScalar(0.6);

	const front = (p: THREE.Vector2) => slope.x * (p.x - centre.x) + slope.y * (p.y - centre.y);
	const tris: number[][] = [];
	const star = METAL.has(kind) && !holes.length && ring.length > 3 && ring.every((p, i) => cross(p, ring[(i + 1) % ring.length]!, centre) > 0.02);
	if (star) {
		// A cut stone: every side of the plate runs up to one point.
		const crown = Math.min(0.62, Math.sqrt(size) * 0.085);
		ring.forEach((p, i) => {
			const q = ring[(i + 1) % ring.length]!;
			tris.push([p.x, p.y, front(p), q.x, q.y, front(q), centre.x, centre.y, crown]);
		});
	} else {
		const all = [...ring, ...ringHoles.flat()];
		for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, ringHoles)) {
			const t = [all[a!]!, all[b!]!, all[c!]!];
			if (cross(t[0]!, t[1]!, t[2]!) < 0) t.reverse();
			tris.push(t.flatMap((p) => [p.x, p.y, front(p)]));
		}
	}

	const samples = [...outer.map((p) => p.clone().lerp(centre, 0.04)), ...ring.map((p) => p.clone().lerp(centre, 0.5))];
	for (let ix = 0; ix < 7; ix++) {
		for (let iy = 0; iy < 7; iy++) {
			samples.push(new THREE.Vector2(THREE.MathUtils.lerp(box.min.x, box.max.x, (ix + 0.5) / 7), THREE.MathUtils.lerp(box.min.y, box.max.y, (iy + 0.5) / 7)));
		}
	}
	return {
		plate, area: size, centre, inset: ring, insetHoles: ringHoles, bevel, slope, lift: 0, tris, bone: -1, support: -1,
		samples: samples.filter((p) => within(p, plate)),
		thick: { iron: 1.9, edge: 0.8, shade: 1.7, pit: 0.2, fire: 0.3, eye: 0.35, seam: 0.2 }[kind],
	};
}

function heightAt(s: Solid, p: THREE.Vector2): number {
	for (const t of s.tris) {
		const [ax, ay, az, bx, by, bz, cx, cy, cz] = t as [number, number, number, number, number, number, number, number, number];
		const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
		if (Math.abs(d) < 1e-9) continue;
		const u = ((by - cy) * (p.x - cx) + (cx - bx) * (p.y - cy)) / d;
		const v = ((cy - ay) * (p.x - cx) + (ax - cx) * (p.y - cy)) / d;
		if (u >= -0.01 && v >= -0.01 && u + v <= 1.01) return s.lift + u * az + v * bz + (1 - u - v) * cz;
	}
	return s.lift + s.slope.x * (p.x - s.centre.x) + s.slope.y * (p.y - s.centre.y);
}

const GAP: Record<PlateKind, number> = { iron: 0.5, edge: 0.3, shade: 0.4, pit: 0.05, fire: 0.07, eye: 0.16, seam: 0.05 };
const COLOR: Record<PlateKind, THREE.Color> = {
	iron: new THREE.Color('#85777b'), edge: new THREE.Color('#aa9ca0'), shade: new THREE.Color('#65595e'), pit: new THREE.Color('#050404'),
	fire: new THREE.Color('#331105'), eye: new THREE.Color('#332205'), seam: new THREE.Color('#331105'),
};

const RAW = new THREE.Color('#d8cdc8');
const V2 = new THREE.Vector2();
const flat = (s: Solid, p: THREE.Vector2) => s.lift + s.slope.x * (p.x - s.centre.x) + s.slope.y * (p.y - s.centre.y);

interface Break {
	cut: Cut;
	host: number; // The bone it comes away from, and the one it becomes.
	bone: number;
	area: number;
	carried: Solid[];
}

// Where this foe will come apart. Drawn from its name, so it always breaks the
// same way, and never through an eye, a mouth or a pattern it was drawn with.
function plan(foe: string, solids: Solid[], bones: BoneInfo[], first: number): Break[] {
	const out: Break[] = [];
	const hosts = bones.map((b, i) => [b.area, i] as const).filter(([a, i]) => i < first && a > 9).sort(([a], [b]) => b - a);
	const dice = new Dice([...foe].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7));
	for (const [area, host] of hosts) {
		if (out.length >= 9) break;
		const plates = solids.filter((s) => s.bone === host && METAL.has(s.plate.kind));
		const marks = solids.filter((s) => (s.bone === host && !METAL.has(s.plate.kind)) || bones[s.bone]!.parent === host);
		const points = plates.flatMap((s) => s.samples.map((p) => ({ p, w: s.area / s.samples.length, order: solids.indexOf(s) })));
		const whole = points.reduce((sum, { w }) => sum + w, 0);
		const box = new THREE.Box2().setFromPoints(points.map(({ p }) => p));
		const middle = box.getCenter(new THREE.Vector2());
		const reach = box.getSize(new THREE.Vector2()).length() / 2;
		// A point that something else is drawn over is a break nobody will see.
		const seen = points.map(({ p, order }) => !solids.some((t, k) => k > order && t.bone !== host && METAL.has(t.plate.kind) && within(p, t.plate)));
		const mine: Break[] = [];
		const most = area > 60 ? 3 : area > 30 ? 2 : 1;
		for (let round = 0; round < most && out.length < 9; round++) {
			let best: Break | null = null;
			let score = 0;
			for (let tries = 0; tries < 110; tries++) {
				const cut = crackAt(dice, middle, dice.span(0, Math.PI * 2), dice.span(0.05, 0.85) * reach, reach + 2);
				let gone = 0;
				let shown = 0;
				let clear = true;
				points.forEach(({ p, w }, i) => {
					if (!clear || past(cut, p.x, p.y) < 0) return;
					if (mine.some((m) => past(m.cut, p.x, p.y) > -0.5)) clear = false;
					gone += w;
					if (seen[i]) shown += w;
				});
				const part = gone / whole;
				if (!clear || part < (area > 60 ? 0.045 : 0.1) || part > 0.36) continue;
				const carried: Solid[] = [];
				for (const m of marks) {
					const depth = [...m.plate.outer, ...m.samples].map((p) => past(cut, p.x, p.y));
					if (Math.max(...depth) < -0.18) continue;
					if (m.bone === host && Math.min(...depth) > 0.18) carried.push(m);
					else {
						clear = false;
						break;
					}
				}
				if (!clear) continue;
				const worth = shown * (1.25 - Math.abs(part - 0.22) * 2.4);
				if (worth > score) {
					score = worth;
					best = { cut, host, bone: -1, area: gone, carried };
				}
			}
			if (!best || score < 1.6) break;
			mine.push(best);
			out.push(best);
		}
	}
	return out;
}

// The two torn faces of a break, one for each side. They are the same surface
// seen from either side, so closed there is nothing to see.
function crust(s: Solid, runs: [THREE.Vector2, THREE.Vector2][], cut: Cut, back: number, dice: Dice): { body: Corner[][]; piece: Corner[][] } {
	const body: Corner[][] = [];
	const piece: Corner[][] = [];
	const rows = s.thick > 1 ? 3 : 1;
	const tops = new Map<string, Corner[]>();
	const column = (p: THREE.Vector2): Corner[] => {
		const key = `${p.x.toFixed(3)} ${p.y.toFixed(3)}`;
		let made = tops.get(key);
		if (made) return made;
		let edge = 9;
		const { outer } = s.plate;
		for (let i = 0; i < outer.length; i++) {
			const a = outer[i]!;
			const b = outer[(i + 1) % outer.length]!;
			const k = THREE.MathUtils.clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / a.distanceToSquared(b), 0, 1);
			edge = Math.min(edge, Math.hypot(a.x + (b.x - a.x) * k - p.x, a.y + (b.y - a.y) * k - p.y));
		}
		const top = heightAt(s, p) - Math.max(0, s.bevel - edge) - 0.012;
		made = [];
		for (let r = 0; r <= rows; r++) {
			const k = r / rows;
			// Torn, not sawn: the middle of the face wanders.
			const wander = r && r < rows ? dice.jit(0.2) : 0;
			made.push([p.x + cut.n.x * wander, p.y + cut.n.y * wander, top + (back - top) * k, r ? 0 : 1, 1, 0.12 + k * 0.85]);
		}
		tops.set(key, made);
		return made;
	};
	for (const [p, q] of runs) {
		const a = column(p);
		const b = column(q);
		for (let r = 0; r < rows; r++) {
			const [a0, a1, b0, b1] = [a[r]!, a[r + 1]!, b[r]!, b[r + 1]!];
			body.push([a0, b0, b1], [a0, b1, a1]);
			piece.push([a0, b1, b0], [a0, a1, b1]);
		}
	}
	// The body's face looks toward the piece, the piece's back at the body.
	const [t] = body;
	if (t) {
		const nx = (t[1]![1]! - t[0]![1]!) * (t[2]![2]! - t[0]![2]!) - (t[1]![2]! - t[0]![2]!) * (t[2]![1]! - t[0]![1]!);
		const ny = (t[1]![2]! - t[0]![2]!) * (t[2]![0]! - t[0]![0]!) - (t[1]![0]! - t[0]![0]!) * (t[2]![2]! - t[0]![2]!);
		if (nx * cut.n.x + ny * cut.n.y < 0) return { body: piece, piece: body };
	}
	return { body, piece };
}

// Who holds whom up, read off a coarse print of the finished iron.
function neighbours(pos: number[], surf: number[], skin: number[], bones: BoneInfo[]): void {
	const CELL = 0.36;
	const WIDE = 128;
	const print = new Map<number, Set<number>>();
	for (let i = 0; i < skin.length; i += 3) {
		if (surf[i * 4 + 2]! > 0) continue;
		const at = i * 3;
		const [ax, ay, bx, by, cx, cy] = [pos[at]!, pos[at + 1]!, pos[at + 3]!, pos[at + 4]!, pos[at + 6]!, pos[at + 7]!].map((v) => v / CELL) as [number, number, number, number, number, number];
		const full = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
		if (Math.abs(full) < 1e-4) continue;
		for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++) {
			for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
				const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / full;
				const v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / full;
				if (u < -0.05 || v < -0.05 || u + v > 1.05) continue;
				const key = (y + 20) * WIDE + x + WIDE / 2;
				let who = print.get(key);
				if (!who) print.set(key, (who = new Set()));
				who.add(skin[i]!);
			}
		}
	}
	const pairs = bones.map(() => new Set<number>());
	for (const [key, who] of print) {
		for (const next of [who, print.get(key + 1), print.get(key + WIDE)]) {
			if (next) for (const a of who) for (const b of next) if (a !== b) pairs[a]!.add(b), pairs[b]!.add(a);
		}
	}
	bones.forEach((bone, i) => (bone.touches = [...pairs[i]!]));
}

export function buildFoe(foe: string, which = 0, phase = 0): Anatomy {
	const { plates, tint } = readFoe(foe, which, phase);
	const solids = plates.map(carve);

	// Painter's order becomes depth: each shape rests on whatever is under it.
	solids.forEach((s, at) => {
		let lift = -1e9;
		let low = 1e9;
		for (let k = 0; k < at; k++) {
			const t = solids[k]!;
			let touching = false;
			for (const p of s.samples) {
				if (!within(p, t.plate)) continue;
				touching = true;
				const h = heightAt(t, p);
				lift = Math.max(lift, h - heightAt(s, p) + GAP[s.plate.kind]);
				low = Math.min(low, h - heightAt(s, p));
			}
			for (const p of t.samples) {
				if (!within(p, s.plate)) continue;
				lift = Math.max(lift, heightAt(t, p) - heightAt(s, p) + GAP[s.plate.kind]);
				touching = true;
			}
			if (touching) s.thick = Math.max(s.thick, Math.min(2.4, lift - low + 0.25));
		}
		s.lift = lift > -1e8 ? lift : 0;
	});

	// Which shapes move as one. Metal that barely touches the rest of its part
	// is a limb of its own; light belongs to the metal it is cut into.
	const bones: BoneInfo[] = [];
	const partOf: number[] = [];
	const grow = (s: Solid, role: Role, parent = -1) => {
		partOf.push(s.plate.part);
		return bones.push({ role, parent, pivot: new THREE.Vector3(), centre: new THREE.Vector3(), half: new THREE.Vector3(), side: 0, area: 0, fresh: s.plate.fresh, bare: false, touches: [], out: new THREE.Vector2() }) - 1;
	};
	solids.forEach((s, at) => {
		let best = -1;
		let most = 0;
		for (let k = at - 1; k >= 0; k--) {
			const t = solids[k]!;
			if (t.plate.part !== s.plate.part) continue;
			const cover = s.samples.filter((p) => within(p, t.plate)).length / Math.max(1, s.samples.length);
			if (cover > most + 0.15) {
				most = cover;
				best = k;
			}
		}
		s.support = best;
		const metal = METAL.has(s.plate.kind);
		if (best >= 0 && (!metal || most > 0.3)) s.bone = solids[best]!.bone;
		else if (!metal) {
			const mate = solids.findIndex((t) => t !== s && t.bone >= 0 && t.plate.part === s.plate.part);
			s.bone = mate >= 0 ? solids[mate]!.bone : grow(s, 'limb');
		} else {
			const mate = solids[at - 1];
			s.bone = mate && mate.plate.path === s.plate.path ? mate.bone : grow(s, 'limb');
		}
	});
	for (const s of solids) bones[s.bone]!.area += s.area;
	bones.forEach((b, i) => (b.bare = !solids.some((s) => s.bone === i && METAL.has(s.plate.kind))));

	let core = 0;
	bones.forEach((b, i) => {
		if (b.area > bones[core]!.area) core = i;
	});
	const eyed = new Set(solids.filter((s) => s.plate.kind === 'eye').map((s) => s.plate.part));
	const first = bones.length;
	const mainOf = new Map<number, number>();
	for (let i = 0; i < first; i++) {
		const part = partOf[i]!;
		const now = mainOf.get(part);
		if (now === undefined || bones[i]!.area > bones[now]!.area) mainOf.set(part, i);
	}

	// Mouths, fangs and eyes get joints of their own inside the head.
	let mouth: THREE.Vector2 | null = null;
	let mouthSize = 0;
	for (const pit of solids.filter((s) => s.plate.kind === 'pit' && s.area > 4)) {
		const fires = solids.filter((s) => s.plate.kind === 'fire' && s.bone === pit.bone && within(s.centre, pit.plate));
		const fangs = solids.filter((s) => s.plate.kind === 'edge' && s.bone === pit.bone && s.area < 5 && s.samples.filter((p) => within(p, pit.plate)).length > s.samples.length * 0.4);
		if (!fires.length) continue;
		const maw = grow(pit, 'maw', pit.bone);
		for (const f of fires) f.bone = maw;
		for (const f of fangs) f.bone = grow(f, f.centre.y > pit.centre.y ? 'fangUp' : 'fangDown', pit.bone);
		if (pit.area > mouthSize) {
			mouthSize = pit.area;
			mouth = pit.centre;
		}
	}
	for (const s of solids) if (s.plate.kind === 'eye') s.bone = grow(s, 'eye', s.bone);

	const cuts = plan(foe, solids, bones, first);
	const jointed = bones.length;
	for (const c of cuts) {
		c.bone = grow(solids[0]!, 'chunk', c.host);
		bones[c.bone]!.area = c.area;
		bones[c.bone]!.out.copy(c.cut.n);
		for (const s of c.carried) s.bone = c.bone;
	}

	const box = new THREE.Box3();
	const all = new THREE.Box3();
	const p3 = new THREE.Vector3();
	const heart = new THREE.Vector2();
	bones.forEach((b, i) => {
		if (i >= jointed) return;
		box.makeEmpty();
		for (const s of solids) {
			if (s.bone !== i) continue;
			for (const p of s.plate.outer) {
				box.expandByPoint(p3.set(p.x, p.y, heightAt(s, p)));
				box.expandByPoint(p3.set(p.x, p.y, heightAt(s, p) - s.thick));
			}
		}
		if (box.isEmpty()) box.setFromCenterAndSize(p3.set(0, 8, 0), new THREE.Vector3(1, 1, 1));
		all.union(box);
		box.getCenter(b.centre);
		box.getSize(b.half).multiplyScalar(0.5);
	});
	const middle = bones[core]!;
	heart.set(middle.centre.x, middle.centre.y);
	const reach = Math.max(all.max.x, -all.min.x);
	bones.forEach((b, i) => {
		if (i >= jointed) return;
		b.side = THREE.MathUtils.clamp(b.centre.x / reach, -1, 1);
		if (i >= first) {
			b.pivot.copy(b.centre);
			if (b.role === 'fangUp') b.pivot.y += b.half.y;
			if (b.role === 'fangDown') b.pivot.y -= b.half.y;
			return;
		}
		const part = partOf[i]!;
		const main = mainOf.get(part)!;
		const headed = eyed.has(part);
		if (i === core) b.role = 'core';
		else if (b.centre.y - b.half.y < 1 && b.centre.y < heart.y && b.centre.y + b.half.y < heart.y + 4 && !headed) b.role = 'foot';
		else if (b.centre.y > heart.y + middle.half.y * 0.55 && Math.abs(b.side) < 0.6) b.role = 'crest';
		if (headed && i !== main) {
			b.parent = main;
			const eye = bones.find((e, k) => k >= first && e.role === 'eye' && partOf[k] === part);
			if (eye && b.centre.y < eye.centre.y && b.role !== 'foot') b.role = 'jaw';
			else if (b.role !== 'foot') b.role = 'crest';
		}
		// Joined at the side nearest whatever it hangs from.
		const from = b.parent >= 0 ? bones[b.parent]! : middle;
		b.pivot.copy(b.centre);
		if (i !== core) {
			b.pivot.x += THREE.MathUtils.clamp(from.centre.x - b.centre.x, -b.half.x, b.half.x) * 0.75;
			b.pivot.y += THREE.MathUtils.clamp(from.centre.y - b.centre.y, -b.half.y, b.half.y) * 0.75;
		}
	});

	const pos: number[] = [];
	const color: number[] = [];
	const surf: number[] = [];
	const skin: number[] = [];
	for (const s of solids) {
		const { kind } = s.plate;
		const tone = COLOR[kind];
		const glow = kind === 'eye' ? 2 : kind === 'fire' ? 1 : kind === 'seam' ? 0.9 : 0;
		const back = s.lift - s.thick;
		let tris: Corner[][] = s.tris.map((t) => [0, 3, 6].map((k) => [t[k]!, t[k + 1]!, t[k + 2]! + s.lift, 0, 1]));
		const rim = (ring: THREE.Vector2[], cap: THREE.Vector2[]) => {
			for (let i = 0; i < ring.length; i++) {
				const j = (i + 1) % ring.length;
				const [a, b, u, v] = [ring[i]!, ring[j]!, cap[i]!, cap[j]!];
				const za = Math.max(back, flat(s, a) - s.bevel);
				const zb = Math.max(back, flat(s, b) - s.bevel);
				const [top, end, cu, cv]: Corner[] = [[a.x, a.y, za, 1, 1], [b.x, b.y, zb, 1, 1], [u.x, u.y, flat(s, u), 1, 1], [v.x, v.y, flat(s, v), 1, 1]];
				const [wall, turn]: Corner[] = [[a.x, a.y, za, 0.2, 0.8], [b.x, b.y, zb, 0.2, 0.8]];
				const [la, lb]: Corner[] = [[a.x, a.y, back, 0, 0.12], [b.x, b.y, back, 0, 0.12]];
				tris.push([top!, end!, cv!], [top!, cv!, cu!], [la!, lb!, turn!], [la!, turn!, wall!]);
			}
		};
		rim(s.plate.outer, s.inset);
		s.plate.holes.forEach((h, i) => rim(h, s.insetHoles[i]!));
		const emit = (list: Corner[][], bone: number, tone: THREE.Color, shine: number, deep = 0) => {
			for (const t of list) {
				for (const p of t) {
					pos.push(p[0]!, p[1]!, p[2]!);
					color.push(tone.r, tone.g, tone.b);
					surf.push(p[3]!, p[4]!, shine, deep || (p[5] ?? 0));
					skin.push(bone);
				}
			}
		};
		if (METAL.has(kind)) {
			const mine = cuts.filter((c) => c.host === s.bone);
			mine.forEach((c, at) => {
				const { off, rest } = split(tris, c.cut);
				if (!off.length) return;
				emit(off, c.bone, tone, glow);
				tris = rest;
				const taken = mine.slice(0, at);
				const solid = (p: THREE.Vector2) => within(p, s.plate) && taken.every((k) => past(k.cut, p.x, p.y) < 0);
				const face = crust(s, run(c.cut, solid), c.cut, back, new Dice(at * 31 + s.plate.path));
				emit(face.body, s.bone, RAW, 0);
				emit(face.piece, c.bone, RAW, 0);
				// What was burning under the plate all along.
				if (kind !== 'edge') {
					const { off: bed } = split(s.tris.map((t) => [0, 3, 6].map((k) => [t[k]!, t[k + 1]!, back + 0.25 + (flat(s, V2.set(t[k]!, t[k + 1]!)) - s.lift) * 0.6, 0, 1])), c.cut, 0.8);
					emit(bed, s.bone, COLOR.pit, 0, 2);
				}
			});
		}
		emit(tris, s.bone, tone, glow);
	}
	// A chunk turns about its own middle, wherever the break left that.
	for (let i = jointed; i < bones.length; i++) {
		box.makeEmpty();
		for (let k = 0; k < skin.length; k++) if (skin[k] === i) box.expandByPoint(p3.set(pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!));
		if (box.isEmpty()) box.setFromCenterAndSize(bones[bones[i]!.parent]!.centre, new THREE.Vector3(0.1, 0.1, 0.1));
		const b = bones[i]!;
		box.getCenter(b.centre);
		box.getSize(b.half).multiplyScalar(0.5);
		b.pivot.copy(b.centre);
		b.side = THREE.MathUtils.clamp(b.centre.x / reach, -1, 1);
	}
	neighbours(pos, surf, skin, bones);
	const n = skin.length;
	const index = new Uint16Array(n * 4);
	const weight = new Float32Array(n * 4);
	skin.forEach((b, i) => {
		index[i * 4] = b;
		weight[i * 4] = 1;
	});
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
	geometry.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 4));
	geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
	geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
	geometry.computeVertexNormals();

	return {
		geometry, bones, tint, core,
		width: all.max.x - all.min.x,
		height: all.max.y,
		top: all.max.y,
		mouth: new THREE.Vector3(mouth?.x ?? heart.x, mouth?.y ?? heart.y, all.max.z + 0.6),
	};
}
