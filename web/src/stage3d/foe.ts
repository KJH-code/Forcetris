import * as THREE from 'three';
import { type Anatomy, type BoneInfo, buildFoe } from './anatomy';
import { iron } from './iron';
import { chase, clamp, Dice, mix, smooth, Spring } from './math';

export type FoeState = 'idle' | 'windup' | 'attack' | 'stun' | 'dead' | 'enter' | 'turn';

// What hangs on a foe for a while, all of it 0..1.
export interface Ails {
	burn: number;
	crack: number; // Of how many it takes to go off.
	counter: number;
	rage: number;
}

const GRAVITY = 62;
const FLOOR_BOUNCE = 0.28;

// One piece of the body once nothing holds it any more.
interface Debris {
	on: boolean;
	p: THREE.Vector3;
	q: THREE.Quaternion;
	v: THREE.Vector3;
	w: THREE.Vector3;
	age: number;
}

interface Joint {
	info: BoneInfo;
	bone: THREE.Bone;
	x: THREE.Vector3;
	v: THREE.Vector3;
	e: THREE.Vector3;
	ev: THREE.Vector3;
	k: number;
	z: number;
	debris: Debris;
	lost: boolean;
	hidden: boolean;
	phase: number;
	held: number; // By how much the wall holds it back.
	gape: Spring; // Chunks: how far off its bed it stands.
	grow: Spring; // What came out in this phase: 0 still inside, 1 all of it.
	wait: number; // Seconds until it starts to.
	onset: number; // How much of its life has to go before it moves.
}

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const N = new THREE.Vector3();
const R = new THREE.Vector3();
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const M = new THREE.Matrix4();
const BODY = new THREE.Matrix4();
const FEET = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);

const LANDS = 0.34; // Seconds into a lunge when it reaches the board.
const KEPT = 9;
const TURN = 1.12; // Seconds from a shell going to the next blow it can strike.
const ROAR = 0.42; // Into that, when it lets everybody know.

// Bodies already cut, the oldest given up first. Only a pack looks at which of
// it this is, and only a boss has more than one shape.
const cache = new Map<string, Anatomy>();
export function anatomy(id: string, index = 0, phase = 0): Anatomy {
	const key = `${id} ${index} ${phase}`;
	const made = cache.get(key) ?? buildFoe(id, index, phase);
	cache.delete(key);
	cache.set(key, made);
	for (const old of cache.keys()) {
		if (cache.size <= KEPT) break;
		cache.delete(old);
	}
	return made;
}

export class Foe {
	readonly mesh: THREE.SkinnedMesh;
	readonly body: Anatomy;
	readonly home = new THREE.Vector3();
	scale = 1;
	state: FoeState = 'enter';
	hp = 1;
	fire = 1; // What the light in the room should follow.
	combo = 0;
	onLand: (() => void) | null = null;
	onRoar: (() => void) | null = null;
	shut = 0; // A vault only: how far the lid is down for good.
	fade = 1; // What is left of the pieces, as they are cleared away.
	readonly ails: Ails = { burn: 0, crack: 0, counter: 0, rage: 0 };
	onThud: ((at: THREE.Vector3, force: number) => void) | null = null;
	// How far to the left anything of it may come, by depth: what falls off it
	// not at all past the wall, what is still on it a little way `into` it.
	wall: ((z: number, into?: number) => number) | null = null;

	private joints: Joint[];
	private order: number[];
	private uniforms = {
		uFire: { value: 1 }, uEyes: { value: 1 }, uSear: { value: 0 }, uTint: { value: 0 }, uSil: { value: 0 }, uWound: { value: 0 }, uSide: { value: 1 },
		uFury: { value: 0 }, uCrack: { value: 0 }, uBeat: { value: 0 }, uBurn: { value: 0 }, uChill: { value: 0 }, uRage: { value: 0 }, uHeart: { value: new THREE.Vector4(0, 8, 9, 0) },
		uScar: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uScarTo: { value: [new THREE.Vector4(0, 0, 0, 1), new THREE.Vector4(0, 0, 0, 1)] },
	};
	private px = new Spring(9, 0.6);
	private py = new Spring(15, 0.45);
	private pz = new Spring(9, 0.6);
	private rx = new Spring(11, 0.42);
	private ry = new Spring(10, 0.55);
	private rz = new Spring(9, 0.4);
	private squash = new Spring(17, 0.34, 1);
	private puff = new Spring(13, 0.5, 1);
	private jaw = new Spring(20, 0.42);
	private gaze = new THREE.Vector3();
	private look = new THREE.Vector3();
	private lock = 0;
	private time = 0;
	private clock = 0; // In this state.
	private span = 1;
	private brace = 0;
	private braceLeft = 0;
	private sear = 0;
	private squeeze = 0; // Eyes.
	private flare = 0;
	private growl = 0;
	private nextGrowl = 1.4;
	private push = 0; // How far a run of hits has driven it back.
	private rest = 0;
	private fear = 0;
	private smug = 0;
	private air = 0;
	private away = new THREE.Vector3(1, 0, 0);
	private from = new THREE.Vector3();
	private contact = new THREE.Vector3();
	private landed = false;
	private dice: Dice;
	private whole: Set<number>; // What did reach the body, when nothing was missing.
	private losable: number[];
	private chunks: Joint[];
	private kneel: number; // How far it can go down between its own feet.
	private beat = 0;
	private bursting = 0; // Seconds it is held together by nothing but habit.
	private strain = 0;
	private snap = 0;
	private roared = true;
	private guard = 0;
	private wrath = 0;
	private cooling = [1, 1]; // How fast its two scars do.
	private readonly inert: boolean; // Not alive: it stands there and is hit.

	// `fury` is how far it has turned: 0 whole, 1 at its last. `scars`: what it
	// is hit with goes in hot, and that can be seen after.
	constructor(readonly id: string, seed: number, index = 0, phase = 0, readonly fury = 0, scars = false) {
		const body = anatomy(id, index, phase);
		this.body = body;
		this.inert = id === 'vault';
		this.dice = new Dice(seed);
		this.uniforms.uTint.value = body.tint;
		const mat = iron({ kind: 'foe', rough: 0.46, metal: 0.62, grain: 0.09, uniforms: this.uniforms, scars });
		mat.envMapIntensity = 1.25;
		const { centre: heart, half: girth } = body.bones[body.core]!;
		this.uniforms.uHeart.value.set(heart.x, heart.y, Math.max(girth.x, girth.y, 5) + 1.5, 0);
		this.uniforms.uFury.value = fury;
		this.mesh = new THREE.SkinnedMesh(body.geometry, mat);
		const bones = body.bones.map(() => {
			const bone = new THREE.Bone();
			bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
			return bone;
		});
		this.mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
		this.mesh.frustumCulled = false;
		this.mesh.castShadow = this.mesh.receiveShadow = true;
		this.joints = body.bones.map((info, i) => {
			const heavy = clamp(info.area / 40);
			return {
				info, bone: bones[i]!,
				x: info.pivot.clone(), v: new THREE.Vector3(), e: new THREE.Vector3(), ev: new THREE.Vector3(),
				k: info.role === 'core' ? 27 : info.role === 'foot' ? 32 : info.role === 'crest' ? 21 : info.role === 'jaw' ? 24 : mix(17, 21, heavy),
				z: info.role === 'core' ? 0.6 : info.role === 'foot' ? 0.8 : info.role === 'crest' ? 0.24 : 0.36,
				debris: { on: false, p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), age: 0 },
				lost: false, hidden: false, held: 0, phase: this.dice.span(0, 6), gape: new Spring(19, 0.3), grow: new Spring(15, 0.3, 1), wait: 0, onset: 0,
			};
		});
		this.chunks = this.joints.filter((j) => j.info.role === 'chunk');
		// The first blow opens the biggest break.
		[...this.chunks].sort((a, b) => b.info.area - a.info.area).forEach((j, i, all) => (j.onset = (i / all.length) * 0.5));
		this.order = body.bones.map((_, i) => i).sort((a, b) => this.depth(a) - this.depth(b));
		this.losable = body.bones
			.map((b, i) => [b, i] as const)
			.filter(([b, i]) => i !== body.core && (b.role === 'limb' || b.role === 'crest') && b.area > 1.2 && !b.bare && !b.fresh && !body.bones.some((c) => c.parent === i && c.role !== 'chunk'))
			.sort(([a], [b]) => a.area - b.area)
			.map(([, i]) => i);
		const low = heart.y - girth.y;
		this.kneel = body.bones.some((b) => b.role === 'foot') ? clamp(low - 0.4, 0.5, 2.6) : 0.5;
		this.whole = this.held();
		// A face does not fall off while there is any of it to look at.
		body.bones.forEach(({ parent, role }) => role !== 'chunk' && this.whole.delete(parent));
	}

	private depth(i: number): number {
		let n = 0;
		for (let p = this.body.bones[i]!.parent; p >= 0; p = this.body.bones[p]!.parent) n++;
		return n;
	}

	dispose(): void {
		(this.mesh.material as THREE.Material).dispose();
		this.mesh.skeleton.dispose();
		// Out of the card, not out of memory: a body still in the cache goes
		// back up the next time it is wanted.
		this.mesh.geometry.dispose();
	}

	place(home: THREE.Vector3, scale: number, boardMiddle: THREE.Vector3): void {
		this.home.copy(home);
		this.scale = scale;
		this.away.copy(home).setY(home.y + this.body.height * scale * 0.45).sub(boardMiddle).setZ(0).normalize();
		this.uniforms.uSide.value = this.away.x;
	}

	middle(out: THREE.Vector3): THREE.Vector3 {
		const core = this.joints[this.body.core]!;
		return out.copy(core.info.centre).applyMatrix4(core.bone.matrixWorld);
	}
	mouthAt(out: THREE.Vector3): THREE.Vector3 {
		return out.copy(this.body.mouth).applyMatrix4(this.joints[this.body.core]!.bone.matrixWorld);
	}
	// Somewhere on its front for a shard to bite into.
	spot(dice: Dice, out: THREE.Vector3): number {
		const solid = this.joints.filter((j) => !j.lost && j.info.area > 8);
		const j = solid[Math.floor(dice.next() * solid.length)] ?? this.joints[this.body.core]!;
		const { centre, half } = j.info;
		out.set(centre.x + dice.jit(half.x * 0.6), centre.y + dice.jit(half.y * 0.6), centre.z + half.z * 0.75);
		return this.joints.indexOf(j);
	}
	boneMatrix(i: number): THREE.Matrix4 {
		return this.joints[i]!.bone.matrixWorld;
	}
	gone(i: number): boolean {
		const j = this.joints[i]!;
		return j.hidden || j.grow.x < 0.3;
	}

	private go(state: FoeState): void {
		this.state = state;
		this.clock = 0;
	}

	enter(): void {
		this.go('enter');
		this.landed = false;
		this.py.set(34);
		this.px.set(0);
		this.pz.set(0);
		for (const j of this.joints) {
			j.x.copy(j.info.pivot).y += 34;
			j.v.set(0, 0, 0);
		}
	}
	// Already standing there: for a scene that opens mid-fight.
	stand(): void {
		this.go('idle');
		this.landed = true;
	}
	// How far through its wind-up it is, as the sim counts; null when it is not.
	wind(k: number | null): void {
		if (k === null) {
			if (this.state === 'windup') this.go('idle');
			return;
		}
		if (this.state !== 'idle' && this.state !== 'windup') return;
		if (this.state === 'idle') this.go('windup');
		this.span = 1;
		this.clock = k;
	}
	attack(contact: THREE.Vector3): void {
		if (this.state === 'dead') return;
		this.go('attack');
		this.landed = false;
		this.contact.copy(contact).sub(this.home).divideScalar(this.scale);
		this.from.set(this.px.x, this.py.x, this.pz.x);
	}
	// Broken: something in it gives for good, and it goes down on its knees.
	shatter(seconds: number): void {
		if (this.state === 'dead') return;
		this.sprout(0);
		this.go('stun');
		this.span = seconds;
		this.brace = this.braceLeft = 0;
		this.sear = 1.1;
		this.snap = 1;
		this.burst(30);
		this.squash.v -= 15;
		this.py.v += 9;
		this.pz.v -= 20;
		this.rx.v -= 7;
		this.rz.v -= (this.away.x || 0.4) * 6;
		this.crumble(2, 26);
	}
	// Loses up to so many of its breaks for good, but never the last few.
	crumble(most: number, force: number): void {
		const whole = this.chunks.filter((j) => !j.lost).sort((a, b) => b.info.area - a.info.area);
		for (const j of whole.slice(0, Math.max(0, Math.min(most, whole.length - 4)))) if (this.spare(j)) this.release(j, force);
	}
	// About to come apart: it shows from inside, and it is not able to hide it.
	swell(seconds: number): void {
		if (this.state === 'dead') return;
		this.bursting = seconds;
	}
	// The cracks have met.
	split(at: THREE.Vector3): void {
		this.bursting = 0;
		this.strain = 0;
		this.uniforms.uCrack.value = 0;
		if (this.state === 'dead') return;
		this.hit(at, 1.25);
		this.burst(24);
		this.sear = 1.2;
		this.snap = 1;
		this.crumble(1, 24);
	}
	// Out of its shell: curled up small, then larger than it ever was.
	turn(): void {
		if (this.state === 'dead') return;
		this.sprout(1);
		this.go('turn');
		this.roared = false;
		this.brace = this.braceLeft = this.push = 0;
		this.sear = 1.3;
		this.squash.x = 0.72;
		this.puff.x = 0.82;
	}
	// `hide`: what is new goes back in, to come out one after another.
	private sprout(hide: number): void {
		let n = 0;
		for (const j of this.joints) {
			if (!j.info.fresh || j.info.parent >= 0) continue;
			if (!hide) j.wait = 0;
			else {
				j.grow.x = 0.001;
				j.grow.v = 0;
				j.wait = 0.05 + n++ * 0.04;
			}
		}
	}
	// Something very heavy, from straight above.
	flatten(): void {
		if (this.state === 'dead') return;
		this.squash.v -= 16;
		this.py.v -= 12;
		this.sear = Math.max(this.sear, 0.9);
		this.squeeze = 1;
		this.burst(14);
	}
	// Hit while it was waiting for that.
	parry(): void {
		if (this.state === 'dead') return;
		this.px.v -= this.away.x * 30;
		this.pz.v += 30;
		this.squash.v += 12;
		this.puff.v += 5;
		this.flare = 1.4;
		for (const j of this.joints) if (j.info.role === 'limb') j.v.set(Math.sign(j.info.side) * 26, 10, 16);
	}
	// Down on its knees with nothing new giving: it turned while it was
	// broken, or whoever is looking came in late.
	sink(seconds: number): void {
		if (this.state === 'dead') return;
		this.go('stun');
		this.span = seconds;
		this.brace = this.braceLeft = 0;
	}
	// What is left of its stagger, again as the sim counts.
	reel(left: number): void {
		if (this.state !== 'stun') return;
		if (left > 0) this.clock = Math.max(this.clock, this.span - left);
		else this.calm();
	}
	calm(): void {
		if (this.state === 'stun') {
			this.go('idle');
			this.puff.v += 5;
			this.growl = 0.7;
		}
	}

	// What fell off the one before goes out of the way of the next.
	sweep(force: number): void {
		for (const { debris: d } of this.joints) {
			if (!d.on) continue;
			d.v.set((Math.sign(d.p.x - this.home.x) || 1) * force * this.dice.span(0.5, 1.2), force * this.dice.span(0.4, 0.9), force * this.dice.span(-0.9, 0.1));
			d.w.set(this.dice.jit(12), this.dice.jit(12), this.dice.jit(12));
		}
	}

	growlNow(): void {
		this.growl = 0.75;
		this.puff.v += 4;
	}

	// The ground jumped.
	startle(force: number, at: THREE.Vector3): void {
		if (this.state === 'dead') return;
		if (this.inert) force *= 0.4;
		this.gaze.copy(at);
		this.lock = 0.55;
		this.flare = Math.max(this.flare, 0.8 * force);
		this.sear = Math.max(this.sear, 0.42 * force);
		const loose = this.state === 'stun' ? 0.5 : 1;
		this.py.v += 40 * force * loose;
		this.squash.v += 6.5 * force * loose;
		this.rz.v += this.away.x * -2.4 * force;
		this.ry.v -= this.away.x * 3 * force;
		this.pz.v -= 9 * force;
		for (const j of this.joints) {
			if (j.info.parent >= 0 && j.info.role !== 'jaw' && j.info.role !== 'crest') continue;
			j.v.y += this.dice.span(9, 26) * force * loose * (j.info.role === 'crest' ? 0.4 : 1);
			j.ev.z += this.dice.jit(4.5) * force;
		}
	}
	// White light from the board, before anything has arrived.
	scorch(force: number, hold: number): void {
		if (this.state === 'dead') return;
		this.sear = Math.max(this.sear, force);
		this.squeeze = 1;
		this.rx.v -= 3.4 * force;
		this.pz.v -= 14 * force;
		this.px.v += this.away.x * 12 * force;
		if (this.state === 'idle' || this.state === 'windup') this.braceLeft = Math.max(this.braceLeft, hold);
	}
	// Something heavy arrived. `at` in the world. `way` is where it was going, if
	// that was not simply away from the board.
	hit(at: THREE.Vector3, power: number, way?: THREE.Vector3): void {
		if (this.state === 'dead') return;
		this.sear = Math.max(this.sear, 0.55 * power);
		// Pulled at, it comes: towards the board, and head first.
		const { x: ax, y: ay } = way ?? this.away;
		const back = way && way.x * this.away.x + way.y * this.away.y < 0 ? -1 : 1;
		this.px.v += ax * 26 * power;
		this.py.v += Math.max(0, ay) * 14 * power + 3 * power;
		this.pz.v -= 26 * power * back;
		this.rx.v -= 5.5 * power * back;
		this.ry.v += this.dice.jit(3) * power + ax * 2.5 * power;
		this.rz.v -= (ax || 0.3) * 5 * power;
		this.squash.v -= 3 * power;
		this.jaw.v += 9 * power;
		this.rest = 0;
		this.push = back > 0 ? Math.min(3, this.push + power * 0.5) : Math.max(-1.8, Math.min(0, this.push) - power * 0.9);
		for (const j of this.chunks) {
			V.copy(j.info.centre).applyMatrix4(j.bone.matrixWorld).sub(at);
			j.gape.v += (52 * power) / (1.6 + V.lengthSq() * 0.09);
		}
		for (const j of this.joints) {
			if (j.info.parent >= 0 && j.info.role !== 'jaw' && j.info.role !== 'crest') continue;
			V.copy(j.x).multiplyScalar(this.scale).add(this.home).sub(at);
			const far = V.length();
			V.multiplyScalar((34 * power) / (far * far * 0.12 + 2.5));
			// The core takes the blow whole; it is the plates on it that fly.
			const loose = j.info.role === 'core' ? 0.25 : 1;
			j.v.addScaledVector(V, loose);
			j.ev.x += this.dice.jit(4) * power * loose;
			j.ev.y += this.dice.jit(4) * power * loose;
			j.ev.z += this.dice.jit(6) * power * loose;
		}
	}
	// Leant on, for as long as it lasts.
	shove(way: THREE.Vector3, force: number): void {
		if (this.state === 'dead') return;
		this.px.v += way.x * force;
		this.py.v += Math.max(0, way.y) * force * 0.4;
		this.pz.v += way.z * force;
		this.rest = 0;
	}
	// Something hot went into it at `at`, going `way`, both in the world: it
	// glows `wide` around for some time after. No `way`, and it went no further.
	brand(at: THREE.Vector3, way: THREE.Vector3 | null, wide: number, heat: number, cools: number): void {
		const { uScar: { value: scars }, uScarTo: { value: ways } } = this.uniforms;
		const i = scars[0]!.w <= scars[1]!.w ? 0 : 1;
		M.copy(this.joints[this.body.core]!.bone.matrixWorld).invert();
		V.copy(at).applyMatrix4(M);
		scars[i]!.set(V.x, V.y, V.z, heat);
		if (way) V.copy(way).transformDirection(M);
		else V.set(0, 0, 0);
		ways[i]!.set(V.x, V.y, V.z, wide / this.scale);
		this.cooling[i] = cools;
	}
	burst(force: number): void {
		for (const j of this.chunks) j.gape.v += force * this.dice.span(0.7, 1.4);
		const heart = this.joints[this.body.core]!.x;
		for (const j of this.joints) {
			if (j === this.joints[this.body.core]) continue;
			V.copy(j.x).sub(heart).setZ(this.dice.jit(4)).normalize();
			j.v.addScaledVector(V, force * this.dice.span(0.7, 1.5));
			j.ev.z += this.dice.jit(force * 0.35);
		}
	}
	setHp(hp: number): void {
		if (this.state === 'dead') return;
		// Mended: what fell off is bolted back on.
		if (hp > this.hp + 0.01) {
			const back = hp > 0.6 ? 9 : hp > 0.3 ? this.chunks.length : 0;
			for (const j of this.joints) {
				if (!j.lost || !back || (back < 9 && j.info.role !== 'chunk')) continue;
				j.lost = j.debris.on = false;
				j.gape.x = 2.5;
				j.x.copy(j.info.pivot).addScaledVector(j.info.centre, 0.1);
				j.v.set(0, 0, 0);
			}
			this.puff.v += 3;
		}
		this.hp = hp;
		const gone = hp < 0.28 ? 2 : hp < 0.6 ? 1 : 0;
		// At the end the small ones do not come back.
		if (hp < 0.3) [...this.chunks].sort((a, b) => a.info.area - b.info.area).slice(0, Math.ceil(this.chunks.length / 3)).forEach((j) => j.lost || !this.spare(j) || this.release(j, 12));
		for (let i = 0; i < Math.min(gone, this.losable.length - 1); i++) {
			const j = this.joints[this.losable[i]!]!;
			if (!j.lost && this.spare(j)) this.release(j, 11);
		}
		// What hung from something that has gone goes after it.
		if (gone) {
			const held = this.held();
			this.joints.forEach((j, i) => {
				if (!j.lost && !j.info.bare && this.whole.has(i) && !held.has(i)) this.release(j, 6);
			});
		}
	}
	// A neck is not lost, however thin: half the body would go with it.
	private spare(j: Joint): boolean {
		j.lost = true;
		const held = this.held();
		j.lost = false;
		let falls = 0;
		for (const i of this.whole) if (!held.has(i) && !this.joints[i]!.lost && this.joints[i] !== j) falls += this.joints[i]!.info.area;
		return falls < 24;
	}
	// Everything that still reaches the body through iron.
	private held(): Set<number> {
		const reached = new Set([this.body.core]);
		for (const i of reached) for (const k of this.joints[i]!.info.touches) if (!this.joints[k]!.lost) reached.add(k);
		return reached;
	}
	die(): void {
		if (this.state === 'dead') return;
		this.go('dead');
		this.sear = 1;
		this.bursting = 0;
		for (const j of this.joints) {
			const r = j.info.role;
			if (!j.lost && (j.info.parent < 0 || r === 'chunk' || r === 'crest' || r === 'jaw' || r === 'fangUp' || r === 'fangDown')) this.release(j, 24);
		}
	}
	// Takes another's stance, so that one can become the other in mid-breath.
	mimic(from: Foe): void {
		for (const name of ['px', 'py', 'pz', 'rx', 'ry', 'rz', 'squash', 'puff', 'jaw'] as const) {
			this[name].x = from[name].x;
			this[name].v = from[name].v;
		}
		this.look.copy(from.look);
		this.time = from.time;
		this.push = from.push;
		this.go(from.state);
		this.clock = from.clock;
		this.span = from.span;
		this.landed = from.landed;
		this.hp = from.hp;
		this.beat = from.beat;
		this.guard = from.guard;
		this.shut = from.shut;
		this.wrath = from.wrath;
		Object.assign(this.ails, from.ails);
		for (const name of ['uBurn', 'uChill', 'uRage'] as const) this.uniforms[name].value = from.uniforms[name].value;
	}
	// Fell before anybody was looking.
	vanish(): void {
		this.go('dead');
		for (const j of this.joints) j.hidden = true;
	}
	// Only the shell of what it was: the big plates come off, the rest is gone.
	shed(): void {
		this.go('dead');
		const outer = this.joints.filter((j, i) => i !== this.body.core && !j.lost && !j.info.bare && (j.info.role === 'chunk' || j.info.role === 'crest' || j.info.role === 'limb')).sort((a, b) => b.info.area - a.info.area).slice(0, 14);
		for (const j of outer) this.release(j, this.dice.span(22, 38));
		for (const j of this.joints) if (!outer.includes(j)) j.hidden = true;
	}
	private release(j: Joint, force: number): void {
		const { debris: d } = j;
		j.lost = d.on = true;
		d.age = 0;
		j.bone.matrixWorld.decompose(V, d.q, S);
		if (!Number.isFinite(d.q.x)) d.q.identity();
		d.p.copy(j.info.centre).applyMatrix4(j.bone.matrixWorld);
		this.middle(V);
		V.subVectors(d.p, V).setZ(0).normalize();
		d.v.set(
			V.x * force * this.dice.span(0.5, 1.1) + this.away.x * force * 0.35,
			V.y * force * 0.45 + this.dice.span(0.35, 0.95) * force,
			this.dice.span(-0.45, 0.4) * force,
		);
		d.w.set(this.dice.jit(9), this.dice.jit(7), this.dice.jit(11));
	}

	step(dt: number, ctx: { piece: THREE.Vector3; over: number; stack: number }): void {
		this.time += dt;
		this.clock += dt;
		this.suffer(dt);
		this.think(dt, ctx);
		for (const j of this.joints) {
			if (j.grow.x === 1 && !j.grow.v) continue;
			j.wait -= dt;
			if (j.wait <= 0) j.grow.step(dt);
			if (j.wait < -2) j.grow.set(1);
		}
		const half = dt / 2;
		for (let i = 0; i < 2; i++) this.move(half);
		this.write();
		for (const j of this.joints) if (j.debris.on) this.tumble(j, dt);
		// Whatever is bolted to a fallen part goes down with it.
		if (this.joints.some((j) => j.lost)) this.write();
	}

	// Its ails, and what they do to the iron.
	private suffer(dt: number): void {
		const { ails, uniforms: u } = this;
		const live = this.state !== 'dead';
		this.cooling.forEach((rate, i) => {
			const scar = u.uScar.value[i]!;
			scar.w = scar.w < 0.02 ? 0 : scar.w - (0.12 + scar.w) * rate * dt;
		});
		if (this.bursting > 0) this.bursting = Math.max(0, this.bursting - dt);
		this.strain = chase(this.strain, this.bursting > 0 ? 1 : 0, this.bursting > 0 ? 13 : 9, dt);
		this.snap = chase(this.snap, 0, 6, dt);
		// It beats, and faster the nearer it is to going off.
		this.beat += dt * mix(3.4, 13, Math.max(ails.crack ** 1.5, ails.rage * 0.7, this.strain));
		u.uBeat.value = Math.max(0, Math.sin(this.beat)) ** 2 * (1 - this.strain) + this.strain;
		const crack = live ? Math.max(ails.crack, this.strain * 1.5) : 0;
		u.uCrack.value = chase(u.uCrack.value, crack, crack > u.uCrack.value ? 9 : 6, dt);
		if (u.uCrack.value < 0.005) u.uCrack.value = 0;
		u.uBurn.value = chase(u.uBurn.value, ails.burn, live ? 5 : 1.6, dt);
		this.guard = chase(this.guard, live ? ails.counter : 0, ails.counter ? 13 : 9, dt);
		this.wrath = chase(this.wrath, live ? ails.rage : 0, 6, dt);
		u.uChill.value = this.guard;
		u.uRage.value = this.wrath;
	}
	// Joined halfway: it has been like this for a while.
	settle(): void {
		const { ails, uniforms: u } = this;
		u.uCrack.value = ails.crack;
		u.uBurn.value = ails.burn;
		u.uChill.value = this.guard = ails.counter;
		u.uRage.value = this.wrath = ails.rage;
	}

	private think(dt: number, { piece, over, stack }: { piece: THREE.Vector3; over: number; stack: number }): void {
		const t = this.time;
		const u = this.uniforms;
		const { state, clock } = this;
		this.lock -= dt;
		if (this.lock <= 0) this.gaze.lerp(piece, 1 - Math.exp(-dt * 9));
		// Where the eyes point, as an angle off straight ahead.
		V.copy(this.home).y += this.body.mouth.y * this.scale;
		const gx = clamp((this.gaze.x - V.x) / 22, -1, 1);
		const gy = clamp((this.gaze.y - V.y) / 18, -1, 1);
		this.look.x = chase(this.look.x, gx, 11, dt);
		this.look.y = chase(this.look.y, gy, 11, dt);

		this.braceLeft -= dt;
		this.brace = chase(this.brace, this.braceLeft > 0 ? 1 : 0, this.braceLeft > 0 ? 30 : 7, dt);
		this.sear = chase(this.sear, 0, 4.5, dt);
		this.squeeze = chase(this.squeeze, 0, 5, dt);
		this.flare = chase(this.flare, 0, 5, dt);
		this.fear = chase(this.fear, state === 'idle' ? over : 0, 5, dt);
		this.smug = chase(this.smug, state === 'idle' && this.fear < 0.3 ? smooth(13, 15, stack) : 0, 4, dt);
		this.rest += dt;
		if (this.rest > 1.1) this.push = chase(this.push, 0, 2.2, dt);
		this.nextGrowl -= dt;
		if (this.nextGrowl < 0) {
			this.nextGrowl = this.dice.span(2.6, 4.2);
			if (state === 'idle') this.growl = 0.75;
		}
		this.growl = Math.max(0, this.growl - dt);
		const snarl = smooth(0, 0.18, this.growl) * smooth(0.75, 0.6, this.growl);
		const buzz = Math.sin(t * 71) * 0.6 + Math.sin(t * 113) * 0.4;
		const breath = Math.sin(t * 2.1) + 0.3 * Math.sin(t * 4.2 + 0.6);
		const laugh = this.smug * Math.abs(Math.sin(t * 9.5));
		const hurt = 1 - this.hp;

		// Resting: weight rolls from foot to foot, the chest pumps.
		let x = Math.sin(t * 1.15) * 0.85 + Math.sin(t * 0.61 + 1) * 0.4;
		let y = breath * 0.16;
		let z = Math.sin(t * 0.8) * 0.4 + snarl * 1.6;
		let pitch = breath * 0.03 - this.look.y * 0.2 + snarl * 0.17 + hurt * 0.12;
		let yaw = this.look.x * 0.44;
		let roll = Math.sin(t * 1.15 + 0.5) * 0.055 - this.away.x * hurt * 0.1;
		let squash = 1 + breath * 0.032 - hurt * 0.08;
		let puff = 1 + snarl * 0.05;
		let jaw = 0.12 + breath * 0.06 + snarl * 0.85;
		let fire = 0.92 + 0.1 * breath + snarl * 0.7 + this.flare;
		let eyes = 1.05 + snarl * 0.5 + this.flare;
		let shake = snarl * 0.13;
		let air = 0;
		let soft = 1; // Spring stiffness of the body.

		// Every time it has turned it stands nearer, lower and wider awake.
		const { fury, guard, wrath } = this;
		x -= this.away.x * 0.9 * fury;
		z += 1.3 * fury + Math.max(0, Math.sin(t * 3.1)) * 0.5 * fury;
		pitch += 0.13 * fury;
		roll += Math.sin(t * 3.1 + 1) * 0.045 * fury;
		squash += Math.sin(t * 4.2) * 0.035 * fury;
		puff += 0.05 * fury;
		jaw += 0.4 * fury;
		fire += 0.28 * fury;
		eyes += 0.35 * fury;
		shake += 0.05 * fury;

		// Beside itself.
		z += 1.4 * wrath;
		y += Math.abs(Math.sin(t * 8.6)) * 0.45 * wrath;
		pitch += 0.12 * wrath;
		puff += (0.09 + Math.sin(t * 8.6) * 0.03) * wrath;
		jaw += 0.8 * wrath;
		fire += 1.1 * wrath;
		eyes += 0.9 * wrath;
		shake += 0.24 * wrath;

		// Laughing at a tall stack.
		x += Math.sin(t * 4.7) * 0.9 * this.smug;
		y += laugh * 0.75;
		pitch -= this.smug * 0.2;
		roll += Math.sin(t * 4.7) * 0.12 * this.smug;
		squash += (laugh - 0.4) * 0.12 * this.smug;
		jaw += (0.35 + laugh * 0.7) * this.smug;

		// The hall is open and white behind it.
		x += this.away.x * 1.8 * this.fear;
		z -= 1.5 * this.fear;
		pitch -= 0.13 * this.fear;
		squash -= 0.13 * this.fear;
		shake += 0.17 * this.fear;
		eyes += 1.1 * this.fear;
		fire += 0.5 * this.fear;

		// Arms up, face away.
		x += this.away.x * 1.6 * this.brace;
		z -= 1.8 * this.brace;
		pitch -= 0.24 * this.brace;
		yaw -= this.away.x * -0.3 * this.brace;
		squash -= 0.17 * this.brace;

		// Never quite back on its feet between hits.
		x += this.away.x * this.push * 1.15;
		y += Math.max(0, this.away.y) * this.push * 0.5;
		z -= this.push * 1.3;
		pitch -= this.push * 0.1;
		roll -= (this.away.x || 0.25) * this.push * 0.12;

		// Iron on a floor. It has nothing to breathe with and nobody to look at:
		// it rattles when it is hit, and what is in it wants out.
		if (this.inert) {
			const rattle = Math.min(1, this.sear * 1.3);
			const push = fury * Math.max(0, Math.sin(t * 5.2)) ** 6;
			x = this.away.x * this.push * 0.5;
			y = push * 0.35;
			z = -this.push * 0.6;
			pitch = -this.push * 0.05;
			yaw = -0.16;
			roll = 0;
			squash = 1 + push * 0.05;
			puff = 1 + push * 0.03;
			jaw = 0;
			fire = (0.75 + 0.12 * Math.sin(t * 2.4) + fury * 0.7 + push * 0.6 + this.sear) * (1 - this.shut);
			eyes = fire;
			shake = rattle * 0.5 + push * 0.08;
			soft = 1.7;
		}

		if (state === 'windup') {
			const k = clamp(clock / this.span);
			const coil = smooth(0, 0.3, k);
			const swell = smooth(0.2, 1, k);
			x = this.away.x * 1.8 * coil;
			z = -3.4 * coil + swell;
			y = -0.2 * coil;
			pitch = 0.1 * coil - 0.3 * swell - this.look.y * 0.1;
			squash = 1 - 0.2 * coil + 0.1 * swell;
			puff = 1 + 0.17 * swell;
			jaw = 0.15 + 0.95 * swell;
			fire = 1 + 1.5 * swell + 0.25 * buzz * swell;
			eyes = 1 + 1.4 * swell;
			shake = 0.05 + 0.24 * swell * swell;
			roll = Math.sin(t * 5) * 0.03;
			pitch += 0.12 * fury + 0.1 * wrath;
			z += 1.2 * fury;
			shake += 0.16 * wrath;
			fire += 0.8 * wrath;
		} else if (state === 'attack') {
			soft = 2.7;
			fire = 2.5;
			eyes = 2.4;
			jaw = 1.35;
			if (clock < 0.13) {
				x = this.away.x * 2.6; y = -0.4; z = -4; squash = 0.76; pitch = -0.32;
			} else if (clock < LANDS + 0.09) {
				const k = smooth(0.13, LANDS, clock);
				x = mix(this.from.x, this.contact.x, k);
				y = mix(this.from.y, this.contact.y, k) + Math.sin(k * Math.PI) * 3.2;
				z = mix(this.from.z, this.contact.z, k);
				// Follow the path, not the spring: the blow has to land on time.
				this.px.x = x; this.py.x = y; this.pz.x = z;
				this.px.v = this.py.v = this.pz.v = 0;
				pitch = 0.62 * k; yaw = -this.away.x * 0.5 * k; roll = this.away.x * 0.3 * k;
				squash = mix(1.18, 0.86, smooth(0.8, 1, k));
				puff = 1.12;
				air = 1;
				if (!this.landed && clock >= LANDS) {
					this.landed = true;
					this.burst(26);
					this.onLand?.();
				}
			} else {
				soft = 1.25;
				air = smooth(0.95, 0.62, clock);
				y = Math.sin(clamp((clock - LANDS) / 0.5) * Math.PI) * 3;
				pitch = -0.1;
				fire = 1.6;
				jaw = 0.5;
				if (clock > 0.95) this.go('idle');
			}
		} else if (state === 'stun') {
			const wake = smooth(this.span - 0.35, this.span, clock);
			const down = smooth(0.1, 0.34, clock) * (1 - wake);
			x = this.away.x * 1.8; y = -this.kneel * down; z = -0.6;
			pitch = 0.36 * down + Math.sin(t * 1.4) * 0.03;
			yaw = this.away.x * 0.3;
			roll = -(this.away.x || 0.4) * 0.17 + Math.sin(t * 1.7) * 0.05;
			squash = 0.74 + Math.sin(t * 1.9) * 0.02;
			puff = 0.96;
			jaw = 0.75;
			const spit = grainy(t) > 0.8 && clock > 0.3 ? 0.4 : 0;
			fire = mix(0.17 + spit * 0.6, 0.8, wake) + 1.6 * smooth(0.18, 0, clock);
			eyes = spit * 0.35 + wake * 0.8;
			shake = wake * 0.2;
			this.push = 0;
			if (clock > this.span) this.calm();
		} else if (state === 'turn' && this.inert) {
			// It jumps where it stands, and that is all.
			this.roared = true;
			const jump = 1 - smooth(0.05, 0.6, clock);
			squash = 1 + 0.12 * jump;
			shake = 0.9 * jump;
			fire = 1.4 + 1.6 * jump;
			if (clock > 0.6) this.go('idle');
		} else if (state === 'turn') {
			const curl = (1 - smooth(0.12, 0.27, clock));
			const rear = smooth(0.24, ROAR, clock) * (1 - smooth(0.76, 0.94, clock));
			soft = 1.5;
			x = this.away.x * 0.8 * curl;
			y = -0.3 * curl + rear * 0.9;
			z = -2.2 * curl + rear * 1.2 + 2.2 * smooth(0.8, 0.95, clock);
			pitch = 0.4 * curl - 0.42 * rear + 0.3 * smooth(0.8, 0.95, clock);
			yaw *= 1 - rear;
			roll = buzz * 0.03 * rear;
			squash = 1 - 0.3 * curl + 0.17 * rear;
			puff = 1 - 0.14 * curl + 0.17 * rear;
			jaw = 0.2 + 1.5 * rear;
			fire = 1.25 + 0.85 * rear;
			eyes = 1.2 + 1.2 * rear;
			shake = 0.12 * curl + 0.42 * rear;
			if (!this.roared && clock >= ROAR) {
				this.roared = true;
				this.burst(15);
				this.onRoar?.();
			}
			if (clock > TURN) this.go('idle');
		} else if (state === 'enter') {
			x = 0; z = 0;
			if (!this.landed) {
				soft = 0.01;
				this.py.v -= GRAVITY * 3.2 * dt;
				air = 1;
				squash = 1.16;
				if (this.py.x <= 0) {
					this.py.x = 0;
					this.py.v = 0;
					this.landed = true;
					this.clock = 0;
					this.squash.v = -15;
					for (const j of this.joints) j.ev.z += this.dice.jit(7);
					this.onLand?.();
				}
			} else {
				y = 0;
				squash = 0.94;
				jaw = 1.1 * smooth(0.15, 0.4, clock);
				pitch = 0.2 * smooth(0.1, 0.4, clock);
				fire = 1.7;
				eyes = 1.8;
				shake = 0.12;
				if (clock > 0.8) this.go('idle');
			}
		} else if (state === 'dead') {
			fire = 1.9 * Math.exp(-clock * 2.1) * (0.8 + 0.2 * buzz);
			eyes = 1.6 * Math.exp(-clock * 4.5);
			air = 1;
		}

		// Shut like a door: low, head down, and everything it has in front of it.
		if (guard > 0.01 && (state === 'idle' || state === 'windup')) {
			x = mix(x, this.away.x * 0.5, guard);
			y = mix(y, -this.kneel * 0.4, guard);
			z = mix(z, 0.4, guard);
			pitch = mix(pitch, 0.24, guard);
			yaw *= 1 - guard * 0.7;
			roll *= 1 - guard;
			squash = mix(squash, 0.87 + breath * 0.01, guard);
			puff = mix(puff, 0.96, guard);
			jaw = mix(jaw, -0.1, guard);
			fire = mix(fire, 0.55, guard);
			eyes = mix(eyes, 1.5, guard);
			shake *= 1 - guard;
		}
		// Nothing holds it but habit.
		if (this.strain > 0.01 && state !== 'dead') {
			pitch -= 0.3 * this.strain;
			puff += 0.13 * this.strain;
			jaw += 1.1 * this.strain;
			fire += 1.8 * this.strain;
			eyes += 1.2 * this.strain;
			shake += 0.5 * this.strain;
		}

		this.air = air;
		const s = soft;
		this.px.w = 9 * s; this.py.w = 15 * s; this.pz.w = 9 * s; this.rx.w = 11 * s; this.ry.w = 10 * s; this.rz.w = 9 * s;
		this.px.to = x + buzz * shake;
		this.py.to = y;
		this.pz.to = z;
		this.rx.to = pitch;
		this.ry.to = yaw;
		this.rz.to = roll + buzz * shake * 0.08;
		this.squash.to = squash;
		this.puff.to = puff;
		this.jaw.to = jaw;
		let wide = 0;
		for (const j of this.chunks) {
			const own = clamp((hurt - j.onset * 0.8) / (1 - j.onset * 0.8));
			const base = (1 - this.shut) * Math.min(1.5, (own > 0.01 ? 0.22 + own * 1.15 : 0) + this.ails.crack * (0.14 + 0.2 * u.uBeat.value) + this.strain * 1.3) * (1 - guard * 0.7);
			j.gape.to = state === 'stun' ? base + 0.75 : base * (1 + breath * 0.07 + (state === 'windup' ? 0.35 : 0));
			wide = Math.max(wide, j.lost ? 1 : j.gape.x);
		}
		u.uWound.value = chase(u.uWound.value, smooth(0.03, 0.4, wide), 30, dt);
		// One eye goes first.
		const gutter = this.hp < 0.45 && grainy(t * 0.7) > 0.72 ? 0.4 : 1;
		if (state === 'idle' && grainy(t * 0.6 + 9) < hurt * 0.34) fire *= 0.45;
		this.fire = chase(this.fire, Math.max(0, fire), 22, dt);
		u.uFire.value = this.fire;
		u.uEyes.value = chase(u.uEyes.value, Math.max(0, eyes * gutter), 26, dt);
		u.uSear.value = this.sear;
		u.uSil.value = chase(u.uSil.value, state === 'dead' ? 0 : over, 5, dt);
	}

	private move(dt: number): void {
		for (const s of [this.px, this.py, this.pz, this.rx, this.ry, this.rz, this.squash, this.puff, this.jaw]) s.step(dt);
		for (const j of this.chunks) j.gape.step(dt);
		this.squash.x = clamp(this.squash.x, 0.55, 1.35);
		// Hit all it likes, it does not leave the picture.
		if (this.state !== 'attack') {
			fence(this.px, 3.6);
			fence(this.pz, 4.6);
		}
		fence(this.py, this.state === 'enter' ? 36 : 9);
		fence(this.rx, 0.62);
		fence(this.ry, 0.7);
		fence(this.rz, 0.5);
		// The floor is solid.
		const under = this.state === 'stun' || this.guard > 0.05 ? this.kneel + 0.3 : 0.5;
		if (this.py.x < -under && this.air < 0.5) this.py.x = -under;
		const wide = this.puff.x / Math.sqrt(this.squash.x);
		const tall = this.puff.x * this.squash.x;
		E.set(this.rx.x, this.ry.x, this.rz.x);
		BODY.compose(V.set(this.px.x, this.py.x, this.pz.x), Q.setFromEuler(E), S.set(wide, tall, wide));
		const a = mix(0.22, 1, this.air);
		E.set(this.rx.x * a, this.ry.x * mix(0.5, 1, this.air), this.rz.x * a);
		FEET.compose(V.set(this.px.x * mix(0.35, 1, this.air), Math.max(0, this.py.x) * mix(0.55, 1, this.air), this.pz.x * mix(0.4, 1, this.air)), Q.setFromEuler(E), S.set(mix(1, wide, 0.5), mix(1, tall, 0.6), 1));

		const t = this.time;
		const idle = this.inert ? 0 : this.state === 'idle' ? 1 : 0.2;
		const stun = this.state === 'stun' ? 1 : 0;
		const hurt = this.state === 'dead' ? 0 : 1 - this.hp;
		for (const i of this.order) {
			const j = this.joints[i]!;
			const { info } = j;
			const { role, side } = info;
			if (role === 'eye' || role === 'maw' || role === 'fangUp' || role === 'fangDown' || role === 'chunk' || j.lost) continue;
			W.set(0, 0, 0);
			R.set(0, 0, 0);
			// What sits in the middle has no side to swing to.
			const sign = Math.sign(side) * smooth(0.12, 0.5, Math.abs(side));
			if (role === 'limb') {
				const swing = Math.sin(t * 2.1 - 1 - Math.abs(side) * 0.8 + (sign > 0 ? 0.5 : 0));
				W.y += swing * 0.34 * idle + Math.sin(t * 4.7 + sign) * 0.5 * this.smug;
				W.x += sign * swing * 0.12;
				R.z += sign * swing * 0.07 * idle;
				R.x += Math.sin(t * 1.3 + j.phase) * 0.07 * idle;
				// Bolts worked loose: it hangs further off the body with every wound.
				W.x += sign * 0.95 * hurt;
				W.y -= 0.6 * hurt;
				R.z -= sign * 0.2 * hurt;
				// Up in front of the face.
				W.x -= sign * 2.1 * this.brace;
				W.y += 1.9 * this.brace;
				W.z += 2.4 * this.brace;
				R.z -= sign * 0.42 * this.brace;
				if (this.state === 'windup') {
					const k = clamp(this.clock / this.span);
					W.x += sign * 1.1 * k; W.y += 0.9 * k; W.z -= 1.2 * k; R.z += sign * 0.28 * k;
				}
				if (this.state === 'attack' && this.clock < 0.5) {
					W.x += sign * 1.6; W.z += 3; W.y += 1.4; R.z += sign * 0.5;
				}
				W.y -= 1.15 * stun; W.x += sign * 0.55 * stun; R.z -= sign * 0.26 * stun;
				// Crossed in front of it, higher than a flinch.
				W.x -= sign * 3.1 * this.guard; W.y += 2.3 * this.guard; W.z += 3.4 * this.guard; R.z += sign * 0.34 * this.guard;
				// Thrown wide.
				const wide = (this.state === 'turn' ? smooth(0.24, ROAR, this.clock) * (1 - smooth(0.76, 0.94, this.clock)) * 1.5 : 0) + this.wrath * 0.7 + this.fury * 0.35 * idle;
				W.x += sign * 1.1 * wide; W.y += 1.2 * wide; W.z += 0.6 * wide; R.z += sign * 0.26 * wide;
			} else if (role === 'foot') {
				// Shifts its weight: one foot, then the other.
				const beat = Math.sin(t * 1.15 + (side < 0 ? 0 : Math.PI));
				W.y += Math.max(0, beat - 0.72) * 2.6 * idle * (1 - this.fear);
				W.x += side * 0.5 * stun;
			} else if (role === 'crest') {
				R.z += Math.sin(t * 2.7 + j.phase) * 0.05 * idle - sign * 0.1 * this.fear;
				W.y += Math.sin(t * 2.1 - 1.6) * 0.16 * idle - 0.5 * this.fear - 0.6 * stun - 0.9 * this.guard;
				if (this.state === 'windup') W.y += 0.7 * clamp(this.clock / this.span);
			} else if (role === 'jaw') {
				W.y -= this.jaw.x * 0.85;
				R.z += this.jaw.x * 0.13 * (side < 0 ? 1 : -1);
			}
			V.copy(info.pivot).add(W);
			if (info.parent >= 0) {
				const p = this.joints[info.parent]!;
				// In the parent's frame, at the parent's true, lagging place.
				N.copy(V).sub(p.info.pivot).multiply(S.set(wide, tall, wide));
				E.set(p.e.x, p.e.y, p.e.z);
				V.copy(N).applyEuler(E).add(p.x);
				R.add(p.e);
			} else if (role === 'foot') {
				V.applyMatrix4(FEET);
				R.x += this.rx.x * a; R.y += this.ry.x * 0.5; R.z += this.rz.x * a;
			} else {
				V.applyMatrix4(BODY);
				R.x += this.rx.x; R.y += this.ry.x; R.z += this.rz.x;
			}
			const kk = j.k * j.k;
			const c = 2 * j.z * j.k;
			j.v.x += ((V.x - j.x.x) * kk - j.v.x * c) * dt;
			j.v.y += ((V.y - j.x.y) * kk - j.v.y * c) * dt;
			j.v.z += ((V.z - j.x.z) * kk - j.v.z * c) * dt;
			j.v.clampLength(0, 60);
			j.x.addScaledVector(j.v, dt);
			// Bolts, not elastic: a part only gets so far from its socket.
			N.copy(j.x).sub(V);
			const far = N.length();
			const most = role === 'core' ? 1.8 : role === 'crest' ? 1.5 : this.state === 'enter' || this.state === 'attack' ? 6 : 2.7;
			if (far > most) {
				j.x.copy(V).addScaledVector(N, most / far);
				j.v.multiplyScalar(0.6);
			}
			j.ev.x += ((R.x - j.e.x) * kk - j.ev.x * c) * dt;
			j.ev.y += ((R.y - j.e.y) * kk - j.ev.y * c) * dt;
			j.ev.z += ((R.z - j.e.z) * kk - j.ev.z * c) * dt;
			j.e.addScaledVector(j.ev, dt);
			const turn = j.info.role === 'core' ? 0.75 : 1.1;
			j.e.clampScalar(-turn, turn);
		}
	}

	// Held at the wall part by part: an arm thrown out is flattened against it,
	// and the body behind the arm still comes on.
	private press(wall: (z: number, into?: number) => number): void {
		const main = this.joints[this.body.core]!;
		const past = ({ info: { half, centre }, bone }: Joint) => {
			const m = bone.matrixWorld.elements;
			V.copy(centre).applyMatrix4(bone.matrixWorld);
			const x = Math.abs(m[0]!) * half.x + Math.abs(m[4]!) * half.y + Math.abs(m[8]!) * half.z;
			const z = Math.abs(m[2]!) * half.x + Math.abs(m[6]!) * half.y + Math.abs(m[10]!) * half.z;
			return Math.max(0, Math.max(wall(V.z - z, 0.1), wall(V.z + z, 0.1)) - V.x + x);
		};
		main.held = past(main);
		for (const i of this.order) {
			const j = this.joints[i]!;
			const { parent } = j.info;
			if (j.hidden || j.debris.on) {
				j.held = 0;
				continue;
			}
			if (j !== main) {
				const under = parent >= 0 ? this.joints[parent]! : main;
				j.held = Math.max(under.held, past(j));
			}
			j.bone.matrixWorld.elements[12]! += j.held;
		}
	}
	private write(): void {
		const s = this.scale;
		const wide = this.puff.x / Math.sqrt(this.squash.x);
		const tall = this.puff.x * this.squash.x;
		const squint = clamp(1 - this.squeeze * 0.75 - this.brace * 0.55 + this.fear * 0.3 - this.smug * 0.45 + this.flare * 0.4 + (this.uniforms.uEyes.value - 1) * 0.12, 0.12, 1.45);
		const blink = Math.sin(this.time * 1.7) > 0.992 ? 0.1 : 1;
		for (const i of this.order) {
			const j = this.joints[i]!;
			const { info, bone } = j;
			const m = bone.matrixWorld;
			if (j.hidden) {
				m.makeScale(0, 0, 0);
				continue;
			}
			if (j.debris.on) {
				M.makeScale(s * this.fade, s * this.fade, s * this.fade);
				m.compose(j.debris.p, j.debris.q, ONE).multiply(M).multiply(M.makeTranslation(-info.centre.x, -info.centre.y, -info.centre.z));
				continue;
			}
			const { role } = info;
			if (role === 'eye' || role === 'maw' || role === 'fangUp' || role === 'fangDown' || role === 'chunk') {
				V.copy(info.pivot);
				E.set(0, 0, 0);
				S.set(1, 1, 1);
				const open = this.jaw.x;
				if (role === 'eye') {
					V.x += this.look.x * 0.34;
					V.y += this.look.y * 0.26;
					S.y = squint * blink;
					S.x = 1 + (1 - squint) * 0.12;
				} else if (role === 'maw') {
					S.y = clamp(0.86 + open * 0.34, 0.6, 1.4);
				} else if (role === 'chunk') {
					// Out, forward and down, turning as a thing does that hangs by one end.
					const g = Math.max(0, j.gape.x);
					V.x += info.out.x * g;
					V.y += info.out.y * g - g * 0.16;
					V.z += g * 0.42;
					const lean = Math.min(0.55, g * 0.27);
					E.set(info.out.y * -lean, info.out.x * lean, (j.phase > 3 ? 1 : -1) * lean * 0.62);
				} else if (role === 'fangUp') V.y += open * 0.42;
				else V.y -= open * 0.62;
				m.copy(this.joints[info.parent]!.bone.matrixWorld)
					.multiply(M.makeTranslation(V.x, V.y, V.z))
					.multiply(M.makeRotationFromEuler(E))
					.multiply(M.makeScale(S.x, S.y, S.z))
					.multiply(M.makeTranslation(-info.pivot.x, -info.pivot.y, -info.pivot.z));
				continue;
			}
			E.set(j.e.x, j.e.y, j.e.z);
			V.copy(j.x).multiplyScalar(s).add(this.home);
			const foot = role === 'foot' ? 0.5 : 1;
			m.compose(V, Q.setFromEuler(E), S.set(s * mix(1, wide, foot), s * mix(1, tall, foot), s * mix(1, wide, foot)))
				.multiply(M.makeTranslation(-info.pivot.x, -info.pivot.y, -info.pivot.z));
			const grown = j.grow.x;
			// Out of its socket, not out of the air: thin first, then thick.
			if (grown !== 1) m.multiply(M.makeTranslation(info.pivot.x, info.pivot.y, info.pivot.z)).multiply(M.makeScale(Math.max(0.001, grown), Math.max(0.001, grown), Math.max(0.001, grown))).multiply(M.makeTranslation(-info.pivot.x, -info.pivot.y, -info.pivot.z));
		}
		if (this.wall && this.state !== 'dead') this.press(this.wall);
	}

	private tumble(j: Joint, dt: number): void {
		const d = j.debris;
		const { half } = j.info;
		const s = this.scale;
		d.age += dt;
		const floor = this.home.y;
		const inertia = (half.x * half.x + half.y * half.y + half.z * half.z) * s * s * 0.35 + 0.05;
		const h = dt / 2;
		for (let sub = 0; sub < 2; sub++) {
			d.v.y -= GRAVITY * h;
			d.p.addScaledVector(d.v, h);
			const turn = d.w.length();
			if (turn > 1e-4) d.q.premultiply(Q.setFromAxisAngle(N.copy(d.w).divideScalar(turn), turn * h));
			let touching = 0;
			let left = 0;
			for (let c = 0; c < 8; c++) {
				V.set(c & 1 ? half.x : -half.x, c & 2 ? half.y : -half.y, c & 4 ? half.z : -half.z).multiplyScalar(s).applyQuaternion(d.q);
				left = Math.min(left, V.x);
				const depth = floor - (d.p.y + V.y);
				if (depth < 0) continue;
				touching++;
				d.p.y += depth * 0.4;
				W.copy(d.w).cross(V).add(d.v); // Speed of this corner.
				if (W.y >= 0) continue;
				const lever = V.x * V.x + V.z * V.z;
				const j0 = (-(1 + (W.y < -5 ? FLOOR_BOUNCE : 0)) * W.y) / (1 + lever / inertia);
				if (W.y < -9) this.onThud?.(d.p, -W.y / 20);
				d.v.y += j0;
				N.set(-W.x, 0, -W.z).multiplyScalar(Math.min(0.5, (0.35 * j0) / (Math.hypot(W.x, W.z) + 0.01)));
				d.v.add(N);
				N.y = j0;
				d.w.addScaledVector(R.copy(V).cross(N), 1 / inertia);
			}
			// There is a wall on the side of the board, and the board is not hit by
			// what falls off its enemies.
			const over = this.wall ? this.wall(d.p.z) - d.p.x - left : 0;
			if (over > 0) {
				d.p.x += over;
				if (d.v.x < 0) {
					d.v.x *= -0.35;
					d.w.z -= d.v.x * 0.4;
				}
			}
			if (touching) {
				d.w.multiplyScalar(Math.exp(-h * 5));
				// Plates do not balance on their edges: they go over onto a face.
				N.set(0, 0, 1).applyQuaternion(d.q);
				W.set(0, N.y < 0 ? -1 : 1, 0);
				d.w.addScaledVector(R.copy(N).cross(W), h * 42);
				d.v.x *= Math.exp(-h * 2.5);
				d.v.z *= Math.exp(-h * 2.5);
			}
			d.w.clampLength(0, 22);
		}
	}
}

function fence(s: Spring, most: number): void {
	if (Math.abs(s.x) <= most) return;
	s.x = Math.sign(s.x) * most;
	s.v *= -0.2;
}

// A stuttering 0..1, the same for the same moment.
const grainy = (t: number) => {
	const s = Math.sin(Math.floor(t * 14) * 127.1) * 43758.5453;
	return s - Math.floor(s);
};
