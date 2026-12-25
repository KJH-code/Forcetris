import * as THREE from 'three';
import type { Place } from '../core/types';
import type { Sparks } from './fx';
import { shared } from './glsl';
import { iron } from './iron';
import { chase, Spring } from './math';
import { bar, weld } from './solid';

// How the page is cut up just now, in the room's own units.
export interface Plan {
	wide: boolean;
	ledge: boolean;
	foeX: number;
	foeY: number; // The middle of the foe, for what is lit up behind it.
	foeSize: number;
	foeFloor: number;
	camY: number;
	camD: number;
	halfW: number; // Half the view at z = 0.
	camX: number;
}

type Three = [number, number, number];
type Panel = [color: Three, w: number, h: number, at: Three];

// What there is to see by in a place. The board is lit by the same few lamps
// everywhere: they change their colour a little and their strength hardly at
// all, so a piece can be read as well in one place as in another.
interface Mood {
	key: string; // From in front and above.
	keyPower: number;
	rim: string; // From behind, along the edges of things.
	rimPower: number;
	rimFrom: Three;
	low: Three; // The air: near the floor, up high, round the foe.
	high: Three;
	foe: Three;
	air: Three; // How thick, how soon the low air ends, how much a blaze lights it.
	shade: Three; // Which way shadows lean.
	env: number;
	box: Three; // What metal reflects: the dark of it, and what shines in there.
	panels: Panel[];
}

const FORGE: Mood = {
	key: '#a8c6f0', keyPower: 3.9, rim: '#ffffff', rimPower: 0, rimFrom: [0, 1, -1],
	low: [0.105, 0.026, 0.008], high: [0.011, 0.017, 0.026], foe: [0.12, 0.028, 0.006], air: [0.024, 0.085, 1],
	shade: [0.93, 0.99, 1.1], env: 1,
	box: [0.02, 0.018, 0.02],
	panels: [
		[[0.55, 0.85, 1.25], 16, 5, [-9, 13.5, -4]], // Skylight.
		[[0.5, 0.75, 1.1], 7, 4, [14, 12, 6]],
		[[0.22, 0.3, 0.42], 5, 16, [-19, 4, 9]],
		[[4.2, 0.95, 0.12], 26, 3, [0, -13, 7]], // The river.
		[[5, 1.3, 0.2], 9, 7, [15, -4, -13]],
		[[3.4, 0.8, 0.1], 6, 5, [-17, -6, -6]],
		[[1.1, 0.3, 0.06], 30, 1.2, [0, -7, 19]],
		[[1.5, 1.38, 1.3], 15, 7, [-5, 8, 19]], // Just enough behind the camera for faces.
	],
};
export const MOODS: Record<Place, Mood> = {
	0: FORGE,
	1: {
		key: '#a9d3e6', keyPower: 3.5, rim: '#7fe6f2', rimPower: 4.2, rimFrom: [15, 22, -30],
		low: [0.05, 0.05, 0.048], high: [0.014, 0.04, 0.05], foe: [0.07, 0.03, 0.012], air: [0.017, 0.05, 1.3],
		shade: [0.88, 1.03, 1.09], env: 1.05,
		box: [0.012, 0.022, 0.028],
		panels: [
			[[0.42, 1.15, 1.35], 20, 6, [-6, 13.5, -5]],
			[[1.3, 3, 3.3], 6, 6, [13, 9, -15]], // The moon.
			[[0.2, 0.62, 0.72], 34, 9, [0, 3, -19]],
			[[0.2, 0.42, 0.5], 5, 16, [-19, 4, 9]],
			[[3.6, 0.85, 0.11], 18, 2.4, [0, -13, 7]],
			[[4.6, 1.15, 0.17], 7, 6, [-17, -5, -8]], // The furnace.
			[[0.8, 0.26, 0.07], 26, 1.2, [0, -7, 19]],
			[[1.42, 1.42, 1.42], 15, 7, [-5, 8, 19]],
		],
	},
	2: FORGE,
	3: {
		key: '#e3dfe6', keyPower: 3.7, rim: '#ffd9a0', rimPower: 3, rimFrom: [6, 30, -24],
		low: [0.3, 0.135, 0.042], high: [0.075, 0.03, 0.01], foe: [0.34, 0.2, 0.08], air: [0.0095, 0.04, 0.2],
		shade: [1.05, 0.98, 0.94], env: 1,
		box: [0.03, 0.018, 0.012],
		panels: [
			[[4.4, 3.1, 1.6], 26, 15, [5, 3, -19]], // The heart itself.
			[[0.75, 0.62, 0.5], 16, 5, [-9, 13.5, -4]],
			[[0.7, 0.4, 0.18], 5, 16, [-19, 2, 3]],
			[[0.7, 0.4, 0.18], 5, 16, [19, 2, 3]],
			[[3.6, 1.6, 0.4], 26, 3, [0, -13, 7]],
			[[1, 0.45, 0.14], 30, 1.2, [0, -7, 19]],
			[[1.5, 1.38, 1.3], 15, 7, [-5, 8, 19]],
		],
	},
};

// Bakes what the metal of a place reflects. Kept between places: its programs
// would otherwise be built again at every door.
export class Baker {
	private gen: THREE.PMREMGenerator;
	private room = new THREE.Scene();
	private box: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
	private panels: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
	private made: THREE.WebGLRenderTarget | null = null;

	constructor(renderer: THREE.WebGLRenderer) {
		this.gen = new THREE.PMREMGenerator(renderer);
		this.box = new THREE.Mesh(new THREE.BoxGeometry(40, 30, 40), new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
		this.room.add(this.box);
		const flat = new THREE.PlaneGeometry(1, 1);
		for (let i = 0; i < 8; i++) {
			const one = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
			this.panels.push(one);
			this.room.add(one);
		}
	}
	// The last one goes when the next is made.
	bake(place: Place): THREE.Texture {
		const { box, panels } = MOODS[place];
		this.box.material.color.setRGB(...box);
		this.panels.forEach((one, i) => {
			const panel = panels[i];
			one.visible = !!panel;
			if (!panel) return;
			const [color, w, h, at] = panel;
			one.material.color.setRGB(...color);
			one.scale.set(w, h, 1);
			one.position.set(...at);
			one.lookAt(0, 0, 0);
		});
		this.made?.dispose();
		this.made = this.gen.fromScene(this.room, 0.025, 0.1, 100);
		return this.made.texture;
	}
	dispose(): void {
		this.made?.dispose();
		this.gen.dispose();
		for (const one of [this.box, ...this.panels]) {
			one.geometry.dispose();
			one.material.dispose();
		}
	}
}

export function breathe(place: Place): void {
	const { low, high, foe, air } = MOODS[place];
	shared.uAirLow.value.set(...low);
	shared.uAirHigh.value.set(...high);
	shared.uAirFoe.value.set(...foe);
	shared.uAir.value.set(...air);
}

export interface FloorLook {
	color: string;
	wet: Three; // From where to where in the grain a puddle is, and how well it reflects.
	rain: number;
	pale: number;
}

// Whose walls these are. Everything a place has in common with the others is
// here: the floor, the gantry, the blurred iron at the lens, and the thing it
// does every so often.
export abstract class Walls {
	readonly group = new THREE.Group();
	readonly near = new THREE.Group(); // In front of the play, blurred.
	protected metal = iron({ kind: 'plain', rough: 0.62, metal: 0.55, grain: 0.05 });
	protected gust = new Spring(1.6, 0.12);
	protected p: Plan = { wide: true, ledge: false, foeX: 12, foeY: 4, foeSize: 11, foeFloor: -1.4, camY: 10, camD: 45, halfW: 20, camX: 8 };
	protected share = 1; // Of the rain and the ash, on a machine that is slow.
	// How near the place is to doing what it does, 0..1, and whom to.
	protected omen = 0;
	protected struck = 9; // Seconds since it last did.
	readonly mark = new THREE.Vector3();
	calm = false; // Whoever is looking asked for less of it.
	readonly floorUniforms: Record<string, { value: unknown }> & { uChannel: { value: THREE.Vector4 }; uMirror: { value: THREE.Texture | null }; uMirrorOn: { value: number }; uMirrorMat: { value: THREE.Matrix4 } };
	protected ledge: THREE.Mesh;

	constructor(readonly place: Place, look: FloorLook, protected readonly sparks: Sparks) {
		this.floorUniforms = {
			uChannel: { value: new THREE.Vector4(8, -8, 1, -10) },
			uMirror: { value: null },
			uMirrorOn: { value: 1 },
			uMirrorMat: { value: new THREE.Matrix4() },
			uWet: { value: new THREE.Vector3(...look.wet) }, uRain: { value: look.rain }, uPale: { value: look.pale },
		};
		const floor = new THREE.Mesh(new THREE.PlaneGeometry(170, 90).rotateX(-Math.PI / 2), iron({ kind: 'floor', color: look.color, rough: 0.55, metal: 0.55, grain: 0.055, uniforms: this.floorUniforms }));
		floor.position.set(0, shared.uFloor.value, -26);
		floor.receiveShadow = true;

		// The gantry a foe stands on when it is above the board. It is cut back
		// over the well: pieces are born in front of it, and have to be seen.
		const beam = [
			bar(60, 1.7, 4, 0.35, { color: '#4a4044', at: [0, -0.85, -0.85] }), bar(60, 0.5, 4.2, 0.14, { color: '#64585c', at: [0, -0.2, -0.82] }),
			bar(60, 0.14, 0.1, 0.03, { glow: 0.55, at: [0, -1.55, 1.2] }),
		];
		for (const s of [-1, 1]) {
			beam.push(bar(24, 0.8, 2, 0.25, { color: '#594d51', at: [s * 18, -0.44, 1.7] }), bar(24, 0.5, 2.2, 0.14, { color: '#7a6c70', at: [s * 18, -0.2, 1.72] }));
			beam.push(bar(24, 0.16, 0.12, 0.04, { glow: 0.6, at: [s * 18, -0.76, 2.72] }));
			for (let x = 7; x <= 29; x += 2.4) beam.push(bar(0.34, 0.34, 0.3, 0.1, { color: '#807276', at: [s * x, -0.52, 2.7] }));
		}
		this.ledge = new THREE.Mesh(weld(beam), this.metal);
		this.ledge.receiveShadow = this.ledge.castShadow = true;
		this.group.add(floor, this.ledge);
	}

	// Things far away are placed by where they should be seen: -1..1 across the
	// page and up it.
	protected seen(u: number, v: number, z: number): { x: number; y: number } {
		const { camX, camY, camD, halfW } = this.p;
		const k = (camD - z) / camD;
		return { x: camX + u * halfW * k, y: camY + v * camD * 0.268 * k };
	}

	plan(p: Plan): void {
		this.p = p;
		shared.uFoeX.value = p.foeX;
		this.ledge.visible = p.ledge;
		this.ledge.position.set(0, p.foeFloor, -2.6);
		this.floorUniforms.uChannel.value.set(p.wide ? 8.7 : 8.6, p.wide ? -11 : -8.4, p.wide ? 0.95 : 0.8, p.wide ? -13 : -8);
	}
	// A shove of air: whatever hangs hears it.
	blow(force: number): void {
		this.gust.v += force;
	}
	// `tier` as pace.ts counts them.
	thin(tier: number): void {
		this.share = [1, 0.7, 0.45, 0.22][tier]!;
	}
	// `left` in seconds until it strikes, or nothing coming.
	foretell(left: number | null, dt: number): void {
		const want = left === null || left > 1.5 ? 0 : 1 - left / 1.5;
		this.omen = want >= this.omen ? want : chase(this.omen, want, 6, dt);
	}
	// It does what it does, to whoever is at `mark`.
	strike(): void {
		this.struck = 0;
	}
	step(dt: number, _t: number): void {
		this.struck += dt;
		this.gust.step(dt);
	}

	dispose(): void {
		for (const root of [this.group, this.near]) {
			root.traverse((o) => {
				if (!(o instanceof THREE.Mesh)) return;
				o.geometry.dispose();
				if (o instanceof THREE.InstancedMesh) o.dispose();
				const mat = o.material as THREE.MeshBasicMaterial;
				mat.alphaMap?.dispose();
				mat.dispose();
			});
		}
		this.metal.dispose();
	}
}

// Out-of-focus iron right at the lens. Drawn once, already blurred.
export function lens(w: number, h: number, blur: number, paint: (g: CanvasRenderingContext2D) => void): THREE.MeshBasicMaterial {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	const g = c.getContext('2d')!;
	g.filter = `blur(${blur}px)`;
	g.fillStyle = g.strokeStyle = '#fff';
	paint(g);
	return new THREE.MeshBasicMaterial({ color: new THREE.Color(0.006, 0.004, 0.005), alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: 0.93, depthWrite: false });
}
