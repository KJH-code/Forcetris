import * as THREE from 'three';
import { iron } from './iron';
import { clamp, mix, smooth } from './math';
import { bar, weld } from './solid';

const LIFE = 0.85;

// The heavy hand: a smith's hammer that comes down on a foe once and is gone.
export class Maul {
	readonly group = new THREE.Group();
	private metal = iron({ kind: 'plain', rough: 0.42, metal: 0.7, grain: 0.09 });
	private body: THREE.Mesh;
	private left = 0;
	private lands = 0.34;
	private at = new THREE.Vector3();
	private size = 1;
	private side = 1;

	constructor() {
		// Held by the end of its haft, which is where it turns.
		this.body = new THREE.Mesh(weld([
			bar(0.9, 9, 0.9, 0.2, { color: '#6b5043', at: [0, 4.5, 0] }), bar(1.2, 1, 1.2, 0.2, { color: '#a2949a', at: [0, 0.4, 0] }),
			bar(6.4, 3.4, 3.4, 0.5, { color: '#8a7c80', at: [0, 9.8, 0] }), bar(1.1, 3.9, 3.9, 0.4, { color: '#a2949a', at: [-3.1, 9.8, 0] }), bar(1.1, 3.9, 3.9, 0.4, { color: '#a2949a', at: [3.1, 9.8, 0] }),
			bar(0.16, 2.6, 2.6, 0.05, { glow: 0.9, at: [-3.7, 9.8, 0] }), bar(0.16, 2.6, 2.6, 0.05, { glow: 0.9, at: [3.7, 9.8, 0] }), bar(3.4, 0.3, 0.14, 0.05, { glow: 0.62, at: [0, 9.8, 1.72] }),
		]), this.metal);
		this.body.castShadow = true;
		this.group.add(this.body);
		this.group.visible = false;
	}
	dispose(): void {
		this.body.geometry.dispose();
		this.metal.dispose();
	}
	clear(): void {
		this.left = 0;
		this.group.visible = false;
	}
	// Head on `at`, `lands` seconds from now, swung from the far side of the board.
	swing(at: THREE.Vector3, size: number, lands: number): void {
		this.at.copy(at);
		this.size = size / 11;
		this.lands = Math.max(0.12, lands);
		this.left = LIFE;
		this.group.visible = true;
		this.step(0);
	}
	step(wall: number): void {
		if (!this.group.visible) return;
		this.left -= wall;
		const t = LIFE - this.left;
		if (t >= LIFE) return this.clear();
		const down = clamp(t / this.lands);
		const after = Math.max(0, t - this.lands);
		// Up and back, then all at once; and a small hop off what it hit.
		const swing = mix(-0.5, 1.42, down ** 3.2) - Math.sin(clamp(after / 0.2) * Math.PI) * 0.2;
		const gone = smooth(0.26, 0.48, after);
		const s = this.size * mix(0.7, 1, smooth(0, 0.5, down)) * (1 - gone);
		this.group.scale.setScalar(Math.max(0.001, s));
		const reach = 9.8 * this.size;
		this.group.position.set(this.at.x + this.side * reach * 0.98, this.at.y + reach * 0.05 + gone * 3, this.at.z + 1.4);
		this.group.rotation.set(0, 0, this.side * swing);
	}
}
