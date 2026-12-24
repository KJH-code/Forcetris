import { type Geometry, RenderTexture, type WebGLRenderer } from 'pixi.js';
import { COLORS, NOISE } from './glsl';
import { makeQuad, place, type Quad } from './quad';

// Two passes. The slow one works out temperature and relief at half size; the
// quick one turns them into colour at full size, so the edges of the crust
// stay sharp although the noise behind them was drawn small.
const FIELD = `#version 300 es
in vec2 vUV;
out vec4 finalColor;
uniform vec2 uSize;
uniform float uTime;
uniform vec4 uScene; // home map plate battle, how much of each.
uniform vec3 uPointer;
uniform float uHeat;
uniform float uOver;
${NOISE}
vec2 home(vec2 uv, vec2 p) {
	float t = uTime;
	vec2 drift = vec2(t * 0.050, -t * 0.022);
	vec2 s = p * 0.92 + drift;
	vec2 q = vec2(fbm3(s + vec2(0.0, t * 0.045)), fbm3(s + vec2(5.2, 1.3 - t * 0.035)));
	vec2 r = vec2(fbm3(s + 2.3 * q + vec2(1.7, 9.2 + t * 0.06)), fbm3(s + 2.3 * q + vec2(8.3 - t * 0.05, 2.8)));
	float v = fbm4(s * 1.15 + 2.6 * r);
	float vein = 1.0 - abs(2.0 * fbm3(s * 1.7 + 3.4 * r + 4.0) - 1.0);

	vec2 to = (uv - uPointer.xy) * uSize / min(uSize.x, uSize.y);
	float finger = uPointer.z * exp(-dot(to, to) * 14.0);

	// The left is kept open and even: that is where the big black letters sit.
	float calm = smoothstep(0.80, 0.42, uv.x);
	// Bright threads pulled along the flow: melt is thick, it stretches.
	float thread = pow(vein, 7.0);
	float fold = smoothstep(0.42, 0.60, v) * 0.10 - 0.05;
	float body = 0.570 + 0.85 * (v - 0.47) + 0.30 * thread + 0.20 * (r.x - 0.5) + fold;
	float even = 0.618 + 0.55 * (v - 0.47) + 0.22 * thread + 0.10 * (r.x - 0.5) + fold;
	float temp = mix(body, even, calm) + 0.22 * finger;

	// Crust: plates that shrink to nothing where it is too hot to set.
	vec3 plate = plates(s * 1.55 + 1.5 * (r - 0.5) + 0.5 * (q - 0.5));
	float cover = smoothstep(0.38, 1.02, uv.x + 0.30 * (fbm3(p * 0.7 - drift + 3.0) - 0.5));
	cover = max(cover, 0.75 * smoothstep(0.86, 1.06, uv.y + 0.16 * (q.x - 0.5)) * smoothstep(-0.1, 0.5, uv.x));
	float open = mix(0.62, 0.035, cover) + 0.10 * (hash1(plate.yz) - 0.4) + 0.5 * finger;
	float edge = plate.x - open + 0.05 * (v - 0.5);
	float crust = smoothstep(-0.012, 0.012, edge);
	vec2 rock = s * 6.0 + 2.2 * r;
	float relief = fbm4(rock);
	float lit = 0.30 + 2.6 * (relief - fbm4(rock + vec2(0.13, 0.2))) + 0.22 * hash1(plate.yz + 3.0);
	lit += 0.35 * smoothstep(0.075, 0.03, edge) * smoothstep(0.0, 0.03, edge);
	float skin = 0.50 * exp(-max(edge, 0.0) * 26.0) + 0.20 * smoothstep(0.62, 0.8, relief) * smoothstep(0.25, 0.0, edge);
	// Melt pressed against a plate runs hotter: the crust reads as floating.
	temp += 0.16 * exp(-max(-edge, 0.0) * 16.0) * (1.0 - crust) * (1.0 - calm * 0.6);
	return vec2(mix(temp, skin, crust), clamp(lit, 0.0, 1.0) * crust);
}
vec2 cold(vec2 uv, vec2 p) {
	// Splits run straight and break off sharply; only their edge is ragged.
	vec2 bend = vec2(vnoise(p * 1.1 + 2.0), vnoise(p * 1.1 + 9.0)) - 0.5;
	bend += 0.34 * (vec2(fbm3(p * 5.0), fbm3(p * 5.0 + 5.0)) - 0.5);
	vec3 big = plates(p * 0.86 + bend * 0.42);
	vec3 fine = plates(p * 2.9 + bend * 0.7 + 7.0);
	float where = fbm3(p * 0.55 + 13.0);
	float pulse = 0.5 + 0.5 * sin(uTime * 0.9 - where * 15.0 + p.y);
	float width = 0.007 + 0.040 * smoothstep(0.42, 0.75, where) * vnoise(p * 2.3 + 4.0);
	float alive = smoothstep(0.34, 0.62, where + 0.10 * pulse);
	float t = smoothstep(width, width * 0.25, big.x) * alive * (0.30 + 0.32 * pulse);
	t += 0.17 * exp(-big.x * 17.0) * alive * (0.45 + 0.55 * pulse);
	float hair = smoothstep(0.030, 0.006, fine.x) * smoothstep(0.52, 0.72, where) * smoothstep(0.34, 0.0, big.x);
	t += hair * (0.14 + 0.18 * pulse);
	float rough = fbm4(p * 6.5);
	float tilt = dot(hash2(big.yz) - 0.5, vec2(0.5, -0.9)) + 0.45 * dot(hash2(fine.yz) - 0.5, vec2(0.5, -0.9));
	float lit = 0.17 + 0.22 * tilt + 2.1 * (rough - fbm4(p * 6.5 + vec2(0.12, 0.2)));
	lit += 0.30 * smoothstep(0.018, 0.006, abs(big.x - width - 0.022)) * (0.55 + tilt);
	lit *= smoothstep(0.0, width + 0.012, big.x) * (0.55 + 0.45 * smoothstep(0.0, 0.035, fine.x));
	return vec2(t, clamp(lit, 0.0, 1.0) * mix(1.0, 0.55, smoothstep(0.3, 0.9, length(uv - 0.5))));
}
vec2 hearth(vec2 uv, vec2 p) {
	float up = 1.0 - uv.y;
	// A forged plate: every hammer blow left its own small facet.
	vec3 dent = plates(p * 3.1 + 0.5 * vnoise(p * 1.7));
	vec2 face = hash2(dent.yz) - 0.5;
	float glow = exp(-up * 2.6);
	float lit = 0.13 + 0.12 * dot(face, vec2(0.4, -0.9)) + 0.05 * smoothstep(0.05, 0.0, dent.x);
	lit += 0.9 * (fbm4(p * 8.0) - fbm4(p * 8.0 + vec2(0.12, 0.2))) * (0.35 + glow);
	lit += glow * (0.24 + 0.5 * max(0.0, face.y));
	// The bed: heaped coals, black on top, white in the gaps.
	float heap = 0.17 + 0.085 * (fbm3(vec2(p.x * 1.1, 2.0)) - 0.5) + 0.03 * vnoise(vec2(p.x * 6.0, 8.0));
	vec2 c = vec2(p.x * 3.6, p.y * 4.4);
	vec3 coal = plates(c + 0.35 * vnoise(c * 1.6));
	float deep = clamp((heap - up) / heap, 0.0, 1.0);
	float breath = 0.6 + 0.4 * sin(uTime * 1.1 + hash1(coal.yz) * 6.28);
	float draft = fbm3(c * 0.8 + vec2(0.0, uTime * 0.12));
	float gap = exp(-coal.x * (26.0 - 17.0 * deep) * (1.5 - draft));
	float bed = gap * (0.25 + 0.75 * smoothstep(0.30, 0.66, draft + 0.18 * deep));
	bed += 0.42 * deep * breath * hash1(coal.yz + 1.0) * smoothstep(0.35, 0.7, draft + 0.2 * vnoise(c * 5.0));
	float in_ = smoothstep(0.0, 0.012, heap - up + 0.045 * min(coal.x, 0.3) - 0.01);
	float lick = fbm4(vec2(p.x * 3.4, p.y * 1.7 + uTime * 0.9) + 1.1 * vnoise(p * 1.6 + vec2(0.0, uTime * 0.5)));
	float f = (heap + 0.09 - up) * 3.4 + (lick - 0.53) * 1.9;
	float tongue = smoothstep(0.0, 0.10, f) * (0.12 + 0.62 * f + 0.9 * (lick - 0.45));
	float t = mix(max(tongue, 0.15 * exp(-(up - heap) * 7.0)), bed, in_);
	return vec2(t, lit * (1.0 - in_) + in_ * (0.16 + 0.35 * smoothstep(0.05, 0.3, coal.x) * (1.0 - deep)));
}
vec2 fight(vec2 uv, vec2 p) {
	float up = (1.0 - uv.y);
	float speed = uTime * (0.8 + 0.9 * uHeat + 0.6 * uOver);
	vec2 rise = vec2(p.x * 2.1, p.y * 1.05 + speed);
	float warp = fbm3(rise * vec2(0.8, 0.7) + 4.0);
	float n = fbm4(rise + vec2(1.9 * warp, 1.1 * warp));
	float rope = 1.0 - abs(2.0 * fbm3(rise * vec2(1.9, 0.9) + vec2(2.6 * warp, speed * 0.6)) - 1.0);
	// A flame has an edge. Everything under it is hot, nothing above it is.
	float level = 0.06 + uHeat * 0.50 * (1.0 - 0.25 * uOver);
	float f = (level - up) * 1.7 + (n - 0.5) * (0.5 + 1.5 * uHeat) + (rope - 0.72) * 0.55;
	float t = smoothstep(0.0, 0.09, f) * (0.17 + (0.42 + 0.22 * uHeat) * f + 0.20 * pow(rope, 5.0) * uHeat);
	t += 0.10 * uHeat * exp(-max(-f, 0.0) * 4.0) * (1.0 - smoothstep(0.0, 0.09, f));
	// The coals at the foot are never quite out.
	float bed = vnoise(vec2(p.x * 4.0, uTime * 0.22)) * 0.6 + 0.4 * vnoise(vec2(p.x * 11.0, uTime * 0.4 + 3.0));
	t = max(t, smoothstep(0.09 * bed, -0.02, up) * (0.10 + 0.75 * n * bed + 0.25 * uHeat));
	vec2 edge = min(uv, 1.0 - uv) * uSize / min(uSize.x, uSize.y);
	float side = min(edge.x, edge.y);
	float e = (0.17 - side) * 2.8 + (n - 0.5) * 1.5 + (rope - 0.72) * 0.6;
	t = max(t, uOver * smoothstep(0.0, 0.09, e) * (0.30 + 0.62 * e + 0.25 * pow(rope, 5.0)));
	vec2 slab = p * vec2(0.62, 0.62) + vec2(0.31, 0.12);
	vec2 cell = floor(slab), q = fract(slab);
	float seam = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
	float lit = 0.10 + 0.10 * hash1(cell) + 0.32 * (fbm3(p * 5.0) - vnoise(p * 5.0 + 0.3));
	lit *= 0.55 + 0.45 * smoothstep(0.0, 0.010, seam);
	lit += 0.07 * smoothstep(0.010, 0.004, abs(min(q.y, q.x) - 0.016));
	lit *= 0.5 + (0.8 + 1.6 * uHeat) * exp(-up * 2.2);
	return vec2(t, clamp(lit, 0.0, 1.0));
}
void main() {
	vec2 p = (vUV - 0.5) * uSize / min(uSize.x, uSize.y) * 2.3;
	vec2 sum = vec2(0.0);
	if (uScene.x > 0.004) sum += uScene.x * home(vUV, p);
	if (uScene.y > 0.004) sum += uScene.y * cold(vUV, p);
	if (uScene.z > 0.004) sum += uScene.z * hearth(vUV, p);
	if (uScene.w > 0.004) sum += uScene.w * fight(vUV, p);
	// Eight bits are not enough for a slow dark slope; noise hides the steps.
	sum += (hash1(gl_FragCoord.xy) - 0.5) / 255.0;
	finalColor = vec4(clamp(sum, 0.0, 1.0), 0.0, 1.0);
}
`;

const COLOR = `#version 300 es
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uField;
uniform vec2 uSize;
uniform vec4 uScene;
uniform float uTime;
uniform float uHeat;
uniform float uFlip;
uniform float uDark;
uniform vec4 uWave; // x y in uv, radius, strength.
uniform vec4 uBlaze; // x y in uv, reach, strength.
${COLORS}
${NOISE}
void main() {
	float unit = min(uSize.x, uSize.y);
	vec2 away = (vUV - uWave.xy) * uSize / unit;
	float r = length(away);
	float band = exp(-pow((r - uWave.z) * 7.0, 2.0)) * uWave.w;
	vec2 uv = vUV - away / max(r, 0.001) * band * 0.055;
	vec2 field = texture(uField, uv).rg;
	float grain = hash1(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5;

	float t = field.r + band * 0.32;
	vec2 near = (vUV - uBlaze.xy) * uSize / unit;
	float blaze = exp(-dot(near, near) / max(uBlaze.z, 0.001)) * uBlaze.w;
	t += min(blaze, 1.0) * 0.12 * field.r;

	// The fine tooth of the metal is drawn here, at full size: the field
	// behind it is too small to hold anything this sharp.
	vec2 tooth = vUV * uSize * 0.23;
	float pit = vnoise(tooth) + 0.6 * vnoise(tooth * 2.3) - vnoise(tooth + vec2(0.35, 0.5)) - 0.6 * vnoise(tooth * 2.3 + vec2(0.35, 0.5));
	float g = clamp(field.g * (1.0 + 0.75 * pit), 0.0, 1.0);
	vec3 iron = mix(SOOT9 * 0.75, SOOT6 * 1.15, g);
	iron = mix(iron, ASH5, smoothstep(0.55, 1.0, g) * 0.40);
	iron += (EMBER * (0.05 + uHeat * uScene.w * 0.30) + ramp(0.55) * blaze * 0.6) * field.g;
	vec3 hot = ramp(t);
	vec3 col = iron * (1.0 - smoothstep(0.04, 0.5, t)) + hot;
	col *= 1.0 + grain * 0.045;

	float edge = length((vUV - 0.5) * vec2(1.0, 0.9));
	col *= 1.0 - (1.0 - uScene.x) * 0.55 * smoothstep(0.35, 0.8, edge) * (1.0 - smoothstep(0.3, 0.7, t));
	col *= 1.0 - uDark * 0.75;

	if (uFlip > 0.001) {
		// White heat with the soot driven out of it in lines from the middle.
		float a = atan(near.y, near.x);
		float reach = length(near);
		float ray = vnoise(vec2(a * 26.0, floor(uTime * 24.0))) * 0.6 + vnoise(vec2(a * 71.0, 3.0)) * 0.4;
		float line = smoothstep(0.56, 0.66, ray) * smoothstep(0.42, 1.05, reach + 0.3 * ray);
		vec3 white = mix(WHITEHOT, STRAW, smoothstep(0.35, 1.3, reach));
		white = mix(white, FLAME, 0.75 * line);
		white = mix(white, SOOT9, line * smoothstep(0.62, 0.72, ray));
		col = mix(col, white, uFlip);
	}
	finalColor = vec4(col + grain * 0.008, 1.0);
}
`;

export interface BackgroundUniforms {
	uSize: Float32Array;
	uTime: number;
	uScene: Float32Array;
	uPointer: Float32Array;
	uHeat: number;
	uOver: number;
	uFlip: number;
	uDark: number;
	uWave: Float32Array;
	uBlaze: Float32Array;
}

export class Background {
	readonly quad: Quad;
	readonly u: BackgroundUniforms;
	private readonly field: Quad;
	private readonly target: RenderTexture;

	constructor(square: Geometry) {
		const vec = (n: 2 | 3 | 4) => ({ value: new Float32Array(n), type: `vec${n}<f32>` as 'vec2<f32>' });
		const f = () => ({ value: 0, type: 'f32' as const });
		this.target = RenderTexture.create({ width: 16, height: 16, scaleMode: 'linear', autoGarbageCollect: false });
		this.field = makeQuad(square, 'heat-field', FIELD, {
			uSize: vec(2), uTime: f(), uScene: vec(4), uPointer: vec(3), uHeat: f(), uOver: f(),
			uFlip: f(), uDark: f(), uWave: vec(4), uBlaze: vec(4),
		});
		const group = this.field.shader!.resources.u;
		this.u = group.uniforms as BackgroundUniforms;
		this.quad = makeQuad(square, 'heat-color', COLOR, group, { uField: this.target.source });
	}

	resize(width: number, height: number, scale: number): void {
		const w = Math.max(8, Math.round(width * scale));
		const h = Math.max(8, Math.round(height * scale));
		if (this.target.width !== w || this.target.height !== h) this.target.resize(w, h);
		place(this.field, 0, 0, w, h);
		place(this.quad, 0, 0, width, height);
		this.u.uSize[0] = width;
		this.u.uSize[1] = height;
	}

	update(renderer: WebGLRenderer): void {
		renderer.render({ container: this.field, target: this.target, clear: false });
	}

	destroy(): void {
		this.field.shader?.destroy();
		this.quad.shader?.destroy();
		this.field.destroy();
		this.quad.destroy();
		this.target.destroy(true);
	}
}
