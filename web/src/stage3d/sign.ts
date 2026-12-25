import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { area, rings } from '../foes/fracture';
import type { Lettering } from '../stage/types';
import { COMMON, shared } from './glsl';
import { chase, clamp } from './math';

const MOST = 9; // Letters in a sign.
const TAPS = 18; // Copies of its shadow laid over each other to make it soft.
const LAST = 0.05; // Seconds between one letter let go and the next,
const FALL = 0.34; //   how long one falls,
const SETTLE = 0.5; //  and how long it goes on shaking.

// Lit by the wall it is held in front of, which is the only fire there is, and
// from high on the left by the lamp every menu is lit by. Straight to the
// screen, as the wall is: no hall here to be exposed for.
const FACE = /* glsl */ `
${COMMON}
varying vec3 vAt, vN; uniform float uThick, uUnit; uniform vec3 uEye, uNear;
vec3 wall(vec2 p) {
	float h = grain(vec2(p.x * .11, p.y * .026 + uTime * .034)).z * .66 + grain(vec2(p.x * .27, p.y * .05 + uTime * .062)).z * .36;
	return mix(vec3(1., .16, .01), vec3(1., .5, .07), smoothstep(.3, .8, h));
}
void main() {
	vec3 v = normalize(uEye - vAt);
	vec2 q = (vAt.xy + vAt.z * vec2(.7, .4)) * uUnit;
	vec4 a = grain(q * .22), b = grain(q * .81 + .37);
	vec3 n = normalize(normalize(vN) + vec3((a.xy - .5) * .62 + (b.xy - .5) * .4, 0.));
	vec3 lamp = normalize(vec3(-.42, .74, .62));
	float key = max(0., dot(n, lamp));
	vec3 col = vec3(.0165, .013, .0145) * (.4 + a.z * 1.2) * (.25 + key * 1.75);
	float gloss = max(0., dot(reflect(-lamp, n), v));
	col += vec3(1., .9, .82) * (pow(gloss, 12.) * .034 + pow(gloss, 70.) * .3) * (.3 + b.z);
	// Its knocked-off edges have been handled the most.
	float edge = smoothstep(.2, .55, length(vN.xy)) * smoothstep(.15, .5, vN.z);
	col += vec3(1., .84, .66) * edge * (.05 + .3 * key * key);
	vec3 r = reflect(-v, n);
	vec3 fire = wall((vAt.xy * uUnit + r.xy * 1.6) * .9);
	float turned = smoothstep(.55, -.75, r.z);
	col += fire * turned * (.1 + .34 * smoothstep(.55, -.8, n.y));
	// Nearest to the wall it is on its way to melting.
	float deep = clamp(-vAt.z / uThick, 0., 1.);
	col += vec3(1., .13, .01) * pow(deep, 3.) * .55 * (.5 + a.z);
	// And whoever points at it holds a light.
	vec3 off = uNear - vAt;
	float far = dot(off, off) * uUnit * uUnit;
	col += (vec3(1., .5, .17) * max(0., dot(n, normalize(off))) * .5 + vec3(1., .7, .4) * pow(max(0., dot(reflect(-normalize(off), n), v)), 22.) * .55) / (1. + far * .32);
	gl_FragColor = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.);
}`;
// How each letter hangs: moved by xyz, and tipped about its own middle.
const HUNG = /* glsl */ `
attribute float aLetter; uniform vec3 uMove[${MOST}]; uniform vec4 uTip[${MOST}];
vec3 hung(vec3 p) {
	int i = int(aLetter + .5);
	vec4 t = uTip[i];
	return p + uMove[i] + vec3(0., 0., dot(p.xy - t.xy, t.zw));
}`;

interface Letter {
	mid: THREE.Vector2;
	low: number;
	due: number; // When it is let go,
	landed: boolean;
	tip: THREE.Vector2; // which way it was knocked askew,
	sway: number; // and where in its slow rocking it is.
}

// What is written over the door, cast in iron and hung in front of the metal.
// It stands exactly where the page's own drawing of it is, in CSS pixels.
export class Sign {
	private scene = new THREE.Scene();
	private group = new THREE.Group();
	private cam = new THREE.PerspectiveCamera(30, 1, 1, 10);
	private moves = Array.from({ length: MOST }, () => new THREE.Vector3());
	private tips = Array.from({ length: MOST }, () => new THREE.Vector4());
	private hung = { uMove: { value: this.moves }, uTip: { value: this.tips } };
	private u = { ...shared, ...this.hung, uThick: { value: 1 }, uUnit: { value: 1 }, uEye: { value: new THREE.Vector3() }, uNear: { value: new THREE.Vector3(0, 0, 1e5) } };
	private face = new THREE.ShaderMaterial({
		vertexShader: `${HUNG} varying vec3 vAt, vN; void main() {
			vec4 at = modelMatrix * vec4(hung(position), 1.); vAt = at.xyz;
			vec4 t = uTip[int(aLetter + .5)];
			vN = mat3(modelMatrix) * normalize(normal - vec3(t.zw, 0.) * normal.z);
			gl_Position = projectionMatrix * viewMatrix * at; }`,
		fragmentShader: FACE, uniforms: this.u, toneMapped: false,
	});
	private dark = new THREE.ShaderMaterial({
		vertexShader: `${HUNG} uniform float uThick, uFade; varying float vDark; void main() {
			vec3 p = hung(position); float up = max(0., p.z) + uThick; float a = float(gl_InstanceID) * 2.4; float r = sqrt((float(gl_InstanceID) + .5) / ${TAPS}.);
			p.xy += vec2(.34, -.62) * up + vec2(cos(a), sin(a)) * r * (up * .5);
			vDark = uFade / (1. + max(0., p.z) / uThick);
			gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p.xy, -uThick, 1.); }`,
		fragmentShader: 'varying float vDark; void main() { gl_FragColor = vec4(.16, .01, 0., vDark); }',
		uniforms: { ...this.hung, uThick: this.u.uThick, uFade: { value: 1.35 / TAPS } }, transparent: true, depthWrite: false, toneMapped: false,
	});
	private body = new THREE.Mesh(new THREE.BufferGeometry(), this.face);
	private shade = new THREE.InstancedMesh(new THREE.BufferGeometry(), this.dark, TAPS);
	private letters: Letter[] = [];
	private words: Lettering[] = [];
	private from: Element | null = null;
	private rect = { x: 0, y: 0, w: 0, h: 0 };
	private shape = ''; // What the letters were last cut for.
	private age = 0;
	private w = 1;
	private h = 1;
	private pointer: { x: number; y: number } | null = null;
	private lean = new THREE.Vector2();
	still = false;
	// Letters are all edges, and the canvas of the hall has none of its own
	// smoothing: wall and all goes on here first.
	private sheet: THREE.WebGLRenderTarget | null = null;
	private copy: THREE.Mesh;
	private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	private ratio = 1;
	// A letter struck home, at this place on the page.
	onLand: (x: number, y: number, strength: number) => void = () => {};

	constructor() {
		const all = new THREE.BufferGeometry();
		all.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
		this.copy = new THREE.Mesh(all, new THREE.ShaderMaterial({
			vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
			fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.); }',
			uniforms: { tMap: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false,
		}));
		this.copy.frustumCulled = false;
		this.body.frustumCulled = this.shade.frustumCulled = false;
		this.shade.renderOrder = -1;
		this.group.add(this.shade, this.body);
		this.scene.add(this.group);
	}
	get falling(): boolean {
		return !!this.from && this.age < MOST * LAST + FALL + SETTLE;
	}
	// What the wall has to be painted on for the letters to go over it.
	pane(): THREE.WebGLRenderTarget | null {
		if (!this.from) return null;
		const [w, h] = [Math.round(this.w * this.ratio), Math.round(this.h * this.ratio)];
		this.sheet ??= new THREE.WebGLRenderTarget(w, h, { samples: 4 });
		this.sheet.setSize(w, h);
		return this.sheet;
	}
	// Nobody is at the door, and it is as big as the screen.
	rest(): void {
		this.sheet?.dispose();
		this.sheet = null;
	}

	hang(from: Element, words: Lettering[]): () => void {
		this.from = from;
		this.words = words;
		this.shape = '';
		this.age = 0;
		return () => {
			if (this.from === from) this.from = null;
		};
	}
	size(w: number, h: number, ratio: number): void {
		Object.assign(this, { w, h, ratio });
	}
	touch(x: number, y: number): void {
		this.pointer = { x, y };
	}

	// The page may have moved it, or turned on its side.
	private cut(): void {
		const box = this.from!.getBoundingClientRect();
		const words = this.words[this.w >= this.h ? this.words.length - 1 : 0]!;
		Object.assign(this.rect, { x: box.left, y: box.top, w: box.width, h: box.height });
		const shape = `${Math.round(box.width)} ${Math.round(box.height)} ${words.view}`;
		if (shape === this.shape || box.width < 8 || box.height < 8) return;
		const first = !this.shape;
		this.shape = shape;
		const [kx, ky] = [box.width / words.view[0], box.height / words.view[1]];
		const thick = clamp(Math.min(kx * 300, ky * 260) * 0.075, 12, 64);
		const bevel = thick * 0.16;
		this.u.uThick.value = thick;
		// The grain is the wall's: nine units over a square as big as the page.
		this.u.uUnit.value = 9 / Math.sqrt(this.w * this.h);
		const solid: THREE.BufferGeometry[] = [];
		const flat: THREE.BufferGeometry[] = [];
		const point = ([x, y]: readonly [number, number]) => new THREE.Vector2(x * kx - box.width / 2, box.height / 2 - y * ky);
		this.letters = words.paths.slice(0, MOST).map((d, at) => {
			const [outer, ...holes] = rings(d).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
			const form = new THREE.Shape(outer!.map(point));
			form.holes.push(...holes.map((ring) => new THREE.Path(ring.map(point))));
			const cast = new THREE.ExtrudeGeometry(form, { depth: thick - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 }).translate(0, 0, bevel - thick);
			const sheet = new THREE.ShapeGeometry(form).toNonIndexed();
			for (const geo of [cast, sheet]) {
				geo.deleteAttribute('uv');
				geo.setAttribute('aLetter', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position!.count).fill(at), 1));
			}
			solid.push(cast);
			flat.push(sheet);
			cast.computeBoundingBox();
			const { min, max } = cast.boundingBox!;
			const turn = (at * 5 + 2) % words.paths.length; // Bottom row first, as it would.
			const mid = new THREE.Vector2((min.x + max.x) / 2, (min.y + max.y) / 2);
			this.tips[at]!.set(mid.x, mid.y, 0, 0);
			return { mid, low: min.y, due: 0.06 + turn * LAST, landed: !first || this.still, tip: new THREE.Vector2(Math.sin(at * 2.3 + 1), Math.cos(at * 3.1)).multiplyScalar(0.09), sway: at * 1.7 };
		});
		if (!first || this.still) this.age = 9;
		for (const [mesh, parts] of [[this.body, solid], [this.shade, flat]] as const) {
			mesh.geometry.dispose();
			mesh.geometry = mergeGeometries(parts)!;
			for (const part of parts) part.dispose();
		}
	}

	private step(dt: number): void {
		this.age += dt;
		const { rect, lean, pointer, still } = this;
		const thick = this.u.uThick.value;
		this.letters.forEach((letter, i) => {
			const t = this.age - letter.due;
			const left = 1 - clamp(t / FALL);
			// Down in front of what already hangs there, and home at the last.
			const y = (1 - (1 - left) ** 2.4) * (rect.h * 0.6 + this.h * 0.7);
			const shake = t > FALL ? Math.exp(-(t - FALL) * 9) * Math.cos((t - FALL) * 34) * (1 - clamp((t - FALL) / SETTLE)) : 0;
			const rock = still ? 0 : Math.sin(this.age * 0.8 + letter.sway) * 0.006;
			this.moves[i]!.set(0, y, thick * (left > 0 ? 0.4 + left * 1.6 : 0) - thick * 0.55 * shake);
			const tip = this.tips[i]!;
			tip.z = letter.tip.x * (shake + left) + rock;
			tip.w = letter.tip.y * (shake + left) + rock * Math.sin(letter.sway * 3);
			if (t < FALL || letter.landed) return;
			letter.landed = true;
			this.onLand(rect.x + rect.w / 2 + letter.mid.x, rect.y + rect.h / 2 - letter.low, 0.55);
		});
		// It hangs loose: pointing at a side of it pushes that side in.
		const drift = still ? 0 : 0.035;
		const [px, py] = pointer && !still ? [clamp((pointer.x / this.w) * 2 - 1, -1, 1), clamp((pointer.y / this.h) * 2 - 1, -1, 1)] : [0, 0];
		lean.x = chase(lean.x, py * 0.12 + Math.sin(this.age * 0.41) * drift * 0.6, 5, dt);
		lean.y = chase(lean.y, px * 0.16 + Math.sin(this.age * 0.33 + 1) * drift, 5, dt);
		this.group.rotation.set(lean.x, lean.y, 0);
		this.group.position.set(rect.x + rect.w / 2 - this.w / 2, this.h / 2 - rect.y - rect.h / 2, 0);
		if (pointer) this.u.uNear.value.set(pointer.x - this.w / 2, this.h / 2 - pointer.y, 1.1 / this.u.uUnit.value);
	}

	render(renderer: THREE.WebGLRenderer, dt: number): void {
		if (!this.from || !this.sheet) return;
		this.cut();
		this.step(dt);
		const { cam } = this;
		// So far off that a pixel in front is a pixel on the page.
		const far = 1.15 * Math.max(this.w, this.h);
		cam.fov = (Math.atan(this.h / 2 / far) * 360) / Math.PI;
		cam.aspect = this.w / this.h;
		cam.near = far * 0.2;
		cam.far = far * 2;
		cam.position.set(0, 0, far);
		cam.updateProjectionMatrix();
		cam.updateMatrixWorld();
		this.u.uEye.value.copy(cam.position);
		const auto = renderer.autoClear;
		renderer.autoClear = false;
		renderer.clearDepth();
		renderer.render(this.scene, cam);
		renderer.setRenderTarget(null);
		(this.copy.material as THREE.ShaderMaterial).uniforms.tMap!.value = this.sheet.texture;
		renderer.render(this.copy, this.flat);
		renderer.autoClear = auto;
	}

	dispose(): void {
		this.rest();
		(this.copy.material as THREE.Material).dispose();
		this.copy.geometry.dispose();
		for (const part of [this.body.geometry, this.shade.geometry, this.shade, this.face, this.dark]) part.dispose();
	}
}
