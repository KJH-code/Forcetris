import * as THREE from 'three';
import type { Sparks } from './fx';
import { COMMON, shared, VEIL } from './glsl';
import { clamp, mix, smooth } from './math';
import { type Flight, Weapon } from './weapon';

const SEGMENTS = 26;
const LAYERS = 3;
const MOST = 3;

// A length of fire between two places, bent by a third, and always broad side
// on. What is in it runs along it.
const VERT = /* glsl */ `
${COMMON}
attribute vec4 iA, iB, iC, iD, iS; varying vec4 vUv; varying vec4 vPage; varying vec2 vHot; varying float vEnd;
// Straight up beside the well, where there is one to go round, and then over.
vec3 on(float u) {
	if (u < iD.w) return mix(iA.xyz, iB.xyz, u / iD.w);
	u = (u - iD.w) / (1. - iD.w);
	return iB.xyz * (1. - u) * (1. - u) + iD.xyz * 2. * u * (1. - u) + iC.xyz * u * u;
}
void main() {
	float u = mix(iB.w, iA.w, position.y);
	vec3 at = on(u), way = normalize(on(u + .02) - on(u - .02));
	vec3 side = normalize(cross(way, cameraPosition - at));
	float far = u * iS.w;
	// It opens as it goes, and rolls.
	float wide = iC.w * mix(.34, 1., pow(clamp(u, 0., 1.2), .75));
	float roll = (texture2D(uNoise, vec2(far * .035 - uTime * 1.5, iS.x)).z - .5) * wide * 1.1 * smoothstep(0., .35, u);
	at += side * (position.x * wide * 1.5 + roll) + vec3(0., 0., iS.y * .5);
	vUv = vec4(position.x * 1.5, far, iS.x, u); vHot = vec2(iS.z, wide);
	gl_Position = iC.w > .01 ? projectionMatrix * viewMatrix * vec4(at, 1.) : vec4(2., 2., 2., 1.);
	vPage = gl_Position; vEnd = position.y;
}`;
const FRAG = /* glsl */ `
${COMMON}
${VEIL}
varying vec4 vUv; varying vec4 vPage; varying vec2 vHot; varying float vEnd;
void main() {
	float x = vUv.x, far = vUv.y, seed = vUv.z;
	float a = grain(vec2(far * .032 - uTime * 1.35, x * vHot.y * .05 + seed)).z;
	float b = grain(vec2(far * .085 - uTime * 2.3 + a * .12, x * vHot.y * .13 + seed * 3.7)).z;
	float c = grain(vec2(far * .05 - uTime * 2.9, x * vHot.y * .26 + seed * 1.9 + b * .1)).z;
	float n = a * .45 + b * .4 + c * .3;
	// Torn along its edges and at both ends of it.
	float d = 1.04 - abs(x + (a - .5) * .9) * mix(1.05, .8, vUv.w) - (1.08 - n) * .72;
	d -= smoothstep(.7, 1.02, vEnd + (b - .5) * .3) * 1.1 + smoothstep(.09, 0., vEnd) * mix(.75, .5, step(.02, vUv.w));
	d += .2 * (1. - abs(x));
	float body = smoothstep(0., .14, d) * (1. - veiled(vPage.xy / vPage.w));
	vec3 col = ember(clamp(.36 + d * .7 + (c - .5) * .24, .28, .97) * mix(.72, 1., vHot.x)) * body * vHot.x;
	gl_FragColor = vec4(col, body * .72 * vHot.x);
}`;

interface Stream extends Flight {
	seed: number;
	wide: number;
	last: number; // Seconds it goes on after it is there.
}

// The torch: not thrown but opened, from the row to whoever is there, and held
// on them. What it leaves is heat.
export class Torch extends Weapon<Stream> {
	protected readonly most = MOST;
	private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
	private parts: THREE.InstancedBufferAttribute[];

	constructor(sparks: Sparks) {
		super(sparks);
		const geo = new THREE.InstancedBufferGeometry();
		const pos: number[] = [];
		const index: number[] = [];
		for (let i = 0; i <= SEGMENTS; i++) {
			const y = i / SEGMENTS;
			pos.push(-1, y, 0, 1, y, 0);
			if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2);
		}
		geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
		geo.setIndex(index);
		this.parts = ['iA', 'iB', 'iC', 'iD', 'iS'].map((name) => {
			const part = new THREE.InstancedBufferAttribute(new Float32Array(MOST * LAYERS * 4), 4).setUsage(THREE.DynamicDrawUsage);
			geo.setAttribute(name, part);
			return part;
		});
		geo.instanceCount = 1;
		this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
			vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared }, depthWrite: false, transparent: true, side: THREE.DoubleSide,
			blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
		}));
		this.mesh.frustumCulled = false;
		this.mesh.renderOrder = 2;
		this.group.add(this.mesh);
	}
	dispose(): void {
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}

	protected fit(flight: Flight): Stream {
		const { tier, size } = flight;
		return { ...flight, seed: this.dice.next(), wide: [0.85, 1.3, 1.85, 2.5][tier]! * mix(0.45, 1, clamp(size / 11)), last: 0.3 + tier * 0.07 };
	}
	protected override struck(one: Stream): void {
		const { foe, to, way, wide, tier, blocked } = one;
		this.sparks.jetOut(to.x, to.y, to.z + 2, -way.x * 6, 8 - way.y * 6, 12, 14 + tier * 12, 11);
		if (blocked) one.last = 0.08;
		else foe.brand(V.copy(to).setZ(to.z + 1), null, wide * 1.9 + 1.2, 0.95, 0.42);
	}
	protected override freed(one: Stream): void {
		one.last = Math.min(one.last, Math.max(0, one.age - one.eta) + 0.05);
	}

	private reach({ age, eta }: Stream): number {
		// Past the skin of them by the time it is felt: what is torn off the end
		// of it goes on round.
		return clamp(age / eta) ** 1.25 * 1.3 + smooth(0, 0.16, age - eta) * 0.14;
	}
	// Where the near end of it is, once it has been shut off.
	private tail({ age, eta, last }: Stream): number {
		return clamp((age - eta - last) / 0.2) ** 1.4;
	}
	// How much of the way there is up beside the well.
	private corner({ from, gate, to }: Stream): number {
		if (!gate) return 0;
		const up = from.distanceTo(gate);
		return up / (up + gate.distanceTo(to));
	}
	protected move(one: Stream, dt: number): boolean {
		const { from, gate, to, way, age, eta, last, tier, foe } = one;
		const b = age - eta;
		const { sparks } = this;
		const u = Math.min(1, this.reach(one));
		const k = this.corner(one);
		if (u < k) V.copy(from).lerp(gate!, u / k);
		else V.copy(gate ?? from).lerp(to, (u - k) / (1 - k));
		const alive = 1 - smooth(last, last + 0.2, b);
		const flick = this.calm ? 1 : 0.92 + 0.08 * Math.sin(age * 31) * Math.sin(age * 17);
		this.shine(one, V, 3.4, (170 + tier * 110) * mix(0.4, 1, u) * alive * flick);
		sparks.jetOut(V.x, V.y, V.z, way.x * 14, way.y * 14, 3, this.some((60 + tier * 45) * alive, dt), 7, 0.9);
		if (!one.landed || one.blocked) return b < last + 0.2;
		if (one.tied) foe.shove(way, (30 + tier * 16) * dt * alive);
		// It breaks on them, and goes round.
		for (let i = this.some((26 + tier * 16) * alive, dt); i--; ) sparks.waft(to.x + this.dice.jit(3), to.y + this.dice.jit(3), to.z + 2, 15, 1, 0.09);
		return b < last + 0.2;
	}

	protected write(): void {
		let n = 0;
		const [a, b, c, d, s] = this.parts;
		for (const one of this.flights) {
			const { from, gate, to, seed, wide } = one;
			const head = this.reach(one);
			const tail = this.tail(one);
			const near = gate ?? from;
			const long = from.distanceTo(near) + near.distanceTo(to);
			if (gate) U.set(gate.x, mix(gate.y, to.y, 0.8), to.z + 1.6);
			else U.copy(from).lerp(to, 0.5).y += 0.8;
			for (let i = 0; i < LAYERS - Math.min(2, this.tier); i++) {
				a!.setXYZW(n, from.x, from.y, from.z, head);
				b!.setXYZW(n, near.x, near.y, near.z, tail);
				d!.setXYZW(n, U.x, U.y, U.z, this.corner(one));
				c!.setXYZW(n, to.x, to.y, to.z + 1.2, wide * [1, 0.62, 1.3][i]!);
				s!.setXYZW(n++, (seed + i * 0.37) % 1, [0, 1, -1][i]!, [1, 1, 0.8][i]! * (1 - tail * 0.5), long);
			}
		}
		this.mesh.geometry.instanceCount = Math.max(1, n);
		this.mesh.visible = n > 0;
		for (const part of this.parts) part.needsUpdate = true;
	}
}
const V = new THREE.Vector3();
const U = new THREE.Vector3();
