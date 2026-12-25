import * as THREE from 'three';
import type { Foe } from './foe';
import type { Sparks } from './fx';
import { iron } from './iron';
import { chase, clamp, mix, Spring } from './math';
import { glow } from './scenery';
import { bar, sweep, turned, weld } from './solid';

const RINGS = 40; // Of fuse.
const SIDES = 6;
const HOT = new THREE.Color(5.5, 0.5, 0.08);
const COLD = new THREE.Color(0.24, 0.02, 0.006);

const V = new THREE.Vector3();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const E = new THREE.Euler();

let kept: { body: THREE.BufferGeometry; lamp: THREE.BufferGeometry; cord: THREE.BufferGeometry; path: THREE.Vector3[] } | null = null;
// A ball of cast iron with a hoop round it, a unit across from the middle out.
function castBomb() {
	const ball = Array.from({ length: 11 }, (_, i) => {
		const a = (i / 10 - 0.5) * Math.PI;
		return [Math.max(0, Math.cos(a)), Math.sin(a)] as const;
	});
	const dark = { color: '#5a5157' };
	const pale = { color: '#93858a' };
	const parts = [
		turned(ball, 18, dark),
		// The neck the fuse goes in at.
		turned([[0.44, 0.86], [0.44, 1.14], [0.36, 1.2], [0.2, 1.2]], 10, pale), turned([[0.52, 0.84], [0.52, 0.98], [0.42, 0.98]], 10, dark),
		turned([[0.9, -0.42], [1.05, -0.38], [1.07, -0.24], [0.94, -0.2]], 18, pale),
	];
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2 + 0.2;
		parts.push(bar(0.13, 0.13, 0.1, 0.03, { ...pale, at: [Math.cos(a) * 1.06, -0.31, Math.sin(a) * 1.06], turn: [0, -a, 0] }));
	}
	// The window on its front: a cross nobody can take for anything else.
	const lamp = weld([bar(0.74, 0.2, 0.1, 0.03, { at: [0, 0.16, 0.99], turn: [0, 0, Math.PI / 4] }), bar(0.74, 0.2, 0.1, 0.03, { at: [0, 0.16, 0.99], turn: [0, 0, -Math.PI / 4] })]);
	const path = new THREE.CatmullRomCurve3([[0, 1.15, 0], [0.04, 1.5, 0.05], [0.4, 1.82, 0.16], [0.9, 1.72, 0.3], [1.06, 1.3, 0.42], [1.42, 1.06, 0.5], [1.84, 1.32, 0.46], [1.96, 1.8, 0.36]].map(([x, y, z]) => new THREE.Vector3(x, y, z))).getSpacedPoints(RINGS);
	const cord = sweep(path, SIDES, (k) => 0.085 + 0.012 * Math.sin(k * 190), () => 0.085, { color: '#c0a67e' });
	return { body: weld(parts), lamp, cord, path };
}

// What a foe has in its arms in a room with a bomb in it.
export class Bomb {
	readonly group = new THREE.Group();
	readonly at = new THREE.Vector3(); // The middle of it.
	private body: THREE.Mesh;
	private lamp: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
	private cord: THREE.Mesh;
	private flare = glow([1, 0.5, 0.14], 1, 1);
	private left = 1;
	private beat = 0;
	private grow = new Spring(13, 0.42, 1);
	private held = true;
	private lit = true;
	private v = new THREE.Vector3();
	private spin = 0;
	private size = 1;
	private owed = 0;

	constructor(private readonly sparks: Sparks) {
		const made = (kept ??= castBomb());
		this.body = new THREE.Mesh(made.body, iron({ kind: 'plain', rough: 0.36, metal: 0.62, grain: 0.3 }));
		this.lamp = new THREE.Mesh(made.lamp, new THREE.MeshBasicMaterial({ color: COLD.clone() }));
		this.cord = new THREE.Mesh(made.cord, this.body.material);
		this.body.castShadow = this.cord.castShadow = true;
		this.group.add(this.body, this.lamp, this.cord, this.flare.mesh);
		this.group.traverse((o) => o.layers.enable(1));
	}
	dispose(): void {
		for (const one of [this.body, this.lamp, this.cord, this.flare.mesh]) {
			one.geometry.dispose();
			(one.material as THREE.Material).dispose();
		}
	}
	// Gone, and there is another one already.
	burst(): void {
		this.grow.x = 0.02;
		this.grow.v = 0;
		this.left = 1;
	}
	snuff(): void {
		if (!this.lit) return;
		this.lit = false;
		this.end(V);
		this.sparks.steam(V.x, V.y, V.z, 0, 5, 16, 0.9);
	}
	private end(out: THREE.Vector3): THREE.Vector3 {
		return out.copy(kept!.path[Math.round(clamp(this.left) * RINGS)]!).applyMatrix4(this.group.matrixWorld);
	}

	// `left` is what there is of the fuse, 0..1, and `seconds` how long that is.
	step(dt: number, foe: Foe, left: number, seconds: number): void {
		const { group, sparks } = this;
		group.visible = foe.mesh.visible;
		if (this.lit) this.left = left > this.left ? chase(this.left, left, 9, dt) : left;
		// Slow while there is time. Never quicker than an eye can stand.
		const near = this.lit ? 1 - clamp(seconds / 10) : 0;
		this.beat += dt * mix(0.7, 2.9, near);
		const on = this.lit ? Math.exp(-(this.beat % 1) * mix(3.2, 2.2, near)) * mix(0.6, 1, near) : 0;
		this.lamp.material.color.lerpColors(COLD, HOT, on);
		this.grow.to = 1 + on * 0.1 * near;
		const g = Math.max(0.02, this.grow.step(dt));

		if (this.held && foe.state === 'dead') {
			this.held = false;
			this.v.set((Math.sign(foe.home.x) || 1) * 2, 9, 5);
			this.snuff();
		}
		if (this.held) {
			const { body } = foe;
			const r = clamp(Math.min(body.width, body.height) * 0.18, 1.9, 2.8);
			this.size = r * foe.scale;
			const m = foe.boneMatrix(body.core);
			m.decompose(V, Q, S);
			// Low in front of it, on the side of the board, so that its face is its own.
			const core = body.bones[body.core]!;
			group.position.set(core.centre.x - core.half.x * 0.62, 0, core.centre.z + core.half.z).applyMatrix4(m);
			group.position.y = Math.max(foe.home.y + this.size * 0.98, foe.home.y + (group.position.y - foe.home.y) * 0.5 + this.size * 1.02);
			group.position.z += this.size * 0.45;
			if (foe.wall) group.position.x = Math.max(group.position.x, foe.wall(group.position.z) + this.size * 1.1);
			group.quaternion.slerpQuaternions(Q, TIPPED, 0.5);
			this.spin = 0;
		} else {
			const floor = foe.home.y + this.size;
			this.v.y -= 62 * dt;
			group.position.addScaledVector(this.v, dt);
			if (group.position.y < floor) {
				group.position.y = floor;
				this.v.y = this.v.y < -5 ? this.v.y * -0.3 : 0;
				this.v.x *= Math.exp(-dt * 0.8);
				this.v.z *= Math.exp(-dt * 4);
			}
			this.spin = (this.v.x / this.size) * dt;
			group.quaternion.premultiply(Q.setFromAxisAngle(V.set(0, 0, 1), -this.spin));
		}
		const shake = near > 0.5 && this.lit ? Math.sin(this.beat * 60) * 0.05 * near : 0;
		group.position.x += shake;
		group.scale.setScalar(this.size * g);
		group.updateMatrixWorld(true);
		this.at.copy(group.position);

		this.cord.geometry.setDrawRange(0, Math.round(clamp(this.left) * RINGS) * SIDES * 6);
		this.flare.mesh.visible = this.lit;
		if (!this.lit) return;
		const tip = kept!.path[Math.round(clamp(this.left) * RINGS)]!;
		this.flare.mesh.position.copy(tip).setZ(tip.z + 0.2);
		this.flare.mesh.quaternion.copy(group.quaternion).invert();
		this.flare.mesh.scale.setScalar(mix(0.55, 0.9, near));
		this.flare.power.value = 1.7 + 0.5 * Math.sin(this.beat * 31) + near;
		this.end(V);
		sparks.ember(V.x, V.y, V.z + 0.2, mix(0.2, 0.32, near));
		this.owed += dt * mix(34, 95, near) * sparks.amount;
		for (; this.owed > 1; this.owed--) sparks.jetOut(V.x, V.y, V.z + 0.2, 0, 4, 2, 1, mix(4, 9, near), 1);
	}
}
const TIPPED = new THREE.Quaternion().setFromEuler(E.set(0.12, 0.25, 0.1));
