import * as THREE from 'three';
import type { Sparks } from './fx';
import { shared } from './glsl';
import { Hall } from './hall';
import { chase, clamp, Dice, mix, smooth } from './math';
import type { Plan } from './place';
import { glow, pour } from './scenery';
import { bar, rod, turned, weld } from './solid';

const POURS = 0.22; // Seconds from the lip of the ladle to the foe.
const RUNS = 0.5; // How long it goes on running once it is there.

interface Fall {
	sheet: THREE.Mesh;
	shape: THREE.Vector4;
	spout: THREE.Mesh;
	halo: ReturnType<typeof glow>;
	owed: number;
}

// The deep forge at work: the same hall, with metal coming down its walls and
// a ladle of it over whoever stands in the middle.
export class Foundry extends Hall {
	private falls: Fall[] = [];
	private ladle = new THREE.Group();
	private cup = new THREE.Group();
	private brim: THREE.Mesh;
	private shape = new THREE.Vector4(0.5, 4, 0, 0);
	private stream = pour(this.shape);
	private heat = glow([1, 0.34, 0.07], 5, 5);
	private tilt = 0;
	private dice = new Dice(29);

	constructor(sparks: Sparks) {
		super(2, sparks);
		const { metal } = this;
		for (const [w, seed] of [[2.5, 0], [1.05, 3], [0.8, 7]] as const) {
			const shape = new THREE.Vector4(w, 30, 1.2, -0.2);
			const sheet = pour(shape);
			const dice = new Dice(seed + 2);
			const stone = [
				bar(w * 2 + 2.4, 1.3, 5.4, 0.4, { color: '#5d5054', at: [0, -0.75, -1.6] }), bar(1.3, 3.2, 5.8, 0.4, { color: '#6b5d61', at: [-w - 0.75, 0.5, -1.6] }), bar(1.3, 3.2, 5.8, 0.4, { color: '#6b5d61', at: [w + 0.75, 0.5, -1.6] }),
				bar(w * 2 + 5, 7.5, 3, 0.6, { color: '#3f3539', at: [0, 1.6, -5.6] }), bar(w * 2 + 3.4, 1.2, 1.4, 0.3, { color: '#6b5d61', at: [0, 5, -3.8] }), bar(w * 2, 0.7, 4.6, 0.1, { glow: 0.86, at: [0, 0.15, -1.9] }),
				rod([-w - 0.7, -1.2, 0.4], [-w - 0.7, -5.4, -3.4], 0.7, { color: '#4b4044' }), rod([w + 0.7, -1.2, 0.4], [w + 0.7, -5.4, -3.4], 0.7, { color: '#4b4044' }),
			];
			// What has set round the lip of it.
			for (let i = 0; i < 5; i++) stone.push(bar(dice.span(0.5, 1), dice.span(0.8, 2.4), 0.7, 0.2, { color: '#33292b', at: [(i & 1 ? 1 : -1) * w * dice.span(0.85, 1.25), -1.3 - dice.next(), 1.1] }));
			const spout = new THREE.Mesh(weld(stone), metal);
			const halo = glow([1, 0.27, 0.05], 8 + w * 3, 9);
			for (const o of [sheet, halo.mesh]) o.layers.enable(1);
			this.falls.push({ sheet, shape, spout, halo, owed: 0 });
			this.group.add(sheet, spout, halo.mesh);
		}

		// The ladle, in units of its own size, turning about its trunnions.
		const steel = { color: '#74666a' };
		this.cup.add(new THREE.Mesh(weld([
			turned([[0, -1.18], [0.66, -1.18], [0.8, -1.06], [1.0, 0.72], [1.12, 0.78], [1.12, 0.98], [0.9, 0.98], [0.86, 0.7], [0.7, -0.9]], 12, { color: '#665a5e' }),
			turned([[0.86, -0.5], [1, -0.5], [1.03, -0.28], [0.89, -0.28]], 12, steel), turned([[0.96, 0.24], [1.08, 0.24], [1.1, 0.46], [0.98, 0.46]], 12, steel),
			bar(0.6, 0.34, 0.62, 0.1, { color: '#74666a', at: [-1.2, 0.84, 0], turn: [0, 0, -0.3] }),
			bar(0.34, 0.34, 2.7, 0.08, { color: '#8a7c80', at: [0, 0.06, 0] }),
			...[-0.55, 0, 0.55].map((x) => bar(0.2, 0.62, 0.08, 0.03, { glow: 0.6, at: [x, -0.02, 0.98 - Math.abs(x) * 0.3] })),
		]), metal));
		this.brim = new THREE.Mesh(weld([turned([[0, 0.02], [0.88, 0], [0.88, -0.05], [0, -0.05]], 12, { glow: 0.97 })]), metal);
		this.cup.add(this.brim);
		const yoke = [bar(0.42, 0.42, 3.1, 0.1, { color: '#6b5d61', at: [0, 2.06, 0] }), bar(0.9, 0.7, 0.9, 0.16, { color: '#7d6f74', at: [0, 2.5, 0] })];
		for (const z of [-1.36, 1.36]) yoke.push(bar(0.36, 2.3, 0.2, 0.07, { color: '#5b4f53', at: [0, 1, z] }), turned([[0, -0.12], [0.34, -0.12], [0.34, 0.12], [0, 0.12]], 8, { color: '#8a7c80', turn: [Math.PI / 2, 0, 0], at: [0, 0.06, z * 1.06] }));
		for (const x of [-0.22, 0.22]) yoke.push(rod([x, 2.7, 0], [x, 22, 0], 0.09, { color: '#4b4044' }));
		this.ladle.add(this.cup, new THREE.Mesh(weld(yoke), metal));
		this.ladle.traverse((o) => {
			o.castShadow = true;
			o.layers.enable(1);
		});
		this.stream.layers.enable(1);
		this.stream.visible = false;
		this.stream.renderOrder = 1;
		this.group.add(this.ladle, this.stream, this.heat.mesh);
	}

	override plan(p: Plan): void {
		super.plan(p);
		const F = shared.uFloor.value;
		const { wide } = p;
		const where = wide ? [[0.95, 0.4, -27], [-0.855, 0.3, -16.5], [0.205, 0.16, -25]] : [[0.88, 0.86, -26], [-0.12, 0.96, -30], [0.42, 1.1, -40]];
		this.falls.forEach(({ sheet, shape, spout, halo }, i) => {
			const [u, v, z] = where[i] as [number, number, number];
			const { x, y } = this.seen(u, v, z);
			const s = wide ? 1 : 0.85;
			spout.position.set(x, y, z);
			spout.scale.setScalar(s);
			sheet.position.set(x, y + 0.35 * s, z + 1.2 * s);
			shape.set(shape.x, y - F + 0.35, 1.2, -0.2);
			sheet.scale.set(shape.x * s, shape.y, 1);
			halo.mesh.position.set(x, F + 3, z + 2.2);
		});
	}

	// Where the metal comes down: a little off the middle, to clear the page's
	// own words on a wide screen.
	private get lip(): number {
		return this.p.foeX + this.p.foeSize * 0.09;
	}
	override strike(): void {
		super.strike();
		this.tilt = 1.2; // Never told of, it is there all the same.
		this.mark.x = this.lip;
	}

	override step(dt: number, t: number): void {
		super.step(dt, t);
		const { p, sparks, dice, omen, struck, mark } = this;
		const F = shared.uFloor.value;
		const flick = 0.9 + 0.1 * Math.sin(t * 6.1) * Math.sin(t * 2.7);
		const dim = mix(0.4, 1, shared.uDim.value);
		this.falls.forEach((fall, i) => {
			fall.halo.power.value = [0.42, 0.42, 0.2][i]! * flick * (1 + shared.uOver.value + shared.uFlood.value * 2) * dim;
			fall.owed += dt * [26, 20, 8][i]! * this.share * sparks.amount;
			const { x, z } = fall.sheet.position;
			for (; fall.owed > 1; fall.owed--) sparks.spit(x + dice.jit(fall.shape.x * 0.9), F + 0.3, z + 0.8, 11, 0.1);
		});

		// Down out of the roof, over, and back up.
		const after = struck < RUNS + 0.1 ? 1 : 1 - smooth(RUNS + 0.1, 1.9, struck);
		const down = Math.max(smooth(0, 0.55, omen), after);
		const lean = Math.max(smooth(0.42, 0.98, omen), struck < RUNS ? 1 : 1 - smooth(RUNS, RUNS + 0.55, struck)) * 1.2;
		this.tilt = chase(this.tilt, lean, 16, dt);
		const r = p.foeSize * (p.wide ? 0.25 : 0.27);
		const lip = this.lip;
		const top = p.camY + p.camD * 0.268;
		const low = p.wide ? Math.max(mark.y + r * 1.15, p.camY + p.camD * 0.268 * 0.36) : Math.min(top - r * 0.35, mark.y + r * 1.3);
		const sway = this.gust.x * 0.05 + Math.sin(t * 0.8) * 0.02;
		const y = mix(top + r * (p.wide ? 0.75 : 1.6), low, down);
		this.ladle.scale.setScalar(r);
		this.ladle.position.set(lip + r * 1.3 + sway * 3, y, mark.z + (p.wide ? 0.4 : -1.5));
		this.ladle.rotation.set(0, -0.18, sway);
		this.cup.rotation.z = this.tilt;
		// What is in it stays level, and climbs the side it is leaning on.
		this.brim.position.set(-0.12 * this.tilt, 0.62, 0);
		this.brim.rotation.z = -this.tilt * 0.62;

		const head = struck < 1 ? 1 : clamp((omen - (1 - POURS / 1.5)) / (POURS / 1.5));
		const tail = struck < 1 ? smooth(RUNS, RUNS + 0.32, struck) : 0;
		const runs = head > 0.01 && tail < 0.99;
		this.stream.visible = runs;
		this.heat.mesh.position.set(lip, y, mark.z - 1);
		this.heat.power.value = (0.25 + 0.5 * this.tilt) * down * dim;
		if (!runs) return;
		const from = y + r * 0.3;
		const long = Math.max(1, from - mark.y + p.foeSize * 0.1);
		this.shape.set(r * 0.2, long, head * 1.1, tail * 1.1 - 0.08);
		this.stream.position.set(lip + sway * 3, from, mark.z + p.foeSize * 0.16);
		this.stream.scale.set(this.shape.x, long, 1);
		if (struck > 1 || dt <= 0) return;
		// It hits, and goes everywhere but onto the board.
		for (let i = Math.ceil(dt * 150 * sparks.amount); i--; ) sparks.jetOut(lip + dice.jit(r * 0.3), mark.y + 0.2, mark.z + p.foeSize * 0.18, dice.jit(17), 11, 5, 1, 5, 1);
	}
}
