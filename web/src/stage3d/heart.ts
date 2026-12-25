import * as THREE from 'three';
import type { Sparks } from './fx';
import { shared } from './glsl';
import { chase, clamp, Dice, mix, smooth, Spring } from './math';
import { lens, type Plan, Walls } from './place';
import { ash, dawn, glow, heart } from './scenery';
import { bar, sweep, weld } from './solid';

const DEEP = -60; // Where the heart hangs.
const BONE = '#171213';
const TALL = 37;
const HALF = 25;

// Two lobes and a point that leans, a little like the real thing.
function flesh(): THREE.BufferGeometry {
	const geo = new THREE.IcosahedronGeometry(1, 9);
	const pos = geo.attributes.position!;
	for (let i = 0; i < pos.count; i++) {
		let [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
		const w = mix(0.3, 1, smooth(-1.05, 0.25, y));
		const cleft = Math.exp(-((x - 0.06) ** 2) / 0.035) * smooth(0.1, 0.9, y);
		y += 0.16 * Math.exp(-((Math.abs(x - 0.04) - 0.44) ** 2) / 0.06) * smooth(0.2, 0.9, y) - 0.3 * cleft;
		// A groove down the front, between one half and the other.
		z -= 0.13 * Math.exp(-((x + y * 0.28 - 0.05) ** 2) / 0.012) * smooth(0, 0.6, z);
		const knot = 1 + 0.045 * Math.sin(x * 9 + y * 5) * Math.sin(z * 8 - y * 7);
		x = x * w * 1.02 * knot - 0.26 * smooth(0, -1, y);
		pos.setXYZ(i, x, y * 1.08 * knot, z * w * 0.86 * knot);
	}
	return geo;
}

// Cast at the first visit and kept, as the yard is.
let kept: ReturnType<typeof castCage> | null = null;
function castCage() {
	// The cage. Drawn round one middle, and leaned towards the heart by plan().
	const bones: THREE.BufferGeometry[] = [];
	const dice = new Dice(4);
	[-7, -16.5, -26, -36, -46.5, -58, -71].forEach((z, i) => {
		for (const s of [-1, 1]) {
			const path = Array.from({ length: 17 }, (_, n) => {
				const k = n / 16;
				// From the spine out and round, and in again at the foot.
				const a = mix(1.52, -0.72, k);
				return new THREE.Vector3(s * (HALF * Math.cos(a) ** 0.72 + 0.6), TALL * 0.44 + TALL * 0.56 * Math.sin(a) * (a < 0 ? 0.9 : 1), z + Math.sin(k * 3) * 2.4);
			});
			const wide = (k: number) => mix(1.75, 0.62, k ** 1.3) * (1 + 0.16 * Math.sin(k * 23 + i));
			bones.push(sweep(path, 6, wide, (k) => mix(1.3, 0.6, k), { color: BONE }));
			// Hot along the inside, where it faces the heart.
			bones.push(sweep(path.slice(2, 14).map((p) => p.clone().add(new THREE.Vector3(-s * 0.2, 0, -0.9))), 4, (k) => 0.35 + 0.5 * Math.sin(k * Math.PI), () => 0.5, { color: BONE, glow: 0.88 }));
			const joint = path[6]!;
			bones.push(bar(3.1, 2.6, 3, 0.7, { color: '#231c1c', at: [joint.x, joint.y, joint.z], turn: [0, 0, s * -0.7] }));
		}
		bones.push(bar(5.4, 4.4, 5.6, 1.1, { color: '#1f1818', at: [0, TALL + 0.6, z] }), bar(1.5, 7, 3, 0.5, { color: BONE, at: [0, TALL + 4.4, z - 1], turn: [0.35, 0, 0] }), bar(9.4, 1.6, 2.6, 0.5, { color: BONE, at: [0, TALL + 1.4, z] }));
		bones.push(bar(3.4, 3, 4.6, 0.8, { color: '#171213', at: [0, TALL + 0.4, z - 5] }));
	});
	// What has come down off them, along both walls.
	for (let i = 0; i < 34; i++) {
		const s = i & 1 ? 1 : -1;
		const h = dice.span(1.2, 5.2);
		bones.push(bar(h * dice.span(0.5, 1.1), h, h * 0.8, h * 0.2, { color: dice.next() > 0.5 ? '#1c1616' : '#151011', at: [s * dice.span(HALF * 0.62, HALF * 1.15), h * 0.32, dice.span(-60, -12)], turn: [dice.jit(0.4), dice.jit(1.2), s * dice.span(-0.1, 0.7)] }));
	}

	// What the heart pumps through, in units of its size.
	const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
	const pipes: THREE.BufferGeometry[] = [];
	const pipe = (points: THREE.Vector3[], r: number, hot = false) => {
		const line = new THREE.CatmullRomCurve3(points).getPoints(16);
		pipes.push(sweep(line, 8, (k) => r * mix(1.12, 0.92, k), (k) => r * mix(1.12, 0.92, k), { color: '#211918' }));
		for (const k of [3, 7, 11, 15]) {
			const p = line[k]!;
			const d = line[Math.min(16, k + 1)]!.clone().sub(line[k - 1]!).normalize().multiplyScalar(r * 0.28);
			pipes.push(sweep([p.clone().sub(d), p.clone().add(d)], 8, () => r * 1.26, () => r * 1.26, hot ? { color: BONE, glow: 0.92 } : { color: '#312624' }));
		}
	};
	pipe([V(0.12, 0.72, 0.1), V(0.14, 1.3, 0.12), V(-0.18, 1.62, 0), V(-0.62, 1.45, -0.16), V(-0.86, 2.6, -0.3)], 0.2);
	pipe([V(-0.22, 0.75, 0.26), V(-0.3, 1.12, 0.32), V(-0.8, 1.26, 0.2), V(-1.7, 1.5, 0.1), V(-2.9, 2.2, 0)], 0.15);
	pipe([V(0.52, 0.8, -0.05), V(0.6, 1.3, -0.05), V(0.72, 2, 0), V(0.66, 3, 0)], 0.16);
	pipe([V(0.82, 0.42, 0.1), V(1.3, 0.66, 0.2), V(1.9, 0.5, 0.1), V(3, 1.1, 0)], 0.12, true);
	pipe([V(-0.78, 0.2, 0.1), V(-1.3, 0.1, 0.25), V(-1.9, -0.3, 0.2), V(-2.8, -0.2, 0)], 0.1, true);
	pipe([V(0.6, -0.3, 0), V(1.1, -0.62, 0.1), V(1.7, -0.55, 0.1), V(2.6, -1.1, 0)], 0.09);
	return { ribs: weld(bones), cords: weld(pipes), flesh: flesh() };
}

// Inside the white heart: black ribs with the light behind them, ash going
// up, and the thing itself at the back, in no hurry.
export class Core extends Walls {
	private seat = new THREE.Vector4(0, 0, 20, 0);
	private beats = new THREE.Vector2();
	private hot = { value: 0 };
	private lift = { value: 0 };
	private box = new THREE.Vector4(0, 40, 50, 45);
	private back: THREE.Mesh;
	private ribs: THREE.Mesh;
	private body = new THREE.Group();
	private cords: THREE.Mesh;
	private halo = glow([1, 0.72, 0.36], 30, 24);
	private low = glow([1, 0.58, 0.22], 70, 10);
	private flakes: ReturnType<typeof ash>;
	private phase = 0;
	private swell = new Spring(13, 0.32);

	constructor(sparks: Sparks) {
		super(3, { color: '#171213', wet: [0.5, 0.72, 0.22], rain: 0, pale: 1 }, sparks);
		const { metal } = this;
		const made = (kept ??= castCage());
		this.back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dawn(this.seat));
		this.back.layers.enable(1);

		this.ribs = new THREE.Mesh(made.ribs, metal);
		this.ribs.matrixAutoUpdate = false;
		this.cords = new THREE.Mesh(made.cords, metal);
		const meat = new THREE.Mesh(made.flesh, heart(this.beats, this.hot));
		meat.layers.enable(1);
		this.body.add(meat, this.cords);

		this.flakes = ash(this.box, this.lift);
		this.group.add(this.back, this.ribs, this.body, this.halo.mesh, this.low.mesh, this.flakes.mesh);

		// At the lens: the end of a rib, and a sinew.
		const horn = lens(256, 512, 4, (g) => {
			g.beginPath();
			g.moveTo(20, -10);
			g.quadraticCurveTo(250, 170, 150, 500);
			g.quadraticCurveTo(150, 230, -20, 110);
			g.fill();
			g.lineWidth = 9;
			g.beginPath();
			g.moveTo(120, -10);
			g.quadraticCurveTo(170, 60, 256, 70);
			g.stroke();
		});
		const one = new THREE.Mesh(new THREE.PlaneGeometry(8, 16).translate(2.4, -8, 0), horn);
		this.near.add(one, new THREE.Mesh(one.geometry, horn));
	}

	override plan(p: Plan): void {
		super.plan(p);
		const F = shared.uFloor.value;
		const { wide } = p;
		const k = (p.camD + 104) / p.camD;
		this.back.position.set(p.camX, p.camY, -104);
		this.back.scale.set(p.halfW * k * 1.25, p.camD * 0.268 * k * 1.25, 1);
		// Straight behind the foe and well past the edges of it.
		const far = (p.camD - DEEP) / p.camD;
		const size = p.foeSize * far * (wide ? 0.5 : 0.8);
		const x = p.camX + (p.foeX - (wide ? 0 : p.foeSize * 0.34) - p.camX) * far;
		const y = Math.max(F + size, p.camY + (p.foeY + p.foeSize * (wide ? 0.2 : 0.16) - p.camY) * far);
		this.body.position.set(x, y, DEEP);
		this.body.scale.setScalar(size);
		const lit = (p.camD + 104) / (p.camD - DEEP);
		this.seat.set(p.camX + (x - p.camX) * lit, p.camY + (y - p.camY) * lit, size * lit, 0);
		this.halo.mesh.position.set(x, y, DEEP + size * 0.9 + 2);
		this.halo.mesh.scale.setScalar(size / 15);
		this.low.mesh.position.set(p.camX, F + 3, -34);
		// The cage opens round the page in front and round the heart at the back.
		const sx = wide ? 1 : 0.5;
		const sy = wide ? 1 : Math.max(1, (p.camY + p.camD * 0.268 - F) / TALL);
		const lean = ((x - p.camX) / -DEEP) * 0.72;
		this.ribs.matrix.set(sx, 0, -lean, p.camX, 0, sy, 0, F, 0, 0, 1, 0, 0, 0, 0, 1);
		this.ribs.matrixWorldNeedsUpdate = true;
		this.box.set(p.camX, p.halfW * 1.08, p.camY + p.camD * 0.268 * 1.9 - F, p.camD);
		const [one, two] = this.near.children as [THREE.Mesh, THREE.Mesh];
		const nz = p.camD * 0.36;
		const q = (p.camD - nz) / p.camD;
		one.position.set(p.camX - p.halfW * q * 1.12, p.camY + p.camD * 0.268 * q + 1, nz);
		two.position.set(p.camX + p.halfW * q * 1.12, p.camY + p.camD * 0.268 * q + 2, nz - 1);
		one.scale.set(wide ? 0.5 : 0.24, wide ? 0.5 : 0.3, 1);
		two.scale.set(wide ? -0.55 : -0.26, wide ? 0.55 : 0.32, 1);
	}

	override thin(tier: number): void {
		super.thin(tier);
		this.flakes.share(this.share * (this.calm ? 0.5 : 1));
	}

	override strike(): void {
		super.strike();
		// Shut all at once, and what was in it goes out through the room.
		this.swell.x = Math.max(this.swell.x, 0.2);
		this.swell.v = -4.6;
		this.phase = 0;
		shared.uPulse.value.set(this.body.position.x, this.body.position.y, DEEP + 10, 0);
		shared.uPulseK.value = this.calm ? 0.35 : 1;
		const { x, y } = this.body.position;
		this.sparks.burst(x, y, DEEP + 16, 90, 46, 0.2, 1, 0.16);
		this.blow(2.6);
	}

	override step(dt: number, t: number): void {
		super.step(dt, t);
		const { omen, struck, beats } = this;
		const over = shared.uOver.value;
		const flood = shared.uFlood.value;
		// Two knocks and a rest. It holds its breath before the great one.
		this.phase += dt * mix(0.52, 0.95, over) * (1 - 0.75 * omen);
		const p = this.phase % 1;
		const knock = (at: number, long: number) => (p > at ? Math.exp(-(p - at) * long) * smooth(at, at + 0.025, p) : 0);
		const calm = this.calm ? 0.5 : 1;
		this.swell.to = omen * omen * 0.2 + Math.sin(t * 34) * 0.012 * smooth(0.6, 1, omen) * calm;
		this.swell.step(dt);
		beats.set(knock(0, 11) * 0.055 * calm + this.swell.x, (knock(0.17, 9) * 0.075 + knock(0, 14) * 0.02) * calm + this.swell.x * 0.9);
		const thump = Math.exp(-struck * 3.2);
		this.hot.value = clamp(knock(0.02, 6) * 0.22 + omen * omen * 0.75 + thump * 0.8 + over * 0.4 + flood * 0.2, 0, 1.2);
		this.seat.w = knock(0.02, 5) * 0.45 * calm + omen * 0.7 + thump * 1.1 * calm + over * 0.5;
		this.cords.scale.setScalar(1 + beats.x * 0.5);
		const dim = mix(0.45, 1, shared.uDim.value);
		this.halo.power.value = (0.34 + this.hot.value * 0.5 + over * 0.2) * dim;
		this.low.power.value = (0.3 + over * 0.3 + flood * 0.4) * dim;
		this.lift.value += dt * (over * 5 + thump * 16 + Math.max(0, this.gust.x) * 1.5);
		if (shared.uPulseK.value > 0) {
			shared.uPulse.value.w += dt * 118;
			shared.uPulseK.value = chase(shared.uPulseK.value, 0, 1.9, dt);
			if (shared.uPulse.value.w > 150) shared.uPulseK.value = 0;
		}
		this.near.children.forEach((c, i) => (c.rotation.z = Math.sin(t * 0.5 + i * 2) * 0.015 + this.gust.x * 0.02));
	}

	override dispose(): void {
		super.dispose();
		shared.uPulseK.value = 0;
	}
}
