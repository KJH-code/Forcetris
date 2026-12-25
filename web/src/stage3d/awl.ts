import * as THREE from 'three';
import type { Sparks } from './fx';
import { clamp, mix, smooth } from './math';
import { dress } from './solid';
import { Cast, type Flight, Weapon } from './weapon';

const RINGS = 34;
const SIDES = 9; // Three lobes of three.
const HELD = 0.17; // Seconds it stays in, both ends of it showing.

const V = new THREE.Vector3();
const N = new THREE.Vector3();
const B = new THREE.Vector3();
const M = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);
const Q = new THREE.Quaternion();
const R = new THREE.Quaternion();
const S = new THREE.Vector3();

// Tip at the origin, a unit long back from there, a unit thick: three lobes
// wound round each other, drawn out to a point.
function needle(): THREE.BufferGeometry {
	const point = (i: number, n: number): [number, number, number] => {
		const k = (i / RINGS) ** 1.25;
		const a = (n / SIDES) * Math.PI * 2;
		const thick = mix(0.03, 1, smooth(0, 0.34, k) ** 0.8) * mix(1, 0.62, smooth(0.45, 0.9, k)) * mix(1, 0.1, smooth(0.97, 1, k));
		const lobe = mix(1, n % 3 === 0 ? 1 : 0.8, smooth(0.02, 0.12, k));
		const turn = a + k * 9;
		return [-k, Math.cos(turn) * thick * lobe, Math.sin(turn) * thick * lobe];
	};
	const pos: number[] = [];
	const wear: number[] = [];
	for (let i = 0; i < RINGS; i++) {
		for (let n = 0; n < SIDES; n++) {
			for (const [r, s] of [[i, n], [i, n + 1], [i + 1, n + 1], [i, n], [i + 1, n + 1], [i + 1, n]] as const) {
				pos.push(...point(r, s));
				wear.push(s % 3 === 0 ? 1 : 0);
			}
		}
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	geo.computeVertexNormals();
	const out = dress(geo, { color: '#a89aa0' }, (i) => wear[i]!);
	const surf = out.attributes.aSurf!;
	// White at the point, and black iron where it was held.
	for (let i = 0; i < surf.count; i++) surf.setZ(i, mix(1, 0.36, smooth(0.04, 0.6, -out.attributes.position!.getX(i))));
	return out;
}

interface Thrust extends Flight {
	long: number;
	thick: number;
	out: number; // How far past the middle of it its far side is.
	turn: number;
	heat: number;
	at: number; // Where the tip is, from `from` on.
}

// The awl: one long needle, drawn out of the row and put through whoever is
// there. With a spin behind it, thick and turning.
export class Awl extends Weapon<Thrust> {
	protected readonly most = 4;
	protected override readonly straight = true;
	private cast = new Cast(needle(), 4, 0.1);

	constructor(sparks: Sparks) {
		super(sparks);
		this.group.add(this.cast.mesh);
	}
	dispose(): void {
		this.cast.dispose();
	}

	protected fit(flight: Flight): Thrust {
		const { size, spin, tier, foe, from, gate, to } = flight;
		// It does not bend. With no straight way there it starts over the well.
		if (gate && Math.abs(to.x - from.x) > 1.6) from.copy(gate);
		const s = size / 11;
		const out = foe.scale * mix(foe.body.height, foe.body.width, Math.abs(flight.way.x)) * 0.42;
		return {
			...flight, out, long: out * 2 + s * 6.4 + 1, thick: s * (spin ? 0.72 + spin * 0.12 : 0.34 + tier * 0.05), turn: 0, heat: 1.1, at: 0,
		};
	}
	protected override struck(one: Thrust): void {
		const { foe, to, way, thick, spin, blocked } = one;
		const { sparks } = this;
		if (blocked) return;
		foe.brand(to, way, thick * (spin ? 2.6 : 3.2), 1.02, 1.5);
		// In on this side, back the way it came.
		V.copy(to).addScaledVector(way, -one.out);
		sparks.jetOut(V.x, V.y, V.z + 1, -way.x * 16, -way.y * 16 + 5, 8, 16 + spin * 10, 7);
	}

	protected move(one: Thrust, dt: number): boolean {
		const { sparks } = this;
		const { from, to, way, eta, spin } = one;
		const far = V.copy(to).sub(from).length();
		const t = one.age / eta;
		const b = one.age - eta;
		if (!one.landed) {
			// It shows its point, and then there is no stopping it.
			one.at = far * (0.36 * smooth(0, 0.42, t) + 0.64 * clamp((t - 0.36) / 0.64) ** 2);
			this.point(one, V);
			sparks.jetOut(V.x, V.y, V.z, -way.x * 14, -way.y * 14, 0, this.some(50 + spin * 60, dt), 3 + spin * 3, 0.9);
			this.shine(one, V, 2.5, 150 + 190 * t);
		} else if (one.blocked) {
			// It rings off: back a little, down, and cold.
			one.at = far - one.out * 0.7 - b * 24;
			one.heat = 1 - b * 3.2;
			return b < 0.3;
		} else {
			one.at = far + (one.out + one.size * 0.2) * (1 - Math.exp(-b * 26)) + 150 * Math.max(0, b - HELD) ** 1.9;
			one.heat = mix(1.1, 0.8, smooth(0, 0.4, b));
			// Filings off its far side, for as long as there is a hole there.
			V.copy(to).addScaledVector(way, one.out);
			if (b > 0.02 && b < 0.12 + spin * 0.13) {
				sparks.jetOut(V.x, V.y, V.z + 0.6, way.x * 26, way.y * 26 + (spin ? 4 : 1), 4, this.some(spin ? 620 : 180, dt), spin ? 9 : 4, 1);
				if (spin) sparks.jetOut(V.x - way.x * one.out * 2, V.y - way.y * one.out * 2, V.z + 1, -way.x * 9, -way.y * 9, 7, this.some(180, dt), 9, 0.9);
			}
			this.shine(one, V, 3, 260 * Math.exp(-b * 6));
			if (b > 0.62) return false;
		}
		if (spin && !this.calm) one.turn += dt * 32;
		return true;
	}
	private point({ from, to, at }: Thrust, out: THREE.Vector3): THREE.Vector3 {
		N.copy(to).sub(from).normalize();
		return out.copy(from).addScaledVector(N, at);
	}

	protected write(): void {
		const { cast } = this;
		cast.begin();
		this.flights.forEach((one, i) => {
			this.point(one, V);
			// It has only as much length as has been drawn out so far.
			const long = Math.min(one.long, one.at);
			if (long < 0.05) return;
			const r = one.thick * mix(0.55, 1, smooth(0, one.long, one.at)) * (one.blocked ? clamp(one.heat * 2) : 1);
			Q.setFromUnitVectors(X, N).multiply(R.setFromAxisAngle(X, one.turn));
			if (one.blocked) Q.premultiply(R.setFromAxisAngle(B.set(0, 0, 1), (one.age - one.eta) * 5));
			cast.put(M.compose(V, Q, S.set(long, r, r)), one.heat, i * 0.31);
		});
		cast.end();
	}
}
