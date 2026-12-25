import * as THREE from 'three';
import type { Anatomy } from './anatomy';
import type { Foe } from './foe';
import { iron } from './iron';
import { clamp, Dice, mix, smooth } from './math';
import { bar, sweep, turned, weld } from './solid';

const GRAVITY = 62;
const GOLD = '#e8a030';
const BRIGHT = '#ffd98a';
const CELL = 0.25;

interface Seat {
	bone: number; // What it goes about with.
	at: THREE.Vector3;
	wide: number; // Half of it, across and through the head.
	deep: number;
}

// Round the head as low as it will go without coming down over the eyes:
// where the iron over them is first as wide as a crown. Horns and spikes stand
// up through the middle of it.
const seats = new WeakMap<Anatomy, Seat>();
export function seat(body: Anatomy): Seat {
	const known = seats.get(body);
	if (known) return known;
	// Of several heads the highest, and of its eyes the ones that are eyes and
	// not a pattern on a wing.
	const all = body.bones.filter(({ role }) => role === 'eye');
	const high = all.reduce((best, one) => (!best || one.centre.y > best.centre.y + 1 ? one : best), all[0]);
	const small = Math.min(...all.map(({ half }) => half.y));
	const eyes = all.filter(({ parent, half, centre }) => parent === high!.parent && half.y < small * 1.7 && Math.abs(centre.x - high!.centre.x) < 9);
	const main = body.bones[body.core]!;
	const middle = eyes.length ? eyes.reduce((sum, { centre }) => sum + centre.x, 0) / eyes.length : main.centre.x;
	const brow = eyes.length ? Math.max(...eyes.map(({ centre, half }) => centre.y + half.y)) : main.centre.y + main.half.y * 0.4;
	const bone = eyes.length ? eyes[0]!.parent : body.core;
	const head = new Set(body.bones.flatMap(({ role, parent }, i) => (i === bone || (parent === bone && role === 'chunk') || role === 'core' || role === 'crest' ? [i] : [])));

	// A print of the head from in front: how far forward and back it goes.
	const rows = Math.ceil((body.top - brow) / CELL) + 4;
	const COLS = 96;
	const front = new Float32Array(rows * COLS).fill(-99);
	const back = new Float32Array(rows * COLS).fill(99);
	const { position, aSurf, skinIndex } = body.geometry.attributes as Record<string, THREE.BufferAttribute>;
	const v = [0, 1, 2].map(() => new THREE.Vector3());
	for (let i = 0; i < position!.count; i += 3) {
		if (aSurf!.getZ(i) > 0 || !head.has(skinIndex!.getX(i))) continue;
		v.forEach((one, k) => one.fromBufferAttribute(position!, i + k));
		if (Math.max(v[0]!.y, v[1]!.y, v[2]!.y) < brow) continue;
		const long = Math.max(v[0]!.distanceTo(v[1]!), v[0]!.distanceTo(v[2]!), v[1]!.distanceTo(v[2]!));
		const n = Math.min(40, Math.ceil(long / CELL) + 1);
		for (let a = 0; a <= n; a++) {
			for (let b = 0; a + b <= n; b++) {
				const [p, q] = [a / n, b / n];
				const y = v[0]!.y + (v[1]!.y - v[0]!.y) * p + (v[2]!.y - v[0]!.y) * q;
				const row = Math.floor((y - brow) / CELL);
				const col = Math.floor((v[0]!.x + (v[1]!.x - v[0]!.x) * p + (v[2]!.x - v[0]!.x) * q - middle) / CELL) + COLS / 2;
				if (row < 0 || row >= rows || col < 0 || col >= COLS) continue;
				const z = v[0]!.z + (v[1]!.z - v[0]!.z) * p + (v[2]!.z - v[0]!.z) * q;
				const at = row * COLS + col;
				front[at] = Math.max(front[at]!, z);
				back[at] = Math.min(back[at]!, z);
			}
		}
	}
	const span = (row: number) => {
		const full = (col: number) => front[row * COLS + col]! > -98;
		// A gap down the middle of it is not the end of it.
		const start = [0, 1, -1, 2, -2, 3, -3, 4, -4].find((d) => full(COLS / 2 + d));
		if (start === undefined) return null;
		let [a, b] = [COLS / 2 + start, COLS / 2 + start];
		while (a > 3 && (full(a - 1) || full(a - 2) || full(a - 4))) a--;
		while (b < COLS - 4 && (full(b + 1) || full(b + 2) || full(b + 4))) b++;
		let [near, far] = [-99, 99];
		for (let col = a; col <= b; col++) {
			near = Math.max(near, front[row * COLS + col]!);
			if (full(col)) far = Math.min(far, back[row * COLS + col]!);
		}
		return { x: ((a + b) / 2 + 0.5 - COLS / 2) * CELL, wide: ((b - a + 1) * CELL) / 2, near, far };
	};
	let made: Seat | null = null;
	let spare: Seat | null = null;
	for (let row = rows - 1; row >= 1 && !made; row--) {
		const one = span(row);
		if (!one) continue;
		const wide = clamp(one.wide + 0.4, 2.3, 3.3);
		// In front of all the iron it goes past.
		for (let up = row; up < Math.min(rows, row + 6); up++) one.near = Math.max(one.near, span(up)?.near ?? -99);
		const deep = clamp((one.near - one.far) / 2 + 0.4, 1.6, 2.4);
		const here = { bone, at: new THREE.Vector3(middle + clamp(one.x, -1.2, 1.2), brow + (row - 0.5) * CELL, one.near + 0.45 - deep), wide, deep };
		spare = here;
		if (one.wide >= 1.7) made = here;
	}
	made ??= spare ?? { bone, at: new THREE.Vector3(middle, body.top, 0), wide: 2.4, deep: 1.7 };
	seats.set(body, made);
	return made;
}

// One size of it, a unit from the middle to the band.
let shape: THREE.BufferGeometry | null = null;
function forged(): THREE.BufferGeometry {
	const parts: THREE.BufferGeometry[] = [];
	const N = 14;
	const band = (low: number, high: number, r: number, thick: number, color: string) => turned([[r - thick, low], [r, low], [r + 0.02, (low + high) / 2], [r, high], [r - thick, high], [r - thick, low]], N, { color });
	parts.push(band(0, 0.36, 1, 0.14, GOLD), band(-0.05, 0.05, 1.07, 0.2, BRIGHT), band(0.32, 0.41, 1.05, 0.18, BRIGHT));
	for (let i = 0; i < 7; i++) {
		const a = ((i + 0.5) / 7) * Math.PI * 2 + Math.PI / 2 + Math.PI / 7;
		const tall = i % 2 ? 0.8 : 1.12;
		const [c, s] = [Math.cos(a), Math.sin(a)];
		// Leaning out a little, and a ball on every point.
		const path = [0.3, 0.55, 0.8, 1].map((k) => new THREE.Vector3(c * (0.94 + k * 0.16), 0.36 + (k - 0.3) * tall, s * (0.94 + k * 0.16)));
		parts.push(sweep(path, 4, (k) => mix(0.3, 0.05, k), (k) => mix(0.13, 0.05, k), { color: GOLD }));
		const tip = path[3]!;
		parts.push(turned([[0, -0.1], [0.1, -0.03], [0.1, 0.05], [0, 0.12]], 6, { color: BRIGHT, at: [tip.x, tip.y + 0.05, tip.z] }));
		parts.push(bar(0.17, 0.17, 0.1, 0.04, { glow: 0.82, turn: [0, 0, Math.PI / 4], at: [0, 0, 0] }).applyMatrix4(new THREE.Matrix4().makeRotationY(-a + Math.PI / 2).setPosition(c * 1.02, 0.19, s * 1.02)));
	}
	return weld(parts);
}

const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const V = new THREE.Vector3();
const TILT = new THREE.Quaternion();
const E = new THREE.Euler();

// What an elite wears. It only lies there: a head that drops leaves it behind
// for a moment, and a head that is gone lets it fall and roll away.
export class Crown {
	readonly mesh: THREE.Mesh;
	private free = false;
	private y = 0;
	private vy = 0;
	private v = new THREE.Vector3();
	private roll = 0;
	private lean = 0; // From on its rim, 0, to flat on the floor.
	private age = 0;
	private size = 1;
	private tip: number;
	private fresh = true;
	onRing: ((at: THREE.Vector3, force: number) => void) | null = null;

	constructor(seed: number) {
		shape ??= forged();
		const mat = iron({ kind: 'plain', rough: 0.32, metal: 0.6, grain: 0.5 });
		mat.envMapIntensity = 1.3;
		// Gold just off the fire: it is told from iron in the dark as well.
		mat.emissive.set('#ff8c12');
		mat.emissiveIntensity = 0.42;
		this.mesh = new THREE.Mesh(shape, mat);
		this.mesh.castShadow = true;
		this.tip = new Dice(seed).jit(0.07);
	}
	dispose(): void {
		this.mesh.geometry.dispose();
		(this.mesh.material as THREE.Material).dispose();
	}

	step(dt: number, foe: Foe): void {
		this.mesh.visible = foe.mesh.visible;
		if (!this.free && foe.state === 'dead') this.drop(foe);
		if (this.free) return this.fall(dt, foe.home.y);
		const { bone, at, wide, deep } = seat(foe.body);
		foe.boneMatrix(bone).decompose(V, Q, S);
		const { mesh } = this;
		mesh.position.copy(at).applyMatrix4(foe.boneMatrix(bone));
		const rest = mesh.position.y;
		if (this.fresh || rest >= this.y || dt <= 0) {
			this.vy = this.fresh || dt <= 0 ? 0 : clamp((rest - this.y) / dt, 0, 16);
			this.y = rest;
			this.fresh = false;
		} else {
			this.vy -= GRAVITY * 1.4 * dt;
			this.y = Math.max(rest, this.y + this.vy * dt);
			this.vy = this.y === rest ? 0 : this.vy;
		}
		mesh.position.y = Math.min(this.y, rest + 1.6 * foe.scale);
		this.y = mesh.position.y;
		// Seen from a little above, so that it is a ring and not a stripe.
		mesh.quaternion.copy(Q).multiply(TILT.setFromEuler(E.set(0.2, 0, this.tip)));
		this.size = foe.scale * wide;
		mesh.scale.set(foe.scale * wide, foe.scale * mix(wide, 2.4, 0.5), foe.scale * deep);
	}

	private drop(foe: Foe): void {
		this.free = true;
		this.age = 0;
		const side = Math.sign(foe.home.x) || 1;
		// Up over what is left of it, down in front, and off towards the board:
		// the other way is out of the picture.
		this.v.set(-side * 3.4, 19, 0.5);
		this.roll = 0;
		this.lean = 0.2;
	}
	private fall(dt: number, floor: number): void {
		const { mesh, v, size } = this;
		this.age += dt;
		v.y -= GRAVITY * 0.82 * dt;
		mesh.position.addScaledVector(v, dt);
		// Round again by the time it is on its rim.
		mesh.scale.lerp(S.setScalar(size), 1 - Math.exp(-dt * 9));
		const over = smooth(1.15, 1.75, this.age);
		this.lean = Math.max(this.lean * Math.exp(-dt * 3), over * (Math.PI / 2 - 0.02));
		const low = floor + size * (Math.cos(this.lean) * 1.05 + 0.03);
		if (mesh.position.y < low) {
			mesh.position.y = low;
			if (v.y < -4) {
				this.onRing?.(V.copy(mesh.position).setY(floor), clamp(-v.y / 24));
				v.y *= -0.42;
			} else v.y = 0;
			v.z *= Math.exp(-dt * 5);
			v.x *= Math.exp(-dt * (0.5 + over * 6));
		}
		this.roll -= (v.x / size) * dt;
		// Its hole towards whoever is looking, and round and round as it settles.
		const wobble = over * (1 - smooth(1.7, 2.3, this.age));
		E.set(Math.PI / 2 - this.lean + Math.sin(this.age * 24) * 0.12 * wobble, 0.5 * (1 - over), Math.cos(this.age * 24) * 0.12 * wobble, 'XYZ');
		mesh.quaternion.setFromEuler(E).multiply(Q.setFromAxisAngle(V.set(0, 1, 0), this.roll));
	}
}
