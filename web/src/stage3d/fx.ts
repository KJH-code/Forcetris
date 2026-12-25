import * as THREE from 'three';
import type { Foe } from './foe';
import { COMMON, shared } from './glsl';
import { iron } from './iron';
import { Dice } from './math';

const VERT = /* glsl */ `
${COMMON}
attribute vec4 iP, iV, iS; varying vec2 vUv; varying float vHot, vKind, vSeed; varying vec3 vWPos;
uniform float uBounce;
vec3 where(float a) {
	float k = iS.w > .5 ? 2.6 : 1.5;
	vec3 p = iP.xyz + iV.xyz * (1. - exp(-k * a)) / k - vec3(0., iS.z * .5 * a * a, 0.);
	if (iS.w < .5 && p.y < uBounce) p.y = uBounce + abs(p.y - uBounce) * .28;
	return p;
}
void main() {
	vUv = position.xy; vKind = iS.w; vSeed = fract(iP.w * 7.31 + iP.x);
	float a = uTime - iP.w; float left = 1. - a / iV.w;
	vec3 now, was; float size = iS.x;
	if (iS.w > 1.5) { now = iP.xyz; was = now - iV.xyz * .045; vHot = iS.y; }
	else { now = where(max(a, 0.)); was = where(max(a - .032, 0.)); vHot = iS.y * (iS.w > .5 ? left : sqrt(max(left, 0.))); if (a < 0. || left < 0.) size = 0.; }
	vec4 c = viewMatrix * vec4(now, 1.);
	if (iS.w > .5 && iS.w < 1.5) { size *= 1. + a * 2.2; c.xy += position.xy * size; }
	else {
		vec2 d = c.xy - (viewMatrix * vec4(was, 1.)).xy; float len = length(d);
		vec2 dir = len > .001 ? d / len : vec2(1., 0.);
		c.xy += dir * (position.x * (size + len * .5) - len * .5 * step(.001, len)) + vec2(-dir.y, dir.x) * position.y * size;
	}
	vWPos = now;
	gl_Position = size > 0. ? projectionMatrix * c : vec4(2., 2., 2., 1.);
	// Over the well a spark is a flash and then nothing: somebody is reading it.
	vec2 at = gl_Position.xy / gl_Position.w;
	if (iP.z > -1.2) vHot *= 1. - reading(at) * (iS.w > 1.5 ? .8 : smoothstep(.04, .13, a));
}`;
const FRAG = /* glsl */ `
${COMMON}
varying vec2 vUv; varying float vHot, vKind, vSeed; varying vec3 vWPos;
void main() {
	float r = dot(vUv, vUv); vec3 col;
	if (vKind > .5 && vKind < 1.5) {
		float smoke = grain(vUv * .11 + vSeed + vec2(0., uTime * .02)).z;
		// Below nothing it is steam, and a spark off cold iron.
		col = (vHot < 0. ? vec3(.15, .155, .165) : vec3(.24, .1, .055)) * abs(vHot) * smoothstep(1., .1, r) * smoothstep(.3, .75, smoke);
	} else {
		float body = smoothstep(1., .25, abs(vUv.y)) * smoothstep(1., .5, abs(vUv.x));
		col = (vHot < 0. ? vec3(.5, 2.6, 4.2) * vHot * vHot + vec3(2.4) * smoothstep(.7, 1., -vHot) : ember(vHot)) * body;
	}
	gl_FragColor = vec4(col, 1.);
}`;

const MOTES = 130;
const POOL = 2600;

// Sparks, dust and drifting embers in a single draw. A spark is written once
// when it is born; the card works out where it has got to.
export class Sparks {
	readonly mesh: THREE.Mesh;
	private p: THREE.InstancedBufferAttribute;
	private v: THREE.InstancedBufferAttribute;
	private s: THREE.InstancedBufferAttribute;
	private at = 0;
	private low = 0;
	private high = 0;
	private whole = true;
	amount = 1; // The player's own setting, 0..1.
	private dice = new Dice(31);
	readonly bounce = { value: 0 };
	private wind = new THREE.Vector3();
	private box = new THREE.Box3();
	readonly well = new THREE.Vector4(); // Where the embers are being drawn to, and how hard.

	constructor() {
		const geo = new THREE.InstancedBufferGeometry();
		geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
		geo.setIndex([0, 1, 2, 0, 2, 3]);
		const make = () => new THREE.InstancedBufferAttribute(new Float32Array((MOTES + POOL) * 4), 4).setUsage(THREE.DynamicDrawUsage);
		this.p = make();
		this.v = make();
		this.s = make();
		geo.setAttribute('iP', this.p);
		geo.setAttribute('iV', this.v);
		geo.setAttribute('iS', this.s);
		geo.instanceCount = MOTES + POOL;
		for (let i = MOTES; i < MOTES + POOL; i++) {
			this.p.setW(i, -99);
			this.v.setW(i, 0.1);
		}
		this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, uBounce: this.bounce }, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
		this.mesh.frustumCulled = false;
	}

	dispose(): void {
		this.mesh.geometry.dispose();
		(this.mesh.material as THREE.Material).dispose();
	}
	// Nothing born before now is still in the air.
	clear(): void {
		for (let i = MOTES; i < MOTES + POOL; i++) this.p.setW(i, -99);
		this.whole = true;
	}

	area(x: number, half: number, low: number, high: number): void {
		this.box.min.set(x - half, low, -16);
		this.box.max.set(x + half, high, 9);
		for (let i = 0; i < MOTES; i++) {
			this.p.setXYZW(i, x + this.dice.jit(half), this.dice.span(low, high), this.dice.span(-16, 9), 0);
			this.v.setXYZW(i, 0, 0, 0, 1);
			this.s.setXYZW(i, this.dice.span(0.022, 0.06), this.dice.span(0.45, 0.8), 0, 2);
		}
	}

	private put(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, hot: number, grav: number, kind: number): void {
		const i = MOTES + this.at;
		this.p.setXYZW(i, x, y, z, shared.uTime.value);
		this.v.setXYZW(i, vx, vy, vz, life);
		this.s.setXYZW(i, size, hot, grav, kind);
		if (this.low === this.high) this.low = this.at;
		this.at = (this.at + 1) % POOL;
		this.high = this.at;
	}

	burst(x: number, y: number, z: number, count: number, speed: number, up = 0.4, hot = 1, size = 0.055): void {
		const { dice } = this;
		count = Math.ceil(count * this.amount);
		for (let i = 0; i < count; i++) {
			const a = dice.span(0, Math.PI * 2);
			const b = dice.span(-0.6, 1);
			const v = speed * dice.span(0.25, 1.15);
			const r = Math.sqrt(1 - b * b * 0.8);
			this.put(x + dice.jit(0.2), y + dice.jit(0.2), z, Math.cos(a) * r * v, (Math.sin(a) * r + up) * v, b * v * 0.7, dice.span(0.3, 1), size * dice.span(0.5, 1.5), hot * dice.span(0.75, 1), 34, 0);
		}
	}
	jetOut(x: number, y: number, z: number, vx: number, vy: number, vz: number, count: number, spread: number, hot = 0.95): void {
		const { dice } = this;
		count = Math.ceil(count * this.amount);
		for (let i = 0; i < count; i++) {
			const k = dice.span(0.4, 1.2);
			this.put(x + dice.jit(0.15), y + dice.jit(0.15), z, vx * k + dice.jit(spread), vy * k + dice.jit(spread), vz * k + dice.jit(spread), dice.span(0.3, 0.95), dice.span(0.025, 0.075), hot * dice.span(0.75, 1), 30, 0);
		}
	}
	dust(x: number, y: number, z: number, count: number, speed: number, size: number, power = 1): void {
		const { dice } = this;
		count = Math.ceil(count * this.amount);
		for (let i = 0; i < count; i++) {
			const side = i & 1 ? 1 : -1;
			this.put(x + dice.jit(size), y + dice.span(0, 0.4), z + dice.jit(0.8), side * speed * dice.span(0.3, 1), dice.span(0.2, 1.6), dice.span(0, 1.5), dice.span(0.6, 1.3), size * dice.span(0.6, 1.2), power * dice.span(0.5, 1), -0.8, 1);
		}
	}
	// Up off a pool at the back of the room, where anything small is lost.
	spit(x: number, y: number, z: number, speed: number, size: number): void {
		const { dice } = this;
		this.put(x, y, z, dice.jit(speed * 0.5), speed * dice.span(0.5, 1.2), dice.jit(speed * 0.3), dice.span(0.4, 0.9), size * dice.span(0.6, 1.3), dice.span(0.75, 1), 30, 0);
	}
	// The burning end of something: seen for one picture, and told of again.
	ember(x: number, y: number, z: number, size: number): void {
		this.put(x, y, z, 0, 0.5, 0, 0.05, size * this.dice.span(0.8, 1.2), 1, 0, 0);
	}
	// Straight up, and in no hurry: off something that is on fire.
	waft(x: number, y: number, z: number, speed: number, hot: number, size: number): void {
		const { dice } = this;
		this.put(x, y, z, dice.jit(1.6), speed * dice.span(0.6, 1.2), dice.jit(1), dice.span(0.5, 1.2), size * dice.span(0.6, 1.3), hot, -5, 0);
	}
	steam(x: number, y: number, z: number, vx: number, vy: number, count: number, size: number, power = 1): void {
		const { dice } = this;
		count = Math.ceil(count * this.amount);
		for (let i = 0; i < count; i++) {
			const k = dice.span(0.4, 1.1);
			this.put(x + dice.jit(0.3), y + dice.jit(0.3), z, vx * k + dice.jit(1.5), vy * k, dice.jit(1.5), dice.span(0.5, 1), size * dice.span(0.6, 1.2), -power * dice.span(0.5, 1), -2, 1);
		}
	}
	blow(x: number, y: number, z = 0): void {
		this.wind.x += x;
		this.wind.y += y;
		this.wind.z += z;
	}

	step(dt: number, t: number): void {
		const { p, v, s, box, wind, well } = this;
		wind.multiplyScalar(Math.exp(-dt * 2.4));
		const a = p.array as Float32Array;
		const b = v.array as Float32Array;
		const k = 1 - Math.exp(-dt * 3.5);
		for (let i = 0; i < MOTES; i++) {
			const o = i * 4;
			const near = 0.5 + ((i * 7) % 10) / 10;
			let tx = Math.sin(t * 0.7 + i) * 0.7 + wind.x * near;
			let ty = 0.9 + near + Math.sin(t * 1.1 + i * 2.1) * 0.5 + wind.y * near;
			let tz = Math.cos(t * 0.6 + i * 1.7) * 0.5 + wind.z * near;
			if (well.w > 0.01) {
				tx += (well.x - a[o]!) * well.w;
				ty += (well.y - a[o + 1]!) * well.w;
				tz += (well.z - a[o + 2]!) * well.w;
			}
			b[o]! += (tx - b[o]!) * k;
			b[o + 1]! += (ty - b[o + 1]!) * k;
			b[o + 2]! += (tz - b[o + 2]!) * k;
			for (let c = 0; c < 3; c++) {
				a[o + c]! += b[o + c]! * dt;
				const lo = box.min.getComponent(c);
				const hi = box.max.getComponent(c);
				if (a[o + c]! > hi) a[o + c] = lo;
				else if (a[o + c]! < lo) a[o + c] = hi;
			}
		}
		for (const attr of [p, v, s]) attr.needsUpdate = true;
	}
	flush(): void {
		// Only what was born since the last picture goes to the card.
		for (const attr of [this.p, this.v, this.s]) {
			attr.clearUpdateRanges();
			if (this.whole) continue;
			attr.addUpdateRange(0, MOTES * 4);
			if (this.low < this.high) attr.addUpdateRange((MOTES + this.low) * 4, (this.high - this.low) * 4);
			else if (this.low > this.high) {
				attr.addUpdateRange((MOTES + this.low) * 4, (POOL - this.low) * 4);
				if (this.high) attr.addUpdateRange(MOTES * 4, this.high * 4);
			}
		}
		this.low = this.high = this.at;
		this.whole = false;
	}
}

interface Shard {
	on: number; // 0 spent, 1 thrown, 2 on its way, 3 in the iron, 4 falling
	p: THREE.Vector3;
	v: THREE.Vector3;
	q: THREE.Quaternion;
	w: THREE.Vector3;
	from: THREE.Vector3;
	bend: THREE.Vector3;
	local: THREE.Vector3; // On the foe's bone; or in the room, with no foe.
	foe: Foe | null;
	bone: number;
	age: number;
	wait: number;
	flight: number;
	heat: number;
	size: number;
	thin: number;
	shape: THREE.Vector3;
	seed: number;
	aimed: boolean;
	wall: ((z: number) => number) | null; // Off a foe: it stays on the foe's side.
}

const COUNT = 190;
const V = new THREE.Vector3();
const U = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const RIGHT = new THREE.Vector3(1, 0, 0);

// What a cleared row turns into, and what a foe throws back: lumps of white
// iron that arrive when the page says they do.
export class Shards {
	readonly mesh: THREE.InstancedMesh;
	private warm: THREE.InstancedBufferAttribute;
	private pool: Shard[];
	private dice = new Dice(9);
	private next = 0;
	flying = 0;
	readonly centre = new THREE.Vector3();

	constructor(private sparks: Sparks) {
		const geo = new THREE.OctahedronGeometry(0.5, 0);
		const pos = geo.attributes.position!;
		for (let i = 0; i < pos.count; i++) {
			const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
			pos.setXYZ(i, x * 1.35 + (y > 0.2 ? 0.16 : 0), y * 0.8, z * 0.7 + (x > 0.2 ? 0.1 : 0));
		}
		geo.computeVertexNormals();
		this.warm = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2);
		geo.setAttribute('aHeat', this.warm);
		this.mesh = new THREE.InstancedMesh(geo, iron({ kind: 'shard', color: '#6a5d61', rough: 0.45, metal: 0.6, grain: 0.3 }), COUNT);
		this.mesh.frustumCulled = false;
		this.mesh.castShadow = true;
		this.pool = Array.from({ length: COUNT }, (_, i) => ({
			on: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), from: new THREE.Vector3(), bend: new THREE.Vector3(),
			local: new THREE.Vector3(), foe: null, bone: 0, age: 0, wait: 0, flight: 1, heat: 0, size: 1, thin: 1, shape: new THREE.Vector3(1, 1, 1), seed: i * 0.37, aimed: false, wall: null,
		}));
	}
	dispose(): void {
		this.mesh.dispose();
		this.mesh.geometry.dispose();
		(this.mesh.material as THREE.Material).dispose();
	}

	private take(x: number, y: number, z: number, size: number): Shard {
		const { dice } = this;
		const s = this.pool[this.next]!;
		this.next = (this.next + 1) % COUNT;
		s.on = 1;
		s.thin = 1;
		s.age = 0;
		s.p.set(x, y, z);
		s.w.set(dice.jit(16), dice.jit(16), dice.jit(16));
		s.heat = 1.05;
		s.size = size * dice.span(0.5, 1.15);
		s.shape.set(dice.span(0.8, 1.5), dice.span(0.6, 1.1), dice.span(0.7, 1.2));
		s.foe = null;
		s.wall = null;
		return s;
	}
	// Off the board and into `foe`, there in `eta` seconds. With no foe it only
	// bursts out.
	launch(x: number, y: number, z: number, force: number, foe: Foe | null, eta = 0, size = 1): void {
		const { dice } = this;
		const s = this.take(x, y, z, size);
		s.aimed = !!foe;
		s.v.set(dice.jit(1) * force + x * force * 0.13, dice.span(-0.25, 1) * force, dice.span(0.15, 0.95) * force);
		if (!foe) return;
		s.foe = foe;
		s.wait = dice.span(0.02, 0.08);
		s.flight = Math.max(0.1, eta - s.wait);
		s.bone = foe.spot(dice, s.local);
	}
	// Broken off a foe: out of it, and down on its own side of the room.
	spall(at: THREE.Vector3, force: number, wall: Shard['wall'], size = 1): void {
		const { dice } = this;
		const s = this.take(at.x, at.y, at.z, size);
		const a = dice.span(0, Math.PI * 2);
		s.on = 4;
		s.wall = wall;
		s.heat = dice.span(0.6, 1);
		s.v.set(Math.cos(a) * force * dice.span(0.4, 1.1), (0.35 + Math.sin(a) * 0.8) * force, dice.span(-0.1, 0.7) * force);
	}
	// From anywhere to a place in the room; `round` keeps it off the board on
	// the way to something on the far side of it.
	lob(from: THREE.Vector3, to: THREE.Vector3, eta: number, size = 1, round = false): void {
		const s = this.take(from.x, from.y, from.z, size);
		s.aimed = true;
		s.on = 2;
		s.flight = eta;
		s.from.copy(from);
		s.bend.copy(from).lerp(to, 0.45);
		s.bend.y += this.dice.span(1.5, 4);
		s.bend.z += 3.5;
		if (round) s.bend.set(to.x - 3, 27, 2);
		s.local.copy(to);
	}
	// A foe is leaving: whatever was in it or on its way there comes down.
	drop(foe: Foe): void {
		for (const s of this.pool) {
			if (s.foe !== foe) continue;
			s.foe = null;
			if (s.on === 1) s.aimed = false;
			else if (s.on === 2 || s.on === 3) {
				s.on = 4;
				s.wall = foe.wall; // It comes down on the side it was on.
				s.age = 0;
				s.v.set(0, 0, 0);
			}
		}
	}
	letGo(foe: Foe): void {
		for (const s of this.pool) if (s.on === 3 && s.foe === foe) s.age = 99;
	}
	clear(): void {
		for (const s of this.pool) {
			s.on = 0;
			s.foe = null;
		}
	}

	// `wall` keeps the ones with somewhere to be on time; `dt` is the room's.
	step(wall: number, dt: number, floor: number): void {
		const { dice } = this;
		this.flying = 0;
		this.centre.set(0, 0, 0);
		for (const s of this.pool) {
			if (!s.on) continue;
			const h = s.on < 3 ? wall : dt;
			s.age += h;
			if (s.on === 1) {
				s.v.multiplyScalar(Math.exp(-h * 3.2));
				s.v.y -= 24 * h;
				s.p.addScaledVector(s.v, h);
				this.spin(s, h);
				s.heat -= h * (s.aimed ? 0.12 : 0.5);
				if (s.aimed && s.age > s.wait) {
					s.on = 2;
					s.age = 0;
					s.from.copy(s.p);
					s.bend.copy(s.p).addScaledVector(s.v, 0.12);
					s.bend.z += 4;
				} else if (!s.aimed && s.age > 0.2) s.on = 4;
			} else if (s.on === 2) {
				const k = Math.min(1, s.age / s.flight) ** 1.5;
				U.copy(s.p);
				V.copy(s.local);
				if (s.foe) V.applyMatrix4(s.foe.boneMatrix(s.bone));
				s.p.copy(s.from).multiplyScalar((1 - k) * (1 - k)).addScaledVector(s.bend, 2 * k * (1 - k)).addScaledVector(V, k * k);
				if (h > 0) s.v.subVectors(s.p, U).divideScalar(h);
				if (s.v.lengthSq() > 1) s.q.setFromUnitVectors(RIGHT, U.copy(s.v).normalize());
				if (dice.next() < h * 34) this.sparks.jetOut(s.p.x, s.p.y, s.p.z, s.v.x * 0.12, s.v.y * 0.12, s.v.z * 0.1, 1, 1.4, 0.85);
				if (k >= 1) {
					this.sparks.jetOut(s.p.x, s.p.y, s.p.z + 0.3, -s.v.x * 0.16, -s.v.y * 0.16 + 4, 9, 6, 8);
					if (!s.foe) {
						s.on = 0;
						continue;
					}
					// Half of them bite; the rest ring off the plate.
					s.on = s.foe.state === 'dead' || dice.next() < 0.5 ? 4 : 3;
					s.age = 0;
					s.wait = dice.span(0.9, 2.6);
					s.v.multiplyScalar(-0.16);
					s.v.set(s.v.x + dice.jit(7), dice.span(6, 17), dice.span(2, 10));
					s.w.set(dice.jit(18), dice.jit(18), dice.jit(18));
				}
			} else if (s.on === 3 && s.foe) {
				s.p.copy(s.local).applyMatrix4(s.foe.boneMatrix(s.bone));
				s.heat = Math.max(0, s.heat - dt * 0.95);
				if (s.age > s.wait) {
					s.on = 4;
					s.age = 0;
					s.v.set(dice.jit(4), dice.span(1, 5), dice.span(1, 5));
					s.w.set(dice.jit(9), dice.jit(9), dice.jit(9));
				}
			} else {
				s.v.y -= 50 * dt;
				s.p.addScaledVector(s.v, dt);
				this.spin(s, dt);
				s.heat = Math.max(0, s.heat - dt * (s.wall ? 1.5 : 0.6));
				const over = s.wall ? s.wall(s.p.z) + s.size * 0.7 - s.p.x : 0;
				if (over > 0) {
					s.p.x += over;
					s.v.x = Math.abs(s.v.x) * 0.35;
				}
				if (s.p.y < floor + 0.15 && s.v.y < 0) {
					s.p.y = floor + 0.15;
					s.v.y *= -0.3;
					s.v.x *= 0.6;
					s.v.z *= 0.6;
					s.w.multiplyScalar(0.45);
				}
				// Nothing rolls about in front of the board.
				if (s.age > 2.6) s.size *= Math.exp(-dt * 7);
				if (Math.abs(s.p.x) < 6 && s.p.y > -1 && s.p.y < 22) s.size *= Math.exp(-wall * 26);
				if (s.age > 3.2 || s.size < 0.05) {
					s.on = 0;
					s.foe = null;
				}
			}
			if (s.on === 1 || s.on === 2) {
				this.flying++;
				this.centre.add(s.p);
			}
		}
		if (this.flying) this.centre.divideScalar(this.flying);
	}
	private spin(s: Shard, dt: number): void {
		const w = s.w.length();
		if (w > 0.01) s.q.premultiply(Q.setFromAxisAngle(U.copy(s.w).divideScalar(w), w * dt));
	}
	write(): void {
		let n = 0;
		for (const s of this.pool) {
			if (!s.on) continue;
			const stretch = s.on === 2 ? 1 + Math.min(1.6, s.v.length() * 0.018) : 1;
			// One that has to cross the board crosses it as a spark, not a slab.
			s.thin += ((Math.abs(s.p.x) < 5.6 && s.p.y > -0.5 && s.p.y < 21 && s.age + (s.on === 1 ? 0 : 1) > 0.07 && s.on !== 3 ? 0.3 : 1) - s.thin) * 0.3;
			S.copy(s.shape).multiplyScalar(s.size * s.thin);
			S.x *= stretch;
			this.mesh.setMatrixAt(n, M.compose(s.p, s.q, S));
			this.warm.setXY(n++, s.heat, s.seed);
		}
		this.mesh.count = n;
		this.mesh.instanceMatrix.needsUpdate = this.warm.needsUpdate = true;
	}
}
