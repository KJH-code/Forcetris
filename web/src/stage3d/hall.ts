import * as THREE from 'three';
import type { Place } from '../core/types';
import type { Sparks } from './fx';
import { shared } from './glsl';
import { clamp, Dice, mix, Spring } from './math';
import { lens, type Plan, Walls } from './place';
import { fire, glow } from './scenery';
import { bar, dress, weld } from './solid';

const HEARTH_Z = -34;

// The deep forge: a hall round one great hearth.
export class Hall extends Walls {
	private open = { value: 0 };
	private hearth = new THREE.Group();
	private doors: THREE.Mesh[] = [];
	private side: { group: THREE.Group; door: THREE.Mesh }[] = [];
	private gears: THREE.Mesh[] = [];
	private hammer = new THREE.Group();
	private chains: THREE.InstancedMesh;
	private hangs: { x: number; y: number; z: number; n: number; size: number; phase: number }[] = [];
	private glows: { mesh: THREE.Mesh; power: { value: number }; base: number; kind: number }[] = [];
	private roof: THREE.Mesh;
	private doorSpring = new Spring(9, 0.5);
	private m = new THREE.Matrix4();
	private v = new THREE.Vector3();
	private q = new THREE.Quaternion();
	private e = new THREE.Euler();
	private s = new THREE.Vector3();

	constructor(place: Place, sparks: Sparks) {
		super(place, { color: '#4d4748', wet: [0.42, 0.6, 0.5], rain: 0, pale: 0 }, sparks);
		const F = shared.uFloor.value;
		// Shell: back wall, ribs, pillars, roof beams. One mesh.
		const parts: THREE.BufferGeometry[] = [];
		const dice = new Dice(5);
		for (let x = -78; x <= 78; x += 12) {
			for (let y = 0; y < 6; y++) {
				parts.push(bar(11.6, 11.4, 3, 0.8, { color: dice.next() > 0.5 ? '#3a3336' : '#2f292c', at: [x + (y & 1 ? 6 : 0), F + 5.6 + y * 11.8, -47 + dice.jit(0.8)] }));
			}
		}
		for (const [x, z, w] of [[-31, -38, 5], [31, -38, 5], [-17, -19, 3.2], [47, -28, 5], [-50, -28, 5]] as const) {
			parts.push(bar(w, 70, w, 0.7, { color: '#463c40', at: [x, F + 35, z] }));
			for (let y = 6; y < 64; y += 13) parts.push(bar(w * 1.35, 1.7, w * 1.35, 0.4, { color: '#54494d', at: [x, F + y, z] }));
			parts.push(bar(w * 1.7, 3, w * 1.7, 0.6, { color: '#54494d', at: [x, F + 1.5, z] }));
		}
		const roof: THREE.BufferGeometry[] = [];
		for (const [y, z] of [[39, -20], [47, -36], [33, -30]] as const) roof.push(bar(170, 2.6, 2.6, 0.5, { color: '#3b3337', at: [0, F + y, z] }));
		for (let x = -66; x < 70; x += 6.6) roof.push(bar(0.7, 12, 0.7, 0.2, { color: '#3b3337', at: [x, F + 40, -29], turn: [0, 0, x % 13 < 6 ? 0.55 : -0.55] }));
		// Clutter along the floor, so the river has banks.
		for (let i = 0; i < 26; i++) {
			const x = dice.jit(52);
			const s = dice.span(0.7, 2.4);
			parts.push(bar(s * dice.span(1, 2.4), s, s * 1.5, 0.22, { color: '#4a4043', at: [x, F + s / 2 - 0.1, dice.span(-32, -15)], turn: [0, dice.jit(1), dice.jit(0.12)] }));
		}
		const shell = new THREE.Mesh(weld(parts), this.metal);
		this.roof = new THREE.Mesh(weld(roof), this.metal);
		this.group.add(shell, this.roof);

		// The great hearth, straight behind the foe.
		const ring = new THREE.Shape();
		const oct = (r: number) => Array.from({ length: 8 }, (_, i) => new THREE.Vector2(Math.cos((i + 0.5) * Math.PI / 4) * r, Math.sin((i + 0.5) * Math.PI / 4) * r));
		ring.setFromPoints(oct(14.5));
		ring.holes.push(new THREE.Path(oct(11.2).reverse()));
		const frame = [dress(new THREE.ExtrudeGeometry(ring, { depth: 4, bevelSize: 0.6, bevelThickness: 0.6, bevelSegments: 1 }), { color: '#574b50' })];
		for (let i = 0; i < 8; i++) {
			const a = (i * Math.PI) / 4;
			frame.push(bar(2.6, 5.4, 1.4, 0.4, { color: '#6b5d61', at: [Math.cos(a) * 12, Math.sin(a) * 12, 5], turn: [0, 0, a] }));
		}
		const mouth = new THREE.Mesh(new THREE.CircleGeometry(11.6, 8, Math.PI / 8), fire(this.open, 11));
		this.hearth.add(new THREE.Mesh(weld(frame), this.metal), mouth);
		for (const s of [-1, 1]) {
			const leaf = [bar(11, 23, 1.2, 0.4, { color: '#3f3539', at: [s * 5.5, 0, 0] })];
			for (const y of [-8, -2.7, 2.7, 8]) leaf.push(bar(9.4, 2.2, 1, 0.3, { color: '#584c50', at: [s * 5.4, y, 0.9] }));
			for (const y of [-5.4, 0, 5.4]) leaf.push(bar(7.4, 0.5, 0.4, 0.1, { glow: 0.62, at: [s * 5.2, y, 0.65] }));
			const door = new THREE.Mesh(weld(leaf), this.metal);
			door.position.z = 2.2;
			this.doors.push(door);
			this.hearth.add(door);
		}
		this.group.add(this.hearth);

		// Two more down the hall, that open when the whole place does.
		for (let i = 0; i < 2; i++) {
			const g = new THREE.Group();
			const jamb = [
				bar(2.6, 17, 4, 0.5, { color: '#574b50', at: [-6.6, 8.5, 0] }), bar(2.6, 17, 4, 0.5, { color: '#574b50', at: [6.6, 8.5, 0] }),
				bar(17, 3.4, 4.6, 0.6, { color: '#63565a', at: [0, 17.6, 0] }), bar(17, 1.6, 6, 0.4, { color: '#63565a', at: [0, 0.8, 0.6] }),
			];
			g.add(new THREE.Mesh(weld(jamb), this.metal));
			const blaze = new THREE.Mesh(new THREE.PlaneGeometry(12, 16), fire(this.open, 8));
			blaze.position.set(0, 8, -1.2);
			const leaf = [bar(11.6, 15.6, 0.9, 0.3, { color: '#3f3539' })];
			for (const y of [-5, -1.7, 1.7, 5]) leaf.push(bar(8, 0.7, 0.4, 0.1, { glow: 0.55, at: [0, y, 0.5] }));
			const door = new THREE.Mesh(weld(leaf), this.metal);
			g.add(blaze, door);
			this.side.push({ group: g, door });
			this.group.add(g);
		}

		// Gears against the left wall.
		for (const [r, x, y, z, teeth] of [[9, -24, 21, -30, 14], [5.4, -12.5, 29.5, -31, 9], [6.4, 30, 30, -36, 10]] as const) {
			const shape = new THREE.Shape();
			for (let i = 0; i < teeth * 4; i++) {
				const a = ((i + 0.5) / (teeth * 4)) * Math.PI * 2;
				const rr = i % 4 < 2 ? r : r * 0.83;
				if (i) shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
				else shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
			}
			for (let i = 0; i < 5; i++) {
				const hole = new THREE.Path();
				const a = (i / 5) * Math.PI * 2;
				for (let k = 0; k < 4; k++) {
					const [da, dr] = [[-0.42, 0.34], [-0.48, 0.68], [0.48, 0.68], [0.42, 0.34]][k]!;
					const px = Math.cos(a + da!) * r * dr!;
					const py = Math.sin(a + da!) * r * dr!;
					if (k) hole.lineTo(px, py);
					else hole.moveTo(px, py);
				}
				shape.holes.push(hole);
			}
			const gear = new THREE.Mesh(dress(new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelSize: 0.22, bevelThickness: 0.25, bevelSegments: 1 }), { color: '#5a4d51' }), this.metal);
			gear.position.set(x, y, z);
			gear.userData.rate = 3.2 / r;
			this.gears.push(gear);
			this.group.add(gear);
		}

		// The drop hammer that never stops, far behind the play.
		this.hammer.add(new THREE.Mesh(weld([
			bar(2, 40, 2, 0.4, { color: '#5b4f53', at: [0, 24, 0] }), bar(9, 6.4, 6, 1, { color: '#5f5357', at: [0, 3.2, 0] }), bar(9.6, 1.2, 6.6, 0.3, { color: '#74676b', at: [0, 5, 0] }),
		]), this.metal));
		const block = new THREE.Mesh(weld([bar(12, 3.6, 8, 0.8, { color: '#5b4f53', at: [0, 1.8, 0] }), bar(9, 1, 6, 0.3, { glow: 0.5, at: [0, 3.9, 0] })]), this.metal);
		block.position.set(-3, F, -28);
		block.name = 'anvil';
		this.group.add(block, this.hammer);

		const link = dress(new THREE.TorusGeometry(0.5, 0.15, 5, 8).scale(0.72, 1.12, 1), { color: '#6a5d61' });
		this.chains = new THREE.InstancedMesh(link, this.metal, 170);
		this.chains.frustumCulled = false;
		this.group.add(this.chains);

		for (let i = 0; i < 5; i++) {
			const cold = i === 2 || i === 3;
			const half = ([[34, 26], [60, 15], [9, 34], [6, 30], [24, 11]] as const)[i]!;
			const { mesh, power } = glow(cold ? [0.16, 0.25, 0.36] : [0.95, 0.2, 0.035], half[0], half[1], cold);
			this.glows.push({ mesh, power, base: [0.2, 0.2, 0.4, 0.3, 0.12][i]!, kind: i });
			this.group.add(mesh);
		}
		this.buildNear();
	}

	private buildNear(): void {
		const chain = lens(128, 512, 3.2, (g) => {
			g.lineWidth = 9;
			for (let y = -10; y < 380; y += 46) {
				g.beginPath();
				g.ellipse(64, y, Math.round((y + 10) / 46) % 2 ? 4 : 19, 29, 0, 0, 7);
				g.stroke();
			}
			g.lineWidth = 19;
			g.beginPath();
			g.moveTo(64, 385);
			g.lineTo(64, 420);
			g.arc(52, 446, 28, -0.9, 3.3);
			g.stroke();
		});
		const one = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 17.6).translate(0, -8.8, 0), chain);
		const two = new THREE.Mesh(one.geometry, chain);
		this.near.add(one, two);
	}

	override plan(p: Plan): void {
		super.plan(p);
		const F = shared.uFloor.value;
		// Things far away are placed by where they should be seen.
		const seen = (at: number, cam: number, z: number) => cam + ((at - cam) * (p.camD - z)) / p.camD;
		this.hearth.position.set(seen(p.foeX, p.camX, HEARTH_Z), Math.max(F + 9.5, seen(p.foeY + (p.wide ? 1 : 0.6), p.camY, HEARTH_Z)), HEARTH_Z);
		this.hearth.scale.setScalar(p.wide ? 1.12 : 0.66);
		this.roof.position.y = p.wide ? 0 : 26;
		this.side[0]!.group.position.set(p.wide ? seen(p.camX - p.halfW * 0.8, p.camX, -36) : -19, F, -36);
		this.side[1]!.group.position.set(p.wide ? seen(p.camX + p.halfW * 1.05, p.camX, -40) : 21, F, -40);
		this.hammer.position.x = this.group.getObjectByName('anvil')!.position.x = p.wide ? seen(6.5, p.camX, -28) : -13;
		const at = [
			[this.hearth.position.x, this.hearth.position.y, -29], [p.camX, F + 6, -20],
			[p.camX - p.halfW * 0.55, F + 26, -16], [p.camX + p.halfW * 0.25, F + 28, -24], [p.camX, F + 2, -5],
		];
		this.glows.forEach(({ mesh }, i) => mesh.position.set(...(at[i] as [number, number, number])));
		this.glows[2]!.mesh.rotation.z = this.glows[3]!.mesh.rotation.z = -0.28;
		const top = p.camY + p.camD * 0.3;
		this.hangs = p.wide
			? [
				{ x: seen(-15.5, p.camX, -9), y: top + 6, z: -9, n: 17, size: 1, phase: 0 }, { x: seen(-11.5, p.camX, -15), y: top + 9, z: -15, n: 25, size: 1.1, phase: 2 },
				{ x: seen(8.6, p.camX, -12), y: top + 8, z: -12, n: 15, size: 1, phase: 4 }, { x: seen(p.camX + p.halfW * 0.9, p.camX, -8), y: top + 6, z: -8, n: 13, size: 1.1, phase: 1 },
				{ x: seen(p.foeX - 8, p.camX, -22), y: top + 13, z: -22, n: 22, size: 1.3, phase: 3 },
			]
			: [
				{ x: -7.4, y: top + 4, z: -6, n: 15, size: 0.85, phase: 0 }, { x: 8.2, y: top + 4, z: -8, n: 20, size: 0.85, phase: 2 },
				{ x: -9.4, y: top + 8, z: -16, n: 32, size: 1.1, phase: 4 }, { x: 10.8, y: top + 9, z: -20, n: 34, size: 1.1, phase: 1 },
			];
		const [one, two] = this.near.children as [THREE.Mesh, THREE.Mesh];
		const nz = p.camD * 0.36;
		const k = (p.camD - nz) / p.camD;
		one.position.set(p.camX - p.halfW * k * (p.wide ? 0.95 : 0.98), p.camY + p.camD * 0.268 * k + 1.5, nz);
		two.position.set(p.camX + p.halfW * k * (p.wide ? 0.95 : 0.98), p.camY + p.camD * 0.268 * k + (p.wide ? 7 : 5), nz - 1);
		one.scale.setScalar(p.wide ? 0.42 : 0.3);
		two.scale.setScalar(p.wide ? 0.5 : 0.36);
	}

	override step(dt: number, t: number): void {
		super.step(dt, t);
		const over = shared.uOver.value;
		const flood = shared.uFlood.value;
		this.doorSpring.to = clamp(over + flood * 0.35);
		const wide = this.doorSpring.step(dt);
		this.open.value = clamp(0.3 + wide * 0.7);
		this.doors[0]!.position.x = -0.35 - Math.max(0, wide) * 11.6;
		this.doors[1]!.position.x = 0.35 + Math.max(0, wide) * 11.6;
		for (const { door } of this.side) door.position.set(0, 8 + Math.max(0, wide) * 14.6, 0.4);
		this.gears.forEach((g, i) => (g.rotation.z += dt * (i === 1 ? -1 : 1) * g.userData.rate * (0.4 + over * 1.4)));
		const beat = (t % 3.6) / 3.6;
		const fall = beat < 0.75 ? Math.sin((beat / 0.75) * Math.PI * 0.5) : Math.max(0, 1 - ((beat - 0.75) / 0.045) ** 2);
		this.hammer.position.set(this.hammer.position.x, shared.uFloor.value + 4.4 + fall * 9, -28);
		const wind = this.gust.x;
		let n = 0;
		for (const c of this.hangs) {
			const sway = Math.sin(t * 0.7 + c.phase) * 0.055 + wind * 0.05;
			let x = c.x;
			let y = c.y;
			let a = sway;
			for (let i = 0; i < c.n; i++) {
				a = sway * (0.6 + i * 0.05) + Math.sin(t * 1.3 + c.phase - i * 0.16) * 0.022;
				x += Math.sin(a) * 1.02 * c.size;
				y -= Math.cos(a) * 1.02 * c.size;
				this.e.set(0, i & 1 ? 1.45 : 0.15, a);
				this.m.compose(this.v.set(x, y, c.z), this.q.setFromEuler(this.e), this.s.setScalar(c.size * (i === c.n - 1 ? 1.7 : 1)));
				if (n < 170) this.chains.setMatrixAt(n++, this.m);
			}
		}
		this.chains.count = n;
		this.chains.instanceMatrix.needsUpdate = true;
		this.near.children.forEach((c, i) => (c.rotation.z = Math.sin(t * 0.6 + i * 2) * 0.035 + wind * 0.03));
		const flick = 0.9 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
		for (const g of this.glows) {
			const warm = g.kind !== 2 && g.kind !== 3;
			g.power.value = g.base * (warm ? flick * (1 + over * 2.3 + flood * 4) * mix(g.kind === 0 ? 1.3 : 0.4, 1, shared.uDim.value) : mix(0.6, 1, shared.uDim.value) * (1 - over * 0.5));
		}
	}
}
