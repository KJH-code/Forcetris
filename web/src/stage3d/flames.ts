import * as THREE from 'three';
import type { Anatomy } from './anatomy';
import type { Foe } from './foe';
import { COMMON, shared } from './glsl';
import { chase, clamp, Dice, mix } from './math';

const PER_FOE = 30;
const SEGMENTS = 6;

// A tongue stands on one spot of the iron and is dragged about by it: the
// root goes with the body, the tip comes after.
const VERT = /* glsl */ `
${COMMON}
attribute vec4 iP, iL, iS; varying vec3 vUv; varying float vHot;
void main() {
	float h = position.y;
	float tall = iP.w;
	vec3 side = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
	float sway = sin(uTime * (7. + iS.x * 3.) + iS.x * 40. - h * 3.2) * .16 * h + sin(uTime * 3.1 + iS.x * 17.) * .1 * h * h;
	vec3 at = iP.xyz + vec3(0., h * tall, 0.) + iL.xyz * h * h + side * (position.x * iS.y + sway * tall * .5);
	vUv = vec3(position.x, h, iS.x); vHot = iL.w;
	gl_Position = tall > .02 ? projectionMatrix * viewMatrix * vec4(at, 1.) : vec4(2., 2., 2., 1.);
	vec2 page = gl_Position.xy / max(gl_Position.w, .01);
	vHot *= 1. - reading(page);
}`;
const FRAG = /* glsl */ `
${COMMON}
varying vec3 vUv; varying float vHot;
void main() {
	float y = vUv.y;
	vec2 q = vec2(vUv.x * .1 + vUv.z * 7.3, y * .17 + vUv.z * 3.1 - uTime * .46);
	float a = grain(q).z, b = grain(q * 2.7 + .3 - vec2(0., uTime * .22)).z;
	// Licks: thrown sideways as they rise, and torn off at the top.
	float x = abs(vUv.x + (a - .5) * 1.5 * y);
	float n = a * .55 + b * .6;
	float wide = mix(.92, .3, y);
	float d = smoothstep(wide, wide * .15, x) * (1.32 - y * 1.12) - (1.05 - n) * (.62 + y * .5);
	float body = smoothstep(0., .13, d) * smoothstep(0., .3, y - vUv.x * vUv.x * .34 + (b - .5) * .2) * vHot;
	vec3 col = ember(clamp(.36 + d * .62, .3, .9)) * body;
	gl_FragColor = vec4(col, body * .55);
}`;

interface Perch {
	bone: number;
	at: THREE.Vector3;
	size: number;
}

const V = new THREE.Vector3();

// Where fire would sit on this body: on top of things and up the front of
// them, the first few as far apart as they will go.
const known = new WeakMap<Anatomy, Perch[]>();
export function perches(body: Anatomy): Perch[] {
	const made = known.get(body);
	if (made) return made;
	const pos = body.geometry.attributes.position!;
	const nor = body.geometry.attributes.normal!;
	const surf = body.geometry.attributes.aSurf!;
	const skin = body.geometry.attributes.skinIndex!;
	const dice = new Dice(pos.count);
	const all: Perch[] = [];
	for (let tries = 0; tries < 1600 && all.length < 220; tries++) {
		const i = Math.floor(dice.next() * (pos.count / 3)) * 3;
		const bone = skin.getX(i);
		const { role, bare } = body.bones[bone]!;
		// Not out of an eye or a mouth, and not off what is fire already.
		if (bare || surf.getZ(i) > 0.01 || surf.getW(i) > 0.01 || role === 'eye' || role === 'maw' || role === 'foot') continue;
		const up = nor.getY(i);
		if (up < 0.4 && (nor.getZ(i) < 0.75 || dice.next() < 0.55)) continue;
		const at = new THREE.Vector3();
		for (let k = 0; k < 3; k++) at.add(V.fromBufferAttribute(pos, i + k));
		at.divideScalar(3);
		if (at.y < 2) continue;
		all.push({ bone, at, size: (up >= 0.4 ? 1.15 : 0.8) * dice.span(0.75, 1.3) });
	}
	const out: Perch[] = [];
	while (out.length < PER_FOE && all.length) {
		let best = 0;
		let far = -1;
		all.forEach((one, i) => {
			const d = out.length ? Math.min(...out.map((o) => o.at.distanceToSquared(one.at))) * one.size : one.at.y * one.size;
			if (d > far) [far, best] = [d, i];
		});
		out.push(...all.splice(best, 1));
	}
	known.set(body, out);
	return out;
}

interface Tongue {
	lit: number;
	tip: THREE.Vector3; // Where the end of it still thinks the root is.
	seed: number;
}

// Whoever burns, burns here: one draw for all of them.
export class Flames {
	readonly mesh: THREE.Mesh;
	amount = 1;
	private p: THREE.InstancedBufferAttribute;
	private l: THREE.InstancedBufferAttribute;
	private s: THREE.InstancedBufferAttribute;
	private tongues: Tongue[];
	private dice = new Dice(41);

	constructor(places: number) {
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
		const n = places * PER_FOE;
		const make = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
		geo.setAttribute('iP', (this.p = make()));
		geo.setAttribute('iL', (this.l = make()));
		geo.setAttribute('iS', (this.s = make()));
		geo.instanceCount = n;
		this.tongues = Array.from({ length: n }, () => ({ lit: 0, tip: new THREE.Vector3(), seed: this.dice.next() }));
		this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
			vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared }, depthWrite: false, transparent: true, side: THREE.DoubleSide,
			blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
		}));
		this.mesh.frustumCulled = false;
		this.mesh.renderOrder = 2;
		this.mesh.visible = false;
	}
	dispose(): void {
		this.mesh.geometry.dispose();
		(this.mesh.material as THREE.Material).dispose();
	}
	clear(): void {
		for (const one of this.tongues) one.lit = 0;
		this.mesh.visible = false;
	}

	begin(): void {
		this.mesh.visible = false;
	}
	// `heat` is 0..1 of all the fire there can be. `rise` is told, now and then,
	// where an ember came loose.
	burn(place: number, foe: Foe, heat: number, dt: number, rise: (at: THREE.Vector3) => void): void {
		const spots = perches(foe.body);
		const few = Math.ceil(PER_FOE * mix(0.4, 1, this.amount));
		const want = heat > 0 ? Math.min(few, spots.length, 3 + heat * (few - 3)) : 0;
		const tall = foe.scale * mix(2.6, 6.4, heat ** 0.8);
		for (let i = 0; i < PER_FOE; i++) {
			const n = place * PER_FOE + i;
			const one = this.tongues[n]!;
			const spot = spots[i];
			const on = spot && !foe.gone(spot.bone) ? clamp(want - i) : 0;
			const fresh = one.lit < 0.01;
			one.lit = dt ? chase(one.lit, on, on > one.lit ? 7 : 4, dt) : one.lit;
			if (!spot || one.lit < 0.01) {
				this.p.setW(n, 0);
				continue;
			}
			this.mesh.visible = true;
			V.copy(spot.at).applyMatrix4(foe.boneMatrix(spot.bone));
			const wide = foe.scale * mix(1.1, 2.3, heat) * spot.size * mix(0.5, 1, one.lit);
			// Nothing burns across the iron between it and the board.
			if (foe.wall) V.x = Math.max(V.x, foe.wall(V.z) + wide * 0.8);
			if (fresh) one.tip.copy(V);
			const k = 1 - Math.exp(-dt * 7);
			one.tip.lerp(V, k);
			const high = tall * spot.size * one.lit;
			this.p.setXYZW(n, V.x, V.y - high * 0.16, V.z + 0.2, high);
			const lag = 1.1;
			this.l.setXYZW(n, clamp((one.tip.x - V.x) * lag, -high, high), clamp((one.tip.y - V.y) * lag, -high * 0.4, high * 0.5), clamp((one.tip.z - V.z) * lag, -high, high), one.lit);
			this.s.setXYZW(n, one.seed, wide, 0, 0);
			if (this.dice.next() < dt * (0.5 + heat * 1.6) * one.lit * this.amount) rise(V.setY(V.y + high * 0.5));
		}
		this.p.needsUpdate = this.l.needsUpdate = this.s.needsUpdate = true;
	}
}
