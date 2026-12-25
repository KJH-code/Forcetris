import * as THREE from 'three';
import type { EventVisit } from '../core/types';
import { rings } from '../foes/fracture';
import { iron } from './iron';
import { Dice } from './math';
import { bar, dress, rod, turned, weld } from './solid';

export type PropId = EventVisit['id'];

const DARK = '#3a3338';
const RUST = '#5a3a2c';
const PALE = '#7b6f70';

// Cut out of plate and laid flat to the eye, with a worn edge. The way a shape
// is written is a drawing's: y goes down.
function plate(d: string, deep: number, look: Parameters<typeof dress>[1] = {}): THREE.BufferGeometry {
	const [outer, ...holes] = rings(d).map((ring) => ring.map(([x, y]) => new THREE.Vector2(x, -y)));
	const shape = new THREE.Shape(outer);
	shape.holes.push(...holes.map((ring) => new THREE.Path(ring)));
	const edge = Math.min(0.16, deep * 0.3);
	const geo = new THREE.ExtrudeGeometry(shape, { depth: deep - edge * 2, bevelThickness: edge, bevelSize: edge, bevelOffset: -edge, bevelSegments: 1 }).translate(0, 0, edge - deep / 2).toNonIndexed();
	const { normal } = geo.attributes;
	const worn = Float32Array.from({ length: normal!.count }, (_, i) => (Math.abs(normal!.getZ(i)) > 0.1 && Math.abs(normal!.getZ(i)) < 0.95 ? 1 : 0));
	return dress(geo, look, (i) => worn[i]!);
}
// The end of a box that is wider at the top.
const leaning = (geo: THREE.BufferGeometry, by: number, x: number) => geo.rotateZ(by).translate(x, 0, 0);
const wheel = (x: number, z: number, glow: number): THREE.BufferGeometry[] => {
	const round = (r: number, wide: number, color: string, lit = 0) => turned([[0, -wide], [r - 0.14, -wide], [r, -wide + 0.14], [r, wide - 0.14], [r - 0.14, wide], [0, wide]], 9, { color, glow: lit, at: [x, 1.25, z], turn: [Math.PI / 2, 0, 0] });
	return [round(1.25, 0.32, DARK), round(0.72, 0.42, RUST), round(0.3, 0.52, PALE, glow)];
};

type Built = { solid: THREE.BufferGeometry[]; more?: THREE.Object3D[]; wide: number; heart: [number, number, number]; power: number; move?(time: number, group: THREE.Group): void };

const sets: Record<PropId, (lit: boolean) => Built> = {
	// Piled up to more than it can carry, and some of it only just out of a fire.
	scrap_dealer(lit) {
		const dice = new Dice(41);
		const solid = [
			plate('M-5 -4.9L5 -4.9L4.1 -1.7L-4.1 -1.7z', 0.4, { color: RUST, at: [0, 0, 2.3] }),
			plate('M-5 -4.9L5 -4.9L4.1 -1.7L-4.1 -1.7z', 0.4, { color: DARK, at: [0, 0, -2.3] }),
			leaning(plate('M-2.5 -4.9L2.5 -4.9L2.2 -1.7L-2.2 -1.7z', 0.4, { color: RUST, turn: [0, Math.PI / 2, 0] }), 0.27, -3.6),
			leaning(plate('M-2.5 -4.9L2.5 -4.9L2.2 -1.7L-2.2 -1.7z', 0.4, { color: RUST, turn: [0, Math.PI / 2, 0] }), -0.27, 3.6),
			bar(8.4, 0.5, 4.6, 0.1, { at: [0, 1.9, 0], color: DARK }),
			bar(10.8, 0.62, 0.62, 0.16, { at: [0, 5, 2.5], color: PALE }),
			bar(10.8, 0.62, 0.62, 0.16, { at: [0, 5, -2.5], color: DARK }),
			bar(0.62, 0.62, 5.2, 0.16, { at: [-5.1, 5, 0], color: PALE }),
			bar(0.62, 0.62, 5.2, 0.16, { at: [5.1, 5, 0], color: PALE }),
			...[-2.9, 0, 2.9].map((x) => bar(0.42, 2.9, 0.3, 0.1, { at: [x, 3.3, 2.58], color: DARK })),
			// Two slits, and the same fire behind both.
			...[-1.45, 1.45].map((x) => bar(2.1, 0.42, 0.2, 0.05, { at: [x, 3.95, 2.52], glow: lit ? 0.72 : 0, color: '#241a1a' })),
			rod([5, 4.4, 1.6], [7, 6.2, 1.6], 0.3, { color: DARK }),
			rod([5, 4.4, -1.6], [7, 6.2, -1.6], 0.3, { color: DARK }),
			rod([7, 6.2, -1.9], [7, 6.2, 1.9], 0.36, { color: PALE }),
			...wheel(-2.8, 2.7, lit ? 0.7 : 0), ...wheel(2.8, 2.7, lit ? 0.7 : 0), ...wheel(-2.8, -2.7, 0), ...wheel(2.8, -2.7, 0),
		];
		for (let i = 0; i < 46; i++) {
			const out = dice.next() ** 0.7;
			const round = dice.next() * Math.PI * 2;
			const [x, z] = [Math.cos(round) * out * 4.1, Math.sin(round) * out * 1.7];
			const y = 4.9 + (1 - out) * 2.9 + dice.next() * 0.5;
			const turn: [number, number, number] = [dice.next() * 3, dice.next() * 3, dice.next() * 3];
			const glow = lit && dice.next() < 0.3 ? 0.42 + dice.next() * 0.42 : 0;
			const color = [DARK, RUST, PALE][Math.floor(dice.next() * 3)]!;
			const look = { at: [x, y, z] as [number, number, number], turn, glow, color };
			const kind = dice.next();
			if (kind < 0.45) solid.push(bar(1 + dice.next() * 1.8, 0.5 + dice.next() * 0.4, 0.4 + dice.next() * 0.5, 0.12, look));
			else if (kind < 0.7) solid.push(turned([[0, -0.18], [0.95, -0.18], [0.95, 0.18], [0, 0.18]], 7, look));
			else solid.push(plate('M-1.1 0.7L-0.5 -0.9L1 -0.6L0.7 0.8z', 0.3, look));
		}
		return { solid, wide: 14, heart: [0, 7.6, 3], power: lit ? 16 : 0 };
	},
	// It wants a card, and will not say what for.
	tithe(lit) {
		const solid = [
			bar(9.4, 1.1, 4.8, 0.2, { at: [0, 0.55, 0], color: DARK }),
			plate('M-3.6 -9.4L3.6 -9.4L4.3 -8.4L4.3 -1.1L-4.3 -1.1L-4.3 -8.4z', 3.4, { color: RUST }),
			plate('M-3.3 -8.9L3.3 -8.9L3.75 -8.2L3.75 -1.5L-3.75 -1.5L-3.75 -8.2z', 0.5, { color: DARK, at: [0, 0, 1.75] }),
			bar(8.9, 0.6, 3.8, 0.16, { at: [0, 9.5, 0], color: DARK }),
			// The slot, in a frame of its own.
			bar(5.4, 0.5, 0.7, 0.14, { at: [0, 5.55, 2.2], color: PALE }),
			bar(5.4, 0.5, 0.9, 0.14, { at: [0, 4.15, 2.3], color: PALE }),
			bar(0.5, 1.9, 0.7, 0.14, { at: [-2.7, 4.85, 2.2], color: PALE }),
			bar(0.5, 1.9, 0.7, 0.14, { at: [2.7, 4.85, 2.2], color: PALE }),
			bar(5, 1, 0.1, 0.02, { at: [0, 4.85, 2.04], glow: lit ? 0.8 : 0, color: '#1c1212' }),
			// It has seen what you carry.
			bar(1.9, 0.55, 0.5, 0.14, { at: [-1.75, 7.35, 2.15], turn: [0, 0, -0.42], color: PALE }),
			bar(1.9, 0.55, 0.5, 0.14, { at: [1.75, 7.35, 2.15], turn: [0, 0, 0.42], color: PALE }),
			bar(1, 0.3, 0.1, 0.02, { at: [-1.55, 6.85, 2.05], glow: lit ? 0.96 : 0, color: '#1c1212' }),
			bar(1, 0.3, 0.1, 0.02, { at: [1.55, 6.85, 2.05], glow: lit ? 0.96 : 0, color: '#1c1212' }),
			...[-2.1, -0.7, 0.7, 2.1].map((x) => bar(0.9, 1.7, 0.4, 0.14, { at: [x, 2.65, 2.1], color: RUST })),
			...[-3.35, 3.35].flatMap((x) => [2, 4.1, 6.2, 8.2].map((y) => turned([[0, -0.1], [0.24, -0.1], [0.16, 0.14], [0, 0.14]], 6, { at: [x, y, 2.05], turn: [Math.PI / 2, 0, 0], color: PALE }))),
			...[-1, 1].flatMap((side) => [0, 1, 2, 3].map((i) => plate('M-0.5 0.7L-0.5 -0.7L0.5 -0.7L0.5 0.7zM-0.2 0.4L0.2 0.4L0.2 -0.4L-0.2 -0.4z', 0.24, { at: [side * 4.75, 7.4 - i * 1.15, 0], turn: [0, i % 2 ? Math.PI / 2 : 0.3, 0], color: PALE }))),
		];
		return { solid, wide: 10, heart: [0, 4.8, 3.6], power: lit ? 24 : 0 };
	},
	// Come loose from the forge, and nobody's yet.
	stray_spark(lit) {
		const solid: THREE.BufferGeometry[] = [];
		const spike = (long: number, wide: number, turn: [number, number, number], glow: number, at?: [number, number, number]) => {
			const geo = new THREE.OctahedronGeometry(1, 0).scale(wide, long, wide);
			solid.push(dress(geo.toNonIndexed(), { turn, glow, at, color: glow ? '#2c1206' : PALE }, () => 1));
		};
		spike(3.9, 0.92, [0, 0, 0], lit ? 0.62 : 0);
		spike(3.9, 0.92, [0, 0, Math.PI / 2], lit ? 0.62 : 0);
		spike(3.4, 0.92, [Math.PI / 2, 0, 0], lit ? 0.62 : 0);
		spike(2, 0.62, [0, 0, Math.PI / 4], lit ? 0.5 : 0);
		spike(2, 0.62, [0, 0, -Math.PI / 4], lit ? 0.5 : 0);
		spike(1.45, 1.45, [0.5, 0.4, 0], lit ? 1 : 0);
		const bits = new Dice(7);
		for (let i = 0; i < 7; i++) {
			const round = (i / 7) * Math.PI * 2 + bits.next() * 0.5;
			const far = 3.1 + bits.next() * 1.3;
			spike(0.5 + bits.next() * 0.4, 0.2, [0, 0, bits.next()], lit ? 0.5 + bits.next() * 0.2 : 0, [Math.cos(round) * far, Math.sin(round) * far, (bits.next() - 0.5) * 3]);
		}
		// White in the middle and going red out to the points.
		if (lit)
			for (const { attributes } of solid) {
				const { position, normal, aSurf } = attributes;
				for (let i = 0; i < position!.count; i++) {
					const far = Math.hypot(position!.getX(i), position!.getY(i), position!.getZ(i));
					aSurf!.setZ(i, Math.max(0.4, 0.94 - far * 0.11) + normal!.getY(i) * 0.05 + normal!.getX(i) * 0.05);
				}
			}
		return {
			solid, wide: 7, heart: [0, 5.2, 3], power: lit ? 60 : 0,
			move(time, group) {
				group.position.y = lit ? 5.2 + Math.sin(time * 1.7) * 0.3 : 3.6;
				group.rotation.set(lit ? Math.sin(time * 0.9) * 0.12 : 0.3, lit ? time * 0.55 : 0.5, lit ? Math.sin(time * 0.6) * 0.1 : 0.42);
				group.scale.setScalar(lit ? 1 + Math.sin(time * 9) * 0.012 + Math.sin(time * 3.1) * 0.02 : 0.9);
			},
		};
	},
	quench_trough(lit) {
		const solid = [
			plate('M-6 -4.3L6 -4.3L5 -1L-5 -1z', 0.5, { color: RUST, at: [0, 0, 2.1] }),
			plate('M-6 -4.3L6 -4.3L5 -1L-5 -1z', 0.5, { color: DARK, at: [0, 0, -2.1] }),
			leaning(plate('M-2.2 -4.3L2.2 -4.3L1.9 -1L-1.9 -1z', 0.5, { color: RUST, turn: [0, Math.PI / 2, 0] }), 0.29, -4.7),
			leaning(plate('M-2.2 -4.3L2.2 -4.3L1.9 -1L-1.9 -1z', 0.5, { color: RUST, turn: [0, Math.PI / 2, 0] }), -0.29, 4.7),
			bar(10.2, 0.4, 4.2, 0.1, { at: [0, 1.2, 0], color: DARK }),
			bar(12.8, 0.6, 0.7, 0.18, { at: [0, 4.4, 2.3], color: PALE }),
			bar(12.8, 0.6, 0.7, 0.18, { at: [0, 4.4, -2.3], color: DARK }),
			bar(0.7, 0.6, 5, 0.18, { at: [-6.2, 4.4, 0], color: PALE }),
			bar(0.7, 0.6, 5, 0.18, { at: [6.2, 4.4, 0], color: PALE }),
			bar(10.6, 0.42, 0.3, 0.1, { at: [0, 2.9, 2.42], color: DARK }),
			...[-3.9, 3.9].flatMap((x) => [bar(0.9, 1.5, 4.9, 0.16, { at: [x, 0.7, 0], color: DARK }), bar(0.5, 3.4, 0.3, 0.1, { at: [x, 2.8, 2.5], color: DARK })]),
			// A bar on its way in, still white where it has not been.
			bar(1.05, 7.4, 0.8, 0.2, { at: [1.6, 6.6, 0], turn: [0.06, 0.3, -0.16], glow: lit ? 0.68 : 0, color: PALE }),
			bar(1.5, 0.5, 1.2, 0.14, { at: [2.15, 10, 0.1], turn: [0.06, 0.3, -0.16], color: DARK }),
		];
		const water = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 4.2, 24, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: lit ? '#1f8a96' : '#1a2a30', roughness: 0.12, metalness: 0.2, emissive: lit ? '#0c7d88' : '#000000', emissiveIntensity: 0.9, flatShading: true }));
		water.position.y = 3.95;
		const puffs = Array.from({ length: lit ? 9 : 0 }, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud(), color: '#a9c4c8', transparent: true, depthWrite: false })));
		const still = Float32Array.from(water.geometry.attributes.position!.array);
		return {
			solid, more: [water, ...puffs], wide: 12.8, heart: [1.6, 5, 2.6], power: lit ? 20 : 0,
			move(time) {
				const at = water.geometry.attributes.position!;
				for (let i = 0; i < at.count; i++) {
					const [x, z] = [still[i * 3]!, still[i * 3 + 2]!];
					const off = Math.hypot(x - 1.4, z);
					at.setY(i, lit ? Math.sin(off * 2.6 - time * 6) * 0.13 * Math.exp(-off * 0.32) : 0);
				}
				at.needsUpdate = true;
				puffs.forEach((puff, i) => {
					const age = (time * 0.34 + i / puffs.length) % 1;
					const away = Math.sin(i * 4.1);
					puff.position.set(1.4 + away * (0.5 + age * 2.2), 4.4 + age * 5.4, 0.8 + Math.cos(i * 2.7) * 0.7);
					puff.scale.setScalar(1.4 + age * 3.6);
					(puff.material as THREE.SpriteMaterial).opacity = 0.34 * Math.min(1, age * 7) * (1 - age) ** 1.4;
					(puff.material as THREE.SpriteMaterial).rotation = i + age * away;
				});
			},
		};
	},
};

let puffed: THREE.CanvasTexture | null = null;
function cloud(): THREE.CanvasTexture {
	if (puffed) return puffed;
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 96;
	const pen = canvas.getContext('2d')!;
	const dice = new Dice(19);
	for (let i = 0; i < 22; i++) {
		const r = 10 + dice.next() * 18;
		const round = dice.next() * Math.PI * 2;
		const far = dice.next() * (44 - r);
		const [x, y] = [48 + Math.cos(round) * far, 48 + Math.sin(round) * far];
		const soft = pen.createRadialGradient(x, y, 0, x, y, r);
		soft.addColorStop(0, 'rgb(255 255 255 / 0.3)');
		soft.addColorStop(1, 'rgb(255 255 255 / 0)');
		pen.fillStyle = soft;
		pen.fillRect(0, 0, 96, 96);
	}
	return (puffed = new THREE.CanvasTexture(canvas));
}

// What stands in a room where there is nobody to fight.
export class Prop {
	readonly group = new THREE.Group();
	readonly wide: number;
	private built: Built;
	private time = 0;

	constructor(id: PropId, spent: boolean) {
		const built = (this.built = sets[id](!spent));
		this.wide = built.wide;
		this.group.add(new THREE.Mesh(weld(built.solid), iron({ kind: 'plain', rough: 0.44, metal: 0.62, grain: 0.12 })), ...(built.more ?? []));
		for (const part of built.solid) part.dispose();
		this.group.traverse((o) => {
			o.castShadow = o.receiveShadow = o instanceof THREE.Mesh;
		});
		this.step(0);
	}
	step(dt: number): void {
		this.time += dt;
		this.built.move?.(this.time, this.group);
	}
	// The fire that is in it: where, and how much of it there is.
	lamp(into: THREE.Vector3): number {
		into.fromArray(this.built.heart);
		return this.built.power * (0.92 + Math.sin(this.time * 7.3) * 0.05 + Math.sin(this.time * 17) * 0.03);
	}
	dispose(): void {
		this.group.traverse((o) => {
			if (o instanceof THREE.Mesh) o.geometry.dispose();
			if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) (o.material as THREE.Material).dispose();
		});
	}
}
