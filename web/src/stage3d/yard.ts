import * as THREE from 'three';
import type { Sparks } from './fx';
import { shared } from './glsl';
import { clamp, Dice, mix, smooth } from './math';
import { lens, type Plan, Walls } from './place';
import { fire, glow, rain, sky, spark, torch } from './scenery';
import { bar, dress, rod, truss, turned, weld } from './solid';

const RUST = ['#4a3b37', '#5b463c', '#3b4246', '#4c5358', '#6a4a3a', '#33383c'];
const STEEL = '#3f484d';
const KNOTS = 26; // Bends in the longest arm of a bolt.
const ARMS = 7;

// One heap of everything that was ever thrown away here.
function heap(dice: Dice, wide: number, high: number, deep: number, count: number): THREE.BufferGeometry {
	const out: THREE.BufferGeometry[] = [];
	const top = (x: number) => high * Math.max(0.06, 1 - Math.abs(x) ** 1.5);
	for (const [x, k] of [[-0.5, 0.62], [0, 0.86], [0.5, 0.6]] as const) out.push(bar(wide * 0.55, high * k * 1.1, deep * 0.6, high * 0.3, { color: '#241f20', at: [x * wide * 0.62, high * k * 0.4, -deep * 0.2], turn: [0, 0, -x * 0.5] }));
	for (let i = 0; i < count; i++) {
		const u = dice.jit(1);
		const y = top(u) * dice.span(0.25, 1);
		const at: [number, number, number] = [u * wide * 0.62, y, dice.span(-0.25, 0.5) * deep * (1.2 - y / high)];
		const turn: [number, number, number] = [dice.jit(0.9), dice.jit(1.5), dice.jit(1.4)];
		const color = RUST[Math.floor(dice.next() * RUST.length)]!;
		const s = dice.span(0.7, 1.5) * high * 0.13;
		const kind = dice.next();
		if (kind < 0.3) out.push(bar(s * dice.span(2.5, 6), s * 0.5, s * 0.55, s * 0.1, { color, at, turn }));
		else if (kind < 0.52) out.push(bar(s * dice.span(1.6, 3), s * dice.span(1.2, 2.4), s * 0.14, s * 0.05, { color, at, turn }));
		else if (kind < 0.68) out.push(turned([[s * 0.4, -s * 0.25], [s, -s * 0.25], [s, s * 0.25], [s * 0.4, s * 0.25], [s * 0.4, -s * 0.25]], 11, { color: '#2a2a2d', turn: [turn[0] + 1.2, 0, turn[2]], at }));
		else if (kind < 0.86) {
			const long = s * dice.span(2.5, 5.5);
			out.push(turned([[s * 0.24, -long / 2], [s * 0.36, -long / 2], [s * 0.36, long / 2], [s * 0.24, long / 2]], 8, { color, at, turn }));
		} else {
			// A girder: two flanges and what is between them.
			const long = s * dice.span(4, 8);
			for (const [dy, w, h] of [[-0.45, 0.9, 0.16], [0.45, 0.9, 0.16], [0, 0.16, 0.8]] as const) out.push(dress(bar(long, h * s, w * s, 0.03, { color, at: [0, dy * s, 0] }), { color, at, turn }));
		}
	}
	return weld(out);
}

// Cast at the first visit and kept: letting go of a mesh takes it off the
// card, not out of memory, and the next time it only has to go back up.
let kept: ReturnType<typeof castYard> | null = null;
function castYard() {
	const dice = new Dice(8);

	// The rest of the works, a long way off.
	const far: THREE.BufferGeometry[] = [];
	for (let x = -92; x < 92; ) {
		const w = dice.span(7, 17);
		const h = dice.span(6, 15);
		far.push(bar(w, h, 6, 0.5, { color: '#20272a', at: [x + w / 2, h / 2, dice.jit(3)] }));
		if (dice.next() < 0.45) for (let k = 0; k < 3; k++) far.push(bar(w / 3.3, 3.4, 5, 0.2, { color: '#242b2e', at: [x + (k + 0.5) * (w / 3), h + 0.6, 0], turn: [0, 0, 0.42] }));
		else {
			const tall = dice.span(9, 25);
			far.push(turned([[1.5, 0], [1.05, tall], [1.4, tall], [1.4, tall + 1.2], [0.8, tall + 1.2]], 8, { color: '#272f33', at: [x + w * dice.span(0.25, 0.7), h, 0] }));
			if (dice.next() < 0.6) far.push(bar(0.8, 0.5, 0.5, 0.1, { glow: 0.62, at: [x + w * 0.5, h + tall * 0.5, 3.4] }));
		}
		for (let k = 0; k < 5; k++) if (dice.next() < 0.5) far.push(bar(dice.span(0.7, 1.5), 0.55, 0.3, 0.1, { glow: dice.span(0.42, 0.6), at: [x + dice.span(0.12, 0.88) * w, dice.span(2, h - 1.5), 6] }));
		x += w + dice.span(-1.5, 2.5);
	}
	const city = weld(far);

	// A pylon, and the wires off both sides of it.
	const steel = { color: STEEL };
	const pylon = truss(44, 9.5, 2, 8, 0.36, steel);
	for (const [y, reach] of [[27, 9], [34, 11.5], [41, 8]] as const) {
		for (const s of [-1, 1]) {
			pylon.push(rod([0, y + 1.6, 0], [s * reach, y, 0], 0.4, steel), rod([0, y - 0.4, 0], [s * reach, y, 0], 0.4, steel));
			for (let k = 1; k < 4; k++) pylon.push(rod([(s * reach * k) / 4, y + 1.6 * (1 - k / 4), 0], [(s * reach * (k + 0.5)) / 4, y - 0.3, 0], 0.22, steel));
			pylon.push(turned([[0.12, 0], [0.5, 0.2], [0.2, 0.5], [0.5, 0.8], [0.2, 1.1], [0.5, 1.4], [0.1, 1.7]], 6, { color: '#59666b', at: [s * reach, y - 1.9, 0] }));
			let was: [number, number, number] = [s * reach, y - 1.9, 0];
			for (let k = 1; k <= 14; k++) {
				const q = k / 14;
				const next: [number, number, number] = [s * (reach + q * 74), y - 1.9 - Math.sin(q * Math.PI) * 8 + q * 5, q * 13];
				pylon.push(rod(was, next, 0.13, { color: '#1c2224' }));
				was = next;
			}
		}
	}

	// The crane: everything on it hangs from the head of the mast.
	const mast = truss(44, 3.4, 3.4, 11, 0.42, steel);
	mast.push(bar(6, 1.4, 6, 0.4, { color: '#4d585d', at: [0, 0.7, 0] }));
	const jib = truss(66, 2.6, 1.5, 17, 0.32, steel).map((one) => one.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
	const back = truss(17, 2.6, 2, 5, 0.32, steel).map((one) => one.applyMatrix4(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)));
	jib.push(
		...back, ...truss(10, 2.8, 0.6, 3, 0.36, steel),
		rod([0, 10, 0], [-34, 1.3, 0], 0.26, steel), rod([0, 10, 0], [-58, 1.1, 0], 0.22, steel), rod([0, 10, 0], [16, 1.2, 0], 0.26, steel),
		bar(4.4, 4.6, 3, 0.5, { color: '#4f4a48', at: [14, -2.2, 0] }), bar(3.4, 3.2, 3, 0.5, { color: '#59605f', at: [-3.6, -2.6, 1.6] }),
		bar(2.5, 1.2, 0.2, 0.1, { glow: 0.58, at: [-3.8, -2.3, 3.2] }), bar(0.6, 0.6, 0.6, 0.15, { glow: 0.72, at: [0, 10.4, 0] }), bar(0.5, 0.5, 0.5, 0.15, { glow: 0.72, at: [-66, 0.8, 0] }),
	);

	// What it was in the middle of lifting when everybody ran inside.
	const load = [
		rod([-0.8, 0, 0], [-0.8, -30, 0], 0.15, { color: '#2a3134' }), rod([0.8, 0, 0], [0.8, -30, 0], 0.15, { color: '#2a3134' }),
		bar(3.2, 1.6, 1.8, 0.4, { color: '#6a5a3a', at: [0, -30.4, 0] }),
		...[[-2.6, 0], [2.6, 0], [0, -2], [0, 2]].map(([x, z]) => rod([0, -31, 0], [x!, -33.6, z!], 0.2, steel)),
		turned([[0, -36], [3.6, -36], [3.9, -35.4], [3.9, -34.2], [3.2, -33.6], [0, -33.6]], 12, { color: '#525c60' }),
	];
	for (let i = 0; i < 15; i++) load.push(bar(dice.span(1.4, 4.4), dice.span(0.4, 1.3), dice.span(0.4, 1.6), 0.15, { color: RUST[i % 6]!, at: [dice.jit(2.4), -36.8 - dice.span(0, 1) ** 1.6 * 3.4, dice.jit(1.4)], turn: [dice.jit(0.7), dice.jit(1), dice.jit(1.5)] }));

	const heaps = ([[26, 13, 12, 85], [30, 16, 12, 90], [17, 6.5, 8, 50]] as const).map(([w, h, d, n]) => heap(dice, w, h, d, n));

	// The back door of the forge. Its light is most of what is warm here.
	const brick = { color: '#4b3f3f' };
	const door = [
		bar(3, 12.4, 4.4, 0.5, { ...brick, at: [-5.4, 6.2, 0] }), bar(3, 12.4, 4.4, 0.5, { ...brick, at: [5.4, 6.2, 0] }), bar(15, 3, 5, 0.6, { color: '#5f5254', at: [0, 13, 0] }),
		bar(14.6, 1.4, 6.4, 0.4, { color: '#5f5254', at: [0, 0.7, 0.6] }), bar(17, 1, 7, 0.3, { color: '#39434a', at: [0, 15.4, 0.8], turn: [0.16, 0, 0] }), bar(13, 9, 5, 0.6, { color: '#352e30', at: [0, 19, -1.6] }),
		turned([[1.5, 0], [1.3, 15], [1.7, 15], [1.7, 16.4], [1, 16.4]], 9, { color: '#40494d', at: [3.8, 21, -1.4] }),
	];
	for (const x of [-2.8, -0.95, 0.95, 2.8]) door.push(bar(0.42, 8.6, 0.42, 0.1, { color: '#2c2526', at: [x, 5.8, 0.9] }));
	for (const y of [3.6, 7.4]) door.push(bar(8.6, 0.42, 0.42, 0.1, { color: '#2c2526', at: [0, y, 1.1] }));
	// Two drums somebody was keeping warm at.
	const drum = weld([
		turned([[0, 0], [1.25, 0], [1.25, 1.1], [1.36, 1.2], [1.25, 1.3], [1.25, 2.3], [1.36, 2.4], [1.25, 2.5], [1.25, 3.5], [1.1, 3.5], [1.1, 2.9]], 12, { color: '#5a4038' }),
		...[-0.7, 0, 0.7].map((x) => bar(0.3, 0.62, 0.1, 0.05, { glow: 0.74, at: [x, 0.75, 1.22 - Math.abs(x) * 0.25] })),
	]);
	return { city, pylon: weld(pylon), mast: weld(mast), jib: weld(jib), load: weld(load), heaps, door: weld(door), drum };
}

// The yard outside: rain, a crane against the moon, and heaps of what the
// forge has not eaten yet.
export class Yard extends Walls {
	private open = { value: 0.6 };
	private moon = new THREE.Vector3(0, 0, 9);
	private storm = new THREE.Vector3();
	private box = new THREE.Vector4(0, 40, 50, 45);
	private sky: THREE.Mesh;
	private city: THREE.Mesh;
	private pylon: THREE.Mesh;
	private crane = new THREE.Group();
	private jib: THREE.Mesh;
	private mast: THREE.Mesh;
	private hook = new THREE.Group();
	private heaps: THREE.Mesh[];
	private furnace = new THREE.Group();
	private drums: { group: THREE.Group; heat: { value: number } }[] = [];
	private glows: ReturnType<typeof glow>[] = [];
	private wet: ReturnType<typeof rain>;
	private bolt: THREE.Mesh;
	private power = { value: 0 };
	private tip = new THREE.Vector3(); // The top of the crane, which is what it goes for.
	private foot = new THREE.Vector3();
	private cuts = 0; // How often this bolt has been drawn again.
	private told = 0;
	private dice = new Dice(19);

	constructor(sparks: Sparks) {
		super(1, { color: '#3d4448', wet: [0.3, 0.52, 0.85], rain: 1, pale: 0 }, sparks);
		const { metal } = this;
		const made = (kept ??= castYard());
		this.sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sky(this.moon, this.storm));
		this.sky.layers.enable(1);
		this.city = new THREE.Mesh(made.city, metal);
		this.pylon = new THREE.Mesh(made.pylon, metal);
		this.mast = new THREE.Mesh(made.mast, metal);
		this.jib = new THREE.Mesh(made.jib, metal);
		this.crane.add(this.mast, this.jib);
		this.hook.add(new THREE.Mesh(made.load, metal));
		this.heaps = made.heaps.map((one) => new THREE.Mesh(one, metal));

		const inside = new THREE.Mesh(new THREE.PlaneGeometry(9, 11), fire(this.open, 6.4));
		inside.position.set(0, 6.4, -0.4);
		this.furnace.add(new THREE.Mesh(made.door, metal), inside);
		this.furnace.traverse((o) => o.layers.enable(1));

		for (let i = 0; i < 2; i++) {
			const group = new THREE.Group();
			const heat = { value: 1 };
			const flame = torch(1.7, 3.1, heat);
			flame.position.set(0, 5.6, 0.1);
			group.add(new THREE.Mesh(made.drum, metal), flame);
			group.traverse((o) => o.layers.enable(1));
			this.drums.push({ group, heat });
		}

		// Fire on the wet air by the door and the drums; and the moon's own.
		for (const [tone, x, y, shaft] of [[[1, 0.3, 0.06], 17, 14, false], [[1, 0.32, 0.07], 7, 6, false], [[1, 0.32, 0.07], 7, 6, false], [[0.16, 0.42, 0.48], 12, 34, true], [[0.1, 0.24, 0.27], 70, 9, false]] as const) {
			const one = glow(tone, x, y, shaft);
			this.glows.push(one);
			this.group.add(one.mesh);
		}

		this.wet = rain(this.box);
		// A bolt is drawn anew each time it strikes, in the same few triangles.
		const geo = new THREE.BufferGeometry();
		const n = KNOTS * ARMS * 2;
		geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
		geo.setAttribute('aSide', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 4 === 0 ? -1 : i % 4 === 2 ? 1 : 0)), 2));
		const index: number[] = [];
		for (let arm = 0; arm < ARMS; arm++) {
			for (let i = 0; i < KNOTS - 1; i++) {
				const a = (arm * KNOTS + i) * 2;
				index.push(a, a + 1, a + 3, a, a + 3, a + 2);
			}
		}
		geo.setIndex(index);
		this.bolt = new THREE.Mesh(geo, spark(this.power));
		this.bolt.frustumCulled = false;
		this.bolt.renderOrder = 5;
		this.bolt.layers.enable(1);
		this.bolt.visible = false;
		this.group.add(this.sky, this.city, this.pylon, this.crane, this.hook, ...this.heaps, this.furnace, ...this.drums.map(({ group }) => group), this.wet.mesh, this.bolt);

		// At the lens: a cable with its block, and a torn length of fence.
		const block = lens(128, 512, 3.4, (g) => {
			g.lineWidth = 7;
			for (const x of [46, 82]) {
				g.beginPath();
				g.moveTo(x, -10);
				g.lineTo(x + (64 - x) * 0.2, 330);
				g.stroke();
			}
			g.beginPath();
			g.arc(64, 356, 34, 0, 7);
			g.fill();
			g.fillRect(52, 380, 24, 40);
			g.lineWidth = 17;
			g.beginPath();
			g.arc(54, 446, 26, -0.9, 3.3);
			g.stroke();
		});
		const one = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 17.6).translate(0, -8.8, 0), block);
		this.near.add(one, new THREE.Mesh(one.geometry, block));
	}

	override plan(p: Plan): void {
		super.plan(p);
		const F = shared.uFloor.value;
		const { wide } = p;
		const put = (o: THREE.Object3D, u: number, z: number, scale = 1) => {
			o.position.set(this.seen(u, 0, z).x, F, z);
			o.scale.setScalar(scale);
		};
		const sky = this.seen(0, 0, -100);
		const k = (p.camD + 100) / p.camD;
		this.sky.position.set(sky.x, sky.y, -100);
		this.sky.scale.set(p.halfW * k * 1.25, p.camD * 0.268 * k * 1.25, 1);
		const moon = this.seen(wide ? 0.83 : 0.02, wide ? 0.36 : 0.82, -100);
		this.moon.set(moon.x, moon.y, wide ? 8.6 : 7.4);
		put(this.city, 0, -72);
		put(this.pylon, wide ? 0.235 : -0.2, -48, wide ? 0.92 : 1.06);
		const head = this.seen(wide ? 0.93 : 0.94, wide ? 0.79 : 0.79, -32);
		this.crane.position.set(head.x, F, -32);
		const tall = head.y - F;
		this.mast.scale.set(1, tall / 44, 1);
		this.jib.position.y = tall;
		this.jib.rotation.set(0, wide ? 0.1 : 0.34, 0);
		this.tip.set(head.x, head.y + 10.6, -32);
		this.foot.set(head.x, F + tall * 0.3, -30);
		const load = this.seen(wide ? -0.8 : 0.42, wide ? 0.1 : 0.9, wide ? -27 : -30);
		this.hook.position.set(load.x, load.y + 36, wide ? -27 : -30);
		put(this.heaps[0]!, wide ? -0.74 : -1.05, -34, 1.1);
		put(this.heaps[1]!, wide ? 0.5 : 1.1, -27, wide ? 0.78 : 0.7);
		put(this.heaps[2]!, wide ? 0.13 : 0.3, -17, 1);
		put(this.furnace, wide ? -0.79 : -1.25, wide ? -23 : -21, wide ? 0.8 : 1);
		put(this.drums[0]!.group, wide ? 0.2 : 0.78, wide ? -10 : -7);
		put(this.drums[1]!.group, wide ? 0.97 : 0.97, wide ? -13 : -19);
		const at = (i: number, x: number, y: number, z: number) => this.glows[i]!.mesh.position.set(x, y, z);
		at(0, this.furnace.position.x, F + 7, this.furnace.position.z + 2);
		this.drums.forEach(({ group: { position } }, i) => at(1 + i, position.x, F + 4, position.z + 0.6));
		const beam = this.seen(wide ? 0.62 : 0.1, wide ? 0.1 : 0.6, -22);
		at(3, beam.x, beam.y, -22);
		this.glows[3]!.mesh.rotation.z = 0.42;
		at(4, p.camX, F + 5, -40);
		this.box.set(p.camX, p.halfW * 1.08, p.camY + p.camD * 0.268 * 1.9 - F, p.camD);
		const [one, two] = this.near.children as [THREE.Mesh, THREE.Mesh];
		const nz = p.camD * 0.36;
		const q = (p.camD - nz) / p.camD;
		one.position.set(p.camX - p.halfW * q * 0.97, p.camY + p.camD * 0.268 * q + (wide ? 3.5 : 5), nz);
		two.position.set(p.camX + p.halfW * q * 0.97, p.camY + p.camD * 0.268 * q + (wide ? 6 : 4.5), nz - 1);
		one.scale.setScalar(wide ? 0.4 : 0.28);
		two.scale.setScalar(wide ? 0.5 : 0.34);
	}

	override thin(tier: number): void {
		super.thin(tier);
		this.wet.share(this.share * (this.calm ? 0.5 : 1));
	}

	override strike(): void {
		super.strike();
		this.cuts = 0;
		this.draw();
		this.bolt.visible = true;
		const { x, y, z } = this.tip;
		this.sparks.burst(x, y, z + 1, 50, 26, 0.2, -1, 0.16);
		this.blow(2.4);
	}

	// From the cloud to the crane, down it, and across to whoever it is meant for.
	private draw(): void {
		const { tip, mark, dice } = this;
		const pos = this.bolt.geometry.attributes.position as THREE.BufferAttribute;
		const path: THREE.Vector3[] = [];
		const lay = (arm: number, from: THREE.Vector3, to: THREE.Vector3, rough: number, wide: number) => {
			const points = [from.clone(), to.clone()];
			// Halved, and pushed off the line, again and again.
			for (let push = from.distanceTo(to) * rough; points.length < KNOTS; push *= 0.55) {
				for (let i = points.length - 1; i > 0 && points.length < KNOTS; i--) {
					const mid = points[i]!.clone().lerp(points[i - 1]!, dice.span(0.35, 0.65));
					points.splice(i, 0, mid.add(new THREE.Vector3(dice.jit(push), dice.jit(push), dice.jit(push * 0.4))));
				}
			}
			points.forEach((p, i) => {
				const a = points[Math.max(0, i - 1)]!;
				const b = points[Math.min(KNOTS - 1, i + 1)]!;
				const [dx, dy] = [b.x - a.x, b.y - a.y];
				// As wide on the page at the back of the yard as in front.
				const w = ((wide * (this.p.camD - p.z)) / this.p.camD / Math.max(0.01, Math.hypot(dx, dy))) * (arm > 2 ? 1 - i / KNOTS : 1);
				pos.setXYZ((arm * KNOTS + i) * 2, p.x - dy * w, p.y + dx * w, p.z);
				pos.setXYZ((arm * KNOTS + i) * 2 + 1, p.x + dy * w, p.y - dx * w, p.z);
			});
			if (arm < 2) path.push(...points);
		};
		const cloud = this.seen(this.p.wide ? 0.7 : 0.55, 1.5, -40);
		lay(0, new THREE.Vector3(cloud.x, cloud.y, -40), tip, 0.13, 0.62);
		lay(1, tip, mark, 0.14, 0.72);
		lay(2, tip, this.foot, 0.05, 0.3);
		for (let arm = 3; arm < ARMS; arm++) {
			const from = path[Math.floor(dice.span(0.2, 0.9) * path.length)]!;
			const way = dice.next() < 0.5 ? -1 : 1;
			lay(arm, from, from.clone().add(new THREE.Vector3(way * dice.span(3, 9), dice.span(-11, -2), dice.jit(3))), 0.16, 0.26);
		}
		pos.needsUpdate = true;
	}

	override step(dt: number, t: number): void {
		super.step(dt, t);
		const over = shared.uOver.value;
		const flood = shared.uFlood.value;
		const wind = this.gust.x;
		const { omen, struck, calm, dice } = this;
		this.open.value = clamp(0.62 + 0.06 * Math.sin(t * 5.1) * Math.sin(t * 2.3) + over * 0.4 + flood * 0.3);
		this.hook.rotation.z = Math.sin(t * 0.62) * 0.035 + wind * 0.045;
		this.hook.rotation.x = Math.sin(t * 0.47 + 1) * 0.02;
		this.drums.forEach(({ heat }, i) => (heat.value = 1 + 0.12 * Math.sin(t * 6.3 + i * 2) + over * 0.7 + flood * 0.5));
		this.near.children.forEach((c, i) => (c.rotation.z = Math.sin(t * 0.6 + i * 2) * 0.03 + wind * 0.03));
		const flick = 0.9 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
		const dim = shared.uDim.value;
		this.glows.forEach(({ power }, i) => (power.value = i < 3 ? [0.3, 0.42, 0.42][i]! * flick * (1 + over * 1.6 + flood * 2) * mix(0.5, 1, dim) : [0.34, 0.5][i - 3]! * mix(0.6, 1, dim)));

		// Three times it shows inside the cloud, each nearer than the last.
		let brew = 0;
		for (const [from, much] of [[0.12, 0.45], [0.44, 0.75], [0.74, 1.15]] as const) if (omen > from) brew = Math.max(brew, much * Math.exp(-(omen - from) * 11) * smooth(from, from + 0.03, omen));
		const above = this.seen(this.p.wide ? 0.72 : 0.5, this.p.wide ? 0.95 : 0.92, -100);
		this.storm.set(above.x + Math.sin(Math.floor(omen * 3.4) * 5.7) * 16, above.y + 4, (brew + omen * 0.12) * (calm ? 0.4 : 1));
		this.told -= dt;
		if (omen > 0.35 && this.told <= 0) {
			// It has found the crane.
			this.told = mix(0.12, 0.035, omen);
			this.sparks.burst(this.tip.x + dice.jit(0.6), this.tip.y - dice.span(0, 9) * omen, this.tip.z + 1, 3, 9, 0.5, -1, 0.13);
		}
		if (!this.bolt.visible) return;
		if (struck > (this.cuts + 1) * 0.07 && this.cuts < 3) {
			this.cuts++;
			this.draw();
		}
		this.power.value = (struck < 0.06 ? 1 : 0.75 * Math.exp(-(struck - 0.06) * 6.5)) * (calm ? 0.6 : 1);
		if (struck > 0.75) this.bolt.visible = false;
	}
}
