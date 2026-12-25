import * as THREE from 'three';
import { COMMON, shared } from './glsl';
import { chase } from './math';

// The front door: a wall of metal running down, close enough to fill the
// screen. Whatever is written on it is written in black, so nothing in here
// is allowed to go dark.
const FRAG = /* glsl */ `
${COMMON}
varying vec2 vUv; uniform vec2 uSize; uniform vec3 uTouch; uniform vec4 uDrops[4];
float run(vec2 p) {
	float bend = grain(p * vec2(.05, .02) + vec2(uTime * .003, uTime * .014)).z - .5;
	float sheet = grain(vec2(p.x * .11 + bend * .34, p.y * .026 + uTime * .034)).z;
	float rope = grain(vec2(p.x * .27 + bend * .5 + sheet * .08, p.y * .05 + uTime * .062)).z;
	return sheet * .66 + rope * .36 + bend * .1;
}
void main() {
	vec2 p = vUv * uSize;
	float ring = 0.;
	for (int i = 0; i < 4; i++) {
		vec4 d = uDrops[i];
		float r = distance(p, d.xy);
		ring += d.w * exp(-pow((r - d.z * 7.) * 1.9, 2.)) * exp(-d.z * 3.4);
	}
	float h = run(p) + ring * .22;
	vec2 e = vec2(.05, 0.);
	float still = h - ring * .22;
	vec3 n = normalize(vec3(still - run(p + e.xy), still - run(p + e.yx), .042) - vec3(dFdx(ring), dFdy(ring), 0.) * .4);
	float light = dot(n, normalize(vec3(-.5, .62, .6)));
	float shine = pow(max(0., dot(reflect(vec3(0., 0., -1.), n), normalize(vec3(-.35, .55, .75)))), 14.);
	float near = exp(-dot(p - uTouch.xy, p - uTouch.xy) * .16) * uTouch.z;
	vec3 col = mix(vec3(1., .2, .012), vec3(1., .36, .028), smoothstep(.28, .72, h));
	col = mix(col, vec3(1., .54, .1), smoothstep(.62, .86, h + near * .22));
	col *= .8 + .3 * light;
	col += vec3(1., .72, .3) * shine * .34 + vec3(1., .6, .2) * (ring * .5 + near * .1);
	gl_FragColor = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.);
}`;

export class Melt {
	private scene = new THREE.Scene();
	private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	private drops = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 9, 0));
	private u = { ...shared, uSize: { value: new THREE.Vector2(1, 1) }, uTouch: { value: new THREE.Vector3() }, uDrops: { value: this.drops } };
	private quad: THREE.Mesh;
	private next = 0;
	private w = 1;
	private h = 1;

	constructor() {
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
		this.quad = new THREE.Mesh(geo, new THREE.ShaderMaterial({
			vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
			fragmentShader: FRAG, uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false,
		}));
		this.quad.frustumCulled = false;
		this.scene.add(this.quad);
	}
	dispose(): void {
		this.quad.geometry.dispose();
		(this.quad.material as THREE.Material).dispose();
	}
	size(w: number, h: number): void {
		this.w = w;
		this.h = h;
		const k = 9 / Math.sqrt(w * h);
		this.u.uSize.value.set(w * k, h * k);
	}
	private place(x: number, y: number): [number, number] {
		const { value } = this.u.uSize;
		return [(x / this.w) * value.x, (1 - y / this.h) * value.y];
	}
	touch(x: number, y: number): void {
		const [px, py] = this.place(x, y);
		this.u.uTouch.value.set(px, py, 1);
	}
	drop(x: number, y: number, strength: number): void {
		this.drops[this.next]!.set(...this.place(x, y), 0, strength);
		this.next = (this.next + 1) % 4;
	}
	render(renderer: THREE.WebGLRenderer, dt: number, into: THREE.WebGLRenderTarget | null = null): void {
		for (const d of this.drops) d.z += dt;
		this.u.uTouch.value.z = chase(this.u.uTouch.value.z, 0.35, 0.8, dt);
		renderer.setRenderTarget(into);
		renderer.render(this.scene, this.cam);
	}
}
