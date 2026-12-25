import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

// Thirteen taps down, nine up: wide, round light with no flicker.
const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst;
vec3 s(float x, float y) { return clamp(texture2D(tMap, vUv + vec2(x, y) * uPx).rgb, 0., 30.); }
vec3 soft(vec3 c) { return c / (1. + max(c.r, max(c.g, c.b)) * .25); }
void main() {
	vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.), g = s(-2., -2.), h = s(0., -2.), i = s(2., -2.);
	vec3 j = s(-1., 1.), k = s(1., 1.), l = s(-1., -1.), m = s(1., -1.);
	vec3 o;
	if (uFirst > .5) {
		o = soft((j + k + l + m) * .25) * .5 + (soft((a + b + d + e) * .25) + soft((b + c + e + f) * .25) + soft((d + e + g + h) * .25) + soft((e + f + h + i) * .25)) * .125;
		float top = max(o.r, max(o.g, o.b));
		o *= smoothstep(.75, 2.1, top);
	} else o = e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + k + l + m) * .125;
	gl_FragColor = vec4(min(o, vec3(24.)), 1.);
}`;
const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uMix;
vec3 s(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uPx * 1.2).rgb; }
void main() {
	vec3 o = s(0., 0.) * 4. + (s(-1., 0.) + s(1., 0.) + s(0., 1.) + s(0., -1.)) * 2. + s(-1., 1.) + s(1., 1.) + s(-1., -1.) + s(1., -1.);
	gl_FragColor = vec4(o / 16. * uMix, 1.);
}`;
const LAST = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap, tBloom; uniform float uExposure, uBloom, uSplit, uAspect, uTick, uWarm;
uniform vec3 uShade;
uniform vec4 uRing; // Centre, radius, strength of a shock in the air.
vec3 aces(vec3 v) {
	v = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * v;
	v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081);
	return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * v, 0., 1.);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTick) * 43758.5453); }
void main() {
	vec2 uv = vUv, c = uv - .5;
	vec2 d = (uv - uRing.xy) * vec2(uAspect, 1.);
	float r = length(d);
	uv -= d / max(r, .001) * uRing.w * smoothstep(.04, .22, uRing.z) * exp(-pow((r - uRing.z) * 20., 2.));
	vec2 split = c * dot(c, c) * uSplit;
	vec3 col = vec3(texture2D(tMap, uv + split).r, texture2D(tMap, uv).g, texture2D(tMap, uv - split).b);
	col += texture2D(tBloom, uv).rgb * uBloom;
	col *= uExposure;
#ifndef CUT
	col *= mix(1., .34, smoothstep(.28, .92, length(c * vec2(mix(1., uAspect, .35), 1.))));
#endif
	col = aces(col * 1.05);
	// Shadows lean the way of the place: blue in the forge.
	float l = dot(col, vec3(.2126, .7152, .0722));
	col = mix(col, col * uShade, (1. - smoothstep(0., .35, l)) * (1. - uWarm));
	col = pow(col, vec3(1. / 2.2));
#ifndef CUT
	col += (hash(vUv * 917.) - .5) * .022;
#endif
#ifdef CUT
	// Cut out, with its own light round it: what glows covers a little too.
	float there = texture2D(tMap, uv).a;
	gl_FragColor = vec4(col, max(there, min(1., max(col.r, max(col.g, col.b)))));
#else
	gl_FragColor = vec4(col, 1.);
#endif
}`;

export class Post {
	readonly scene: THREE.WebGLRenderTarget;
	private mips: THREE.WebGLRenderTarget[] = [];
	private quad: THREE.Mesh;
	private stage = new THREE.Scene();
	private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	private down: THREE.ShaderMaterial;
	private up: THREE.ShaderMaterial;
	private last: THREE.ShaderMaterial;
	readonly u = {
		tMap: { value: null as THREE.Texture | null }, tBloom: { value: null as THREE.Texture | null },
		uExposure: { value: 1 }, uBloom: { value: 0.16 }, uSplit: { value: 0.02 }, uAspect: { value: 1 }, uTick: { value: 0 }, uWarm: { value: 0 }, uShade: { value: new THREE.Vector3(0.93, 0.99, 1.1) }, uRing: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
	};
	bloom = true;
	private shrink = 2;

	// `cut`: with nothing behind what is in it, to be laid on something else.
	constructor(samples: number, cut = false) {
		const type = THREE.HalfFloatType;
		this.scene = new THREE.WebGLRenderTarget(4, 4, { type, samples });
		for (let i = 0; i < 5; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false }));
		const made = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) =>
			new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, blending, depthTest: false, depthWrite: false, toneMapped: false });
		this.down = made(DOWN, { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
		this.up = made(UP, { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uMix: { value: 1 } }, THREE.AdditiveBlending);
		this.last = made(LAST, this.u);
		if (cut) this.last.defines = { CUT: 1 };
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
		this.quad = new THREE.Mesh(geo, this.last);
		this.quad.frustumCulled = false;
		this.stage.add(this.quad);
	}

	size(w: number, h: number, shrink = this.shrink): void {
		this.shrink = shrink;
		this.scene.setSize(w, h);
		this.u.uAspect.value = w / h;
		let k = shrink;
		for (const m of this.mips) {
			m.setSize(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k)));
			k *= 2;
		}
	}

	private pass(renderer: THREE.WebGLRenderer, mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
		this.quad.material = mat;
		renderer.setRenderTarget(to);
		renderer.render(this.stage, this.cam);
	}

	run(renderer: THREE.WebGLRenderer): void {
		const { mips, down, up } = this;
		const auto = renderer.autoClear;
		renderer.autoClear = false;
		if (this.bloom) {
			let from = this.scene;
			mips.forEach((m, i) => {
				down.uniforms.tMap!.value = from.texture;
				down.uniforms.uPx!.value.set(1 / from.width, 1 / from.height);
				down.uniforms.uFirst!.value = i === 0 ? 1 : 0;
				this.pass(renderer, down, m);
				from = m;
			});
			for (let i = mips.length - 1; i > 0; i--) {
				up.uniforms.tMap!.value = mips[i]!.texture;
				up.uniforms.uPx!.value.set(1 / mips[i]!.width, 1 / mips[i]!.height);
				up.uniforms.uMix!.value = 0.9;
				this.pass(renderer, up, mips[i - 1]!);
			}
		}
		this.u.tMap.value = this.scene.texture;
		this.u.tBloom.value = mips[0]!.texture;
		const strength = this.u.uBloom.value;
		if (!this.bloom) this.u.uBloom.value = 0;
		this.pass(renderer, this.last, null);
		this.u.uBloom.value = strength;
		renderer.autoClear = auto;
	}

	dispose(): void {
		for (const t of [this.scene, ...this.mips, this.down, this.up, this.last, this.quad.geometry]) t.dispose();
	}
}
