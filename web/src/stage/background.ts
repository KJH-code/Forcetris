import type { Geometry } from 'pixi.js';
import { COLORS } from './glsl';
import { makeQuad, place, type Quad } from './quad';

// The two grounds that are endless rather than built: melt and cold plate.
// Both come out of straight-sided maths, so every contour is a cut line.
const FRAGMENT = `#version 300 es
in vec2 vUV;
out vec4 finalColor;
uniform vec2 uSize;
uniform float uTime;
uniform float uMelt; // 1 the melt, 0 the cold plate.
uniform float uPlace; // Whose chapter the cold plate is in.
uniform float uPad; // How wide the margin round the page's own ink is.
uniform vec3 uPointer;
${COLORS}
vec2 hash2(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.xx + q.yz) * q.zy);
}
// Heights on a triangle grid, joined by flat faces: its contours are made of
// straight runs and corners. Each post bobs on its own, so the faces tip.
float post(vec2 i) {
	vec2 h = hash2(i);
	return 0.5 + 0.5 * sin(6.2832 * h.x + uTime * (0.35 + 0.5 * h.y));
}
float facets(vec2 p) {
	vec2 s = p + (p.x + p.y) * 0.3660254;
	vec2 i = floor(s), f = s - i;
	float a = post(i), d = post(i + 1.0);
	return f.x > f.y
		? a + (post(i + vec2(1.0, 0.0)) - a) * f.x + (d - post(i + vec2(1.0, 0.0))) * f.y
		: a + (post(i + vec2(0.0, 1.0)) - a) * f.y + (d - post(i + vec2(0.0, 1.0))) * f.x;
}
float cut(float v, float at) {
	float w = fwidth(v) * 0.75 + 1e-5;
	return smoothstep(at - w, at + w, v);
}
vec3 melt(vec2 px) {
	float unit = min(uSize.x, uSize.y);
	vec2 p = px / unit * 3.1;
	// Pulled out along the way it runs.
	p = vec2(p.x * 0.72 + p.y * 0.30, p.y * 1.35 - p.x * 0.42) + vec2(uTime * 0.11, -uTime * 0.045);
	vec2 bend = vec2(facets(p * 0.55 + 7.0), facets(p * 0.55 + 23.0)) - 0.5;
	float v = 0.74 * facets(p + bend * 1.7) + 0.26 * facets(p * 2.3 - bend * 1.3 + 11.0);
	vec2 to = abs(px - uPointer.xy * uSize) / unit;
	v += uPointer.z * 0.26 * max(0.0, 1.0 - (to.x + to.y) * 3.2);

	vec3 c = FLAME;
	c = mix(c, STRAW, cut(v, 0.53));
	c = mix(c, WHITEHOT, cut(v, 0.71));
	// Only the rim of the pool has set. Inside the margin it is all bright:
	// black letters stand there.
	vec2 e = min(px, uSize - px);
	float rim = min(e.x, e.y) / uPad - 0.95 * facets(px / uPad * 0.42 + 31.0);
	c = mix(EMBER, c, cut(rim, 0.05));
	c = mix(BLOOD, c, cut(rim, -0.14));
	c = mix(SOOT9, c, cut(rim, -0.32));
	return c;
}
vec3 sheet(vec2 px) {
	vec2 x = px / min(uSize.x, uSize.y) * 2.5;
	vec2 n = floor(x), f = fract(x);
	vec2 mg = vec2(0.0), mr = vec2(0.0), ng = vec2(0.0);
	float md = 8.0;
	for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
		vec2 g = vec2(float(i), float(j));
		vec2 r = g + 0.08 + 0.84 * hash2(n + g) - f;
		float d = dot(r, r);
		if (d < md) { md = d; mr = r; mg = g; }
	}
	md = 8.0;
	for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
		vec2 g = mg + vec2(float(i), float(j));
		vec2 r = g + 0.08 + 0.84 * hash2(n + g) - f;
		vec2 away = r - mr;
		if (dot(away, away) < 0.0001) continue;
		float d = dot(0.5 * (mr + r), normalize(away));
		if (d < md) { md = d; ng = g; }
	}
	vec2 mine = n + mg, other = n + ng;
	float w = fwidth(x.x) * 0.75;
	vec2 h = hash2(mine);
	// Three tones at most, and all of them under the road drawn on top.
	vec3 cold = mix(SOOT8, QUENCH, 0.10), warm = mix(SOOT8, FLAME, 0.13);
	vec3 face = uPlace == 1.0 ? cold : uPlace == 3.0 ? warm : SOOT8;
	vec3 c = h.x < 0.36 ? SOOT9 : h.x < 0.76 ? mix(SOOT9, face, 0.6) : face;
	// The lit shoulder of the plate, on the side away from its neighbour.
	vec2 side = other - mine;
	float up = step(0.2, dot(side, vec2(-0.5, -0.9)));
	c = mix(c, mix(face, SOOT7, 0.55), up * (1.0 - smoothstep(0.075 - w, 0.075 + w, md)));
	// Which seams are open is a property of the pair, so both sides agree.
	float pair = fract(dot(hash2(mine) + hash2(other), vec2(3.17, 5.71)));
	float open = step(pair, 0.30);
	float beat = step(0.5, fract(uTime * 0.23 + pair * 9.0));
	vec3 low = uPlace == 1.0 ? mix(SOOT9, QUENCH, 0.45) : uPlace == 3.0 ? FLAME : BLOOD;
	vec3 high = uPlace == 1.0 ? QUENCH : uPlace == 3.0 ? WHITEHOT : EMBER;
	vec3 seam = mix(SOOT9, mix(low, high, beat), open);
	float wide = mix(0.016, 0.022, open);
	return mix(seam, c, smoothstep(wide - w, wide + w, md));
}
void main() {
	vec2 px = vUV * uSize;
	finalColor = vec4(uMelt > 0.5 ? melt(px) : sheet(px), 1.0);
}
`;

export interface BackgroundUniforms {
	uSize: Float32Array;
	uTime: number;
	uMelt: number;
	uPlace: number;
	uPad: number;
	uPointer: Float32Array;
}

export class Background {
	readonly quad: Quad;
	readonly u: BackgroundUniforms;

	constructor(square: Geometry) {
		const f = () => ({ value: 0, type: 'f32' as const });
		this.quad = makeQuad(square, 'ground', FRAGMENT, {
			uSize: { value: new Float32Array(2), type: 'vec2<f32>' },
			uTime: f(),
			uMelt: f(),
			uPlace: f(),
			uPad: f(),
			uPointer: { value: new Float32Array(3), type: 'vec3<f32>' },
		});
		this.u = this.quad.shader!.resources.u.uniforms as BackgroundUniforms;
	}

	resize(width: number, height: number): void {
		place(this.quad, 0, 0, width, height);
		this.u.uSize[0] = width;
		this.u.uSize[1] = height;
		// Home's own padding: 12px on a phone, 28px on a desk.
		this.u.uPad = width > height ? 25 : 11;
	}

	destroy(): void {
		this.quad.shader?.destroy();
		this.quad.destroy();
	}
}
