import * as THREE from 'three';
import { iron } from './iron';
import { chase, clamp } from './math';
import { bar, dress, weld } from './solid';

const TOP = 7.6; // How high the ram hangs over the bed.

// Who stands across from you when nobody does: the great press of the forge.
// Every row you clear is a blow of it.
export class Press {
	readonly group = new THREE.Group();
	readonly width = 12;
	readonly height = 13.5;
	private metal = iron({ kind: 'plain', rough: 0.52, metal: 0.6, grain: 0.07 });
	private ram: THREE.Mesh;
	private bloom: THREE.Mesh;
	private wheels: THREE.Mesh[] = [];
	private at = TOP;
	private v = 0;
	private blows = 0;
	private flat = 0;
	private spin = 0;
	heat = 0.4;
	onBlow: ((x: number, y: number, z: number, force: number) => void) | null = null;

	constructor() {
		const frame: THREE.BufferGeometry[] = [];
		for (const s of [-1, 1]) {
			frame.push(bar(1.7, 13, 2.6, 0.3, { color: '#6b5f63', at: [s * 4.6, 6.5, 0] }));
			frame.push(bar(0.5, 11.4, 0.5, 0.12, { color: '#9b8d91', at: [s * 3.35, 6.6, 0.8] }));
			for (const y of [1.2, 6, 10.8]) frame.push(bar(2.2, 1, 3, 0.18, { color: '#5a4f53', at: [s * 4.6, y, 0] }));
			frame.push(bar(3, 1.1, 4, 0.25, { color: '#5a4f53', at: [s * 4.6, 0.5, 0] }));
		}
		frame.push(bar(12, 2.2, 3.2, 0.4, { color: '#7a6c70', at: [0, 12.6, 0] }));
		frame.push(bar(5, 0.24, 0.2, 0.05, { glow: 0.62, at: [0, 12.6, 1.65] }));
		frame.push(bar(7.4, 2.4, 3.6, 0.4, { color: '#74676b', at: [0, 1.2, 0] }), bar(5.4, 0.7, 3, 0.18, { color: '#8a7c80', at: [0, 2.6, 0] }));
		const body = new THREE.Mesh(weld(frame), this.metal);
		this.ram = new THREE.Mesh(
			weld([
				bar(5.6, 2.5, 2.8, 0.42, { color: '#7a6c70', at: [0, 1.25, 0] }), bar(4.4, 0.6, 2.4, 0.12, { color: '#a2949a', at: [0, 0.1, 0] }),
				bar(1.5, 9, 1.5, 0.3, { color: '#8a7c80', at: [0, 7, 0] }), bar(6.9, 0.7, 1.5, 0.14, { color: '#5a4f53', at: [0, 2.1, 0.5] }),
				bar(2.6, 0.2, 0.16, 0.05, { glow: 0.55, at: [0, 1.3, 1.42] }),
			]),
			this.metal,
		);
		this.bloom = new THREE.Mesh(bar(3, 1.1, 1.9, 0.26, { color: '#40140a', glow: 0.92 }), this.metal);
		this.group.add(body, this.ram, this.bloom);
		const shape = new THREE.Shape();
		for (let i = 0; i < 44; i++) {
			const a = ((i + 0.5) / 44) * Math.PI * 2;
			const r = i % 4 < 2 ? 2.1 : 1.72;
			if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
			else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
		}
		for (let i = 0; i < 5; i++) {
			const a = (i / 5) * Math.PI * 2;
			shape.holes.push(new THREE.Path(Array.from({ length: 6 }, (_, k) => new THREE.Vector2(Math.cos(a) * 1.05 + Math.cos((k / 6) * 6.283) * 0.42, Math.sin(a) * 1.05 + Math.sin((k / 6) * 6.283) * 0.42))));
		}
		const wheel = dress(new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 1 }), { color: '#83757a' });
		for (const s of [-1, 1]) {
			const one = new THREE.Mesh(wheel, this.metal);
			one.position.set(s * 4.6, 10.4, 1.7);
			this.wheels.push(one);
			this.group.add(one);
		}
		this.group.traverse((o) => (o.castShadow = o.receiveShadow = true));
	}

	dispose(): void {
		for (const o of [this.ram, this.bloom, this.group.children[0] as THREE.Mesh, this.wheels[0]!]) o.geometry.dispose();
		this.metal.dispose();
	}
	reset(): void {
		this.at = TOP;
		this.v = this.blows = this.flat = 0;
		this.heat = 0.4;
	}

	// A row is a blow, a piece set down only shakes it.
	strike(blows: number): void {
		this.blows = Math.min(4, this.blows + blows);
		if (this.at > 1) this.v = Math.min(this.v, -34);
	}
	jolt(force: number): void {
		if (this.v >= 0) this.v += force * 7;
	}

	step(dt: number, over: number, hurry: number): void {
		if (this.blows > 0) {
			this.v -= 150 * dt;
			this.at += this.v * dt;
			if (this.at <= 0) {
				this.at = 0;
				this.blows--;
				this.flat = 1;
				this.heat = 1;
				const { x, y, z } = this.group.position;
				const s = this.group.scale.x;
				this.onBlow?.(x, y + 3.6 * s, z + 1.2 * s, clamp(-this.v / 40, 0.5, 1.4));
				this.v = this.blows > 0 ? 24 : 9;
				if (this.blows > 0) this.at = 0.5;
			} else if (this.v > 0 && this.at > 2.4) this.v = -30;
		} else {
			// Hauled back up on its screws, and hung there breathing.
			this.v = chase(this.v, (TOP - this.at) * 1.6, 7, dt);
			this.at = Math.min(TOP + 0.6, this.at + this.v * dt);
		}
		this.flat = chase(this.flat, 0, 1.3, dt);
		this.heat = chase(this.heat, 0.45 + over * 0.5, 0.9, dt);
		this.spin += dt * (0.5 + hurry * 1.6 + Math.abs(this.v) * 0.12);
		this.ram.position.y = 3.25 + this.at + Math.sin(this.spin * 2) * 0.05;
		this.bloom.position.y = 3.5 - this.flat * 0.2;
		this.bloom.scale.set(1 + this.flat * 0.4, 1 - this.flat * 0.45, 1 + this.flat * 0.15);
		this.wheels[0]!.rotation.z = this.spin;
		this.wheels[1]!.rotation.z = -this.spin;
	}
}
