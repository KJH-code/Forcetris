import * as THREE from 'three';
import type { Foe } from './foe';
import type { Sparks } from './fx';
import { clamp, mix, smooth } from './math';
import { dress } from './solid';
import { Cast, type Flight, Weapon } from './weapon';

export const STRANDS = 5;
const LINKS = 84; // The most there are of them in one.
const FREE = 12; // Bends in it on the way over,
const ROUND = 30; // and round the foe.
const PITCH = 1.02; // From one link to the next, a link being 1.5 long.
const TAUT = 0.3; // Seconds it is pulled at,
const HOME = 0.26; // and until it is back where it came from.
const LOOSE = 150;

const V = new THREE.Vector3();
const U = new THREE.Vector3();
const T = new THREE.Vector3();
const N = new THREE.Vector3();
const B = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();

// One link along x, bent out of a round bar and shut where it was welded.
function link(): THREE.BufferGeometry {
	const BENDS = 12;
	const SIDES = 5;
	const r = 0.19;
	const at = (i: number, n: number): [number, number, number] => {
		const a = (i / BENDS) * Math.PI * 2;
		const [c, s] = [Math.cos(a), Math.sin(a)];
		const b = (n / SIDES) * Math.PI * 2;
		const thick = r * (i === BENDS / 4 ? 1.25 : 1);
		const out = Math.cos(b) * thick;
		// Straight along its sides, round at its ends.
		return [Math.sign(c) * Math.min(1, Math.abs(c) * 1.5) * 0.56 + c * out, s * (0.38 + out), Math.sin(b) * thick];
	};
	const pos: number[] = [];
	const wear: number[] = [];
	for (let i = 0; i < BENDS; i++) {
		for (let n = 0; n < SIDES; n++) {
			for (const [j, k] of [[i, n], [i + 1, n + 1], [i, n + 1], [i, n], [i + 1, n], [i + 1, n + 1]] as const) {
				pos.push(...at(j, k));
				// Rubbed bright on the inside of its ends, where the next one hangs.
				wear.push(Math.abs(Math.cos((j / BENDS) * Math.PI * 2)) > 0.6 && Math.cos((k / SIDES) * Math.PI * 2) < 0 ? 1 : 0.15);
			}
		}
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	geo.computeVertexNormals();
	return dress(geo, { color: '#84777c', glow: 1 }, (i) => wear[i]!);
}

interface Strand {
	from: THREE.Vector3;
	high: number; // Where on the body it goes round, and how far it leans there.
	lean: number;
	bow: THREE.Vector3; // How far out it swings on the way.
	path: THREE.Vector3[];
	head: number; // How much of it is out, along that.
	long: number;
}
interface Lash extends Flight {
	strands: Strand[];
	link: number; // How big one is.
	let: number; // Seconds since it was let go of; -1 while it holds.
}
interface Bit {
	on: boolean;
	p: THREE.Vector3;
	v: THREE.Vector3;
	q: THREE.Quaternion;
	w: THREE.Vector3;
	size: number;
	heat: number;
	age: number;
}

// The chain: out of the row, round whoever is there, and back. The longer the
// combo, the more of them at once.
export class Chain extends Weapon<Lash> {
	protected readonly most = 2;
	private cast = new Cast(link(), STRANDS * LINKS * 2 + LOOSE, 0.9);
	private bits: Bit[] = Array.from({ length: LOOSE }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), size: 1, heat: 0, age: 0 }));
	private next = 0;
	private flying = false;
	private towards = new THREE.Vector3();

	constructor(sparks: Sparks) {
		super(sparks);
		this.group.add(this.cast.mesh);
	}
	dispose(): void {
		this.cast.dispose();
	}
	override clear(): void {
		super.clear();
		for (const bit of this.bits) bit.on = false;
		this.flying = false;
	}
	protected override get busy(): boolean {
		return super.busy || this.flying;
	}
	override pull({ way }: Flight): THREE.Vector3 {
		return this.towards.copy(way).negate();
	}

	protected fit(flight: Flight): Lash {
		const { dice } = this;
		const { combo, size, from, gate } = flight;
		const n = Math.min(STRANDS - this.tier, 1 + Math.ceil(combo / 2));
		const s = size / 11;
		const strands = Array.from({ length: n }, (_, i): Strand => {
			const k = n > 1 ? i / (n - 1) - 0.5 : 0;
			const flip = i & 1 ? -1 : 1;
			return {
				// On a tall screen they come up one behind the other.
				from: from.clone().add(V.set(gate ? dice.jit(0.08) : 0, gate ? 0 : k * 2.4, gate ? -i * 0.5 : dice.jit(0.3))),
				high: k * 1.1 + 0.06, lean: flip * (0.2 + 0.1 * dice.next()) + (n > 1 ? 0 : 0.1),
				bow: new THREE.Vector3(gate ? flip * (1 + i * 0.5) : 0, gate ? 0 : (i ? flip : 1) * (1.8 + i * 0.3), 2.4 - i * 0.5).multiplyScalar(gate ? 0.6 : 1),
				path: Array.from({ length: FREE + ROUND + 1 }, () => new THREE.Vector3()), head: 0, long: 1,
			};
		});
		const lash = { ...flight, strands, link: Math.max(0.68, mix(0.95, 0.72, (n - 1) / 4) * s), let: -1 };
		for (const strand of strands) this.lay(lash, strand);
		return lash;
	}

	protected override struck(one: Lash): void {
		const { foe, strands, blocked } = one;
		if (blocked) {
			one.let = 0;
			return;
		}
		// It bites all the way round.
		for (const { path } of strands) {
			for (let i = 0; i < 4; i++) {
				const at = path[FREE + 3 + i * 4]!;
				this.sparks.jetOut(at.x, at.y, at.z + 0.4, this.dice.jit(6), 6, 9, 5, 7);
			}
		}
		foe.brand(one.to, null, 2.4 * (one.size / 11), 0.62, 1.3);
	}
	// What it was round has come apart, or gone: so does the chain.
	protected override freed(one: Lash): void {
		this.snap(one);
	}
	protected override dropped(one: Lash): void {
		this.snap(one);
	}

	private snap(one: Lash): void {
		const { dice } = this;
		this.links(one, (at, heat) => {
			const bit = this.bits[this.next]!;
			this.next = (this.next + 1) % LOOSE;
			at.decompose(bit.p, bit.q, S);
			bit.on = this.flying = true;
			bit.size = S.x;
			bit.heat = heat;
			bit.age = 0;
			V.copy(bit.p).sub(one.to).setZ(0).normalize();
			bit.v.set(V.x * dice.span(5, 17), V.y * 8 + dice.span(3, 15), dice.span(-4, 7));
			bit.w.set(dice.jit(14), dice.jit(14), dice.jit(14));
		});
		one.strands = [];
	}

	// Where it lies just now: over from the well, and round the body, which it
	// goes with wherever that goes.
	private lay(one: Lash, strand: Strand): void {
		const { foe, eta, age, gate, link: size } = one;
		const { path, from, bow, high, lean } = strand;
		const { body } = foe;
		const { centre, half } = body.bones[body.core]!;
		const bone = foe.boneMatrix(body.core);
		const b = age - eta;
		const wide = one.let >= 0 && one.landed ? 1 + one.let * 1.5 : mix(1.45, 1, smooth(eta * 0.7, eta, age)) * (one.landed ? 1 - 0.07 * Math.sin(clamp(b / 0.2) * Math.PI) : 1);
		const pad = (size * 0.32) / foe.scale;
		// From the side it comes from, over the front and once about.
		const start = one.way.x < -0.35 || gate ? (one.from.x > one.to.x ? 0 : Math.PI) : Math.PI;
		const turn = start ? -1 : 1;
		for (let i = 0; i <= ROUND; i++) {
			const a = start + turn * (i / ROUND) * Math.PI * 2.15;
			const [c, s] = [Math.cos(a), Math.sin(a)];
			const square = 1 / Math.max(0.78, Math.abs(c) ** 4 + Math.abs(s) ** 4) ** 0.25;
			path[FREE + i]!.set(centre.x + c * (half.x * 1.04 + pad) * wide * square, centre.y + (high * 0.9 + lean * c + (i / ROUND) * 0.16) * half.y, centre.z + s * (half.z * 1.02 + pad) * wide * square).applyMatrix4(bone);
		}
		const end = path[FREE]!;
		const slack = one.landed ? Math.sin(b * 74) * 0.16 * Math.exp(-b * 9) + (one.let >= 0 ? one.let * 1.6 : 0) : 1 - smooth(eta * 0.72, eta, age) * 0.94;
		for (let i = 0; i < FREE; i++) {
			const k = i / FREE;
			const at = path[i]!;
			if (gate) {
				// Straight up beside the well, and only then over to it.
				const up = clamp(k / 0.5);
				const over = clamp((k - 0.5) / 0.5);
				if (k < 0.5) at.copy(from).lerp(gate, up);
				else at.copy(gate).multiplyScalar((1 - over) ** 2).addScaledVector(V.copy(gate).lerp(end, 0.4).setX(gate.x), 2 * over * (1 - over)).addScaledVector(end, over * over);
				if (k > 0.5) at.addScaledVector(bow, Math.sin(over * Math.PI) * slack * 0.5);
			} else at.copy(from).lerp(end, k).addScaledVector(bow, Math.sin(k * Math.PI) * slack);
		}
	}

	protected move(one: Lash, dt: number): boolean {
		const { eta, age, strands, foe } = one;
		const b = age - eta;
		if (one.let >= 0) one.let += dt;
		else if (one.landed) {
			if (b > TAUT) one.let = 0;
			else foe.shove(this.pull(one).setZ(0.5), 90 * dt * (1 - b / TAUT));
		}
		for (const strand of strands) {
			this.lay(one, strand);
			const { path } = strand;
			let free = 0;
			let long = 0;
			for (let i = 1; i < path.length; i++) {
				long += path[i]!.distanceTo(path[i - 1]!);
				if (i === FREE) free = long;
			}
			strand.long = long;
			const t = age / eta;
			strand.head = one.landed ? long : t < 0.66 ? free * smooth(-0.25, 0.66, t) ** 1.6 : mix(free, long, clamp((t - 0.66) / 0.34));
			if (one.let >= 0) strand.head = long * (1 - clamp(one.let / HOME) ** 1.5);
		}
		const lead = strands[0];
		if (lead) {
			this.along(lead, Math.min(lead.head, lead.long), V);
			this.shine(one, V, 3, one.landed ? 200 * Math.exp(-b * 4) : 230);
			if (!one.landed) this.sparks.jetOut(V.x, V.y, V.z, 0, 0, 2, this.some(70 * strands.length, dt), 6, 0.95);
		}
		return strands.length > 0 && one.let < HOME;
	}

	private along({ path }: Strand, far: number, out: THREE.Vector3): THREE.Vector3 {
		for (let i = 1; i < path.length; i++) {
			const step = path[i]!.distanceTo(path[i - 1]!);
			if (far <= step || i === path.length - 1) return out.copy(path[i - 1]!).lerp(path[i]!, step > 0 ? clamp(far / step) : 0);
			far -= step;
		}
		return out;
	}
	private links(one: Lash, put: (at: THREE.Matrix4, heat: number) => void): void {
		const { link: size, eta, age } = one;
		const pitch = PITCH * size;
		const cold = one.landed ? (age - eta) * 0.75 : 0;
		for (const [n, strand] of one.strands.entries()) {
			const { path, head } = strand;
			// Beside the well there is only room to see the first two.
			const low = one.gate && n > 1 ? one.gate.y - 1 : -99;
			let seg = path.length - 1;
			let ends = strand.long; // Where that bend of it ends, along the whole.
			let step = path[seg]!.distanceTo(path[seg - 1]!);
			for (let i = 0; i < LINKS; i++) {
				const s = head - (i + 0.5) * pitch;
				if (s < 0) break;
				while (seg > 1 && s < ends - step) {
					ends -= step;
					seg--;
					step = path[seg]!.distanceTo(path[seg - 1]!);
				}
				const [a, b] = [path[seg - 1]!, path[seg]!];
				V.copy(b).lerp(a, step > 0 ? clamp((ends - s) / step) : 0);
				if (V.y < low) break;
				T.copy(b).sub(a).normalize();
				// Every other one stands on edge.
				N.set(0, 0, 1).addScaledVector(T, -T.z).normalize();
				if (!(N.lengthSq() > 0.5)) N.set(0, 1, 0);
				B.crossVectors(N, T);
				const tip = i & 1 ? 0.72 : -0.72;
				U.copy(N).multiplyScalar(Math.cos(tip)).addScaledVector(B, Math.sin(tip));
				B.crossVectors(U, T);
				M.makeBasis(T, B, U);
				put(M.compose(V, Q.setFromRotationMatrix(M), S.setScalar(size * smooth(0, pitch, s))), Math.max(0.2, 0.98 - i * 0.006 - cold));
			}
		}
	}

	override step(wall: number, dt: number): void {
		if (this.flying) {
			this.flying = false;
			for (const bit of this.bits) {
				if (!bit.on) continue;
				bit.age += dt;
				bit.v.y -= 52 * dt;
				bit.p.addScaledVector(bit.v, dt);
				bit.heat = Math.max(0, bit.heat - dt * 0.9);
				const w = bit.w.length();
				bit.q.premultiply(Q.setFromAxisAngle(U.copy(bit.w).divideScalar(w || 1), w * dt));
				if (bit.age > 0.7) bit.on = false;
				else this.flying = true;
			}
		}
		super.step(wall, dt);
	}
	// Nothing holds on to a foe that is not there.
	override letGo(foe: Foe): void {
		super.letGo(foe);
		this.flights = this.flights.filter((one) => one.strands.length);
	}

	protected write(): void {
		const { cast } = this;
		cast.begin();
		let seed = 0;
		for (const one of this.flights) this.links(one, (at, heat) => cast.put(at, heat, (seed++ % 17) * 0.23));
		this.bits.forEach((bit, i) => bit.on && cast.put(M.compose(bit.p, bit.q, S.setScalar(bit.size * (1 - smooth(0.4, 0.7, bit.age)))), bit.heat, (i % 17) * 0.23));
		cast.end();
	}
}
