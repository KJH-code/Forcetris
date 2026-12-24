import { FORMS, HEAT } from './palette';

const channel = (hex: number, shift: number) => (((hex >> shift) & 255) / 255).toFixed(4);
const vec3 = (hex: number) => `vec3(${channel(hex, 16)}, ${channel(hex, 8)}, ${channel(hex, 0)})`;

// Built from the palette so a shader can never drift away from the tokens.
export const COLORS = `
const vec3 WHITEHOT = ${vec3(HEAT.whiteHot)};
const vec3 STRAW = ${vec3(HEAT.straw)};
const vec3 FLAME = ${vec3(HEAT.flame)};
const vec3 EMBER = ${vec3(HEAT.ember)};
const vec3 BLOOD = ${vec3(HEAT.blood)};
const vec3 SOOT6 = ${vec3(HEAT.soot600)};
const vec3 SOOT7 = ${vec3(HEAT.soot700)};
const vec3 SOOT8 = ${vec3(HEAT.soot800)};
const vec3 SOOT9 = ${vec3(HEAT.soot900)};
const vec3 ASH3 = ${vec3(HEAT.ash300)};
const vec3 ASH5 = ${vec3(HEAT.ash500)};
const vec3 QUENCH = ${vec3(HEAT.quench)};
const vec3 FROST = ${vec3(HEAT.frost)};
const vec3 ALARM = ${vec3(HEAT.alarm)};
vec3 formColor(int f) {
${FORMS.map((hex, at) => `	if (f == ${at}) return ${vec3(hex)};`).join('\n')}
	return ASH5;
}
// Black body, in the game's own colours. Everything hot goes through here.
vec3 ramp(float t) {
	t = clamp(t, 0.0, 1.0);
	vec3 c = BLOOD * 0.55 * smoothstep(0.0, 0.24, t);
	c = mix(c, EMBER, smoothstep(0.18, 0.46, t));
	c = mix(c, FLAME, smoothstep(0.44, 0.68, t));
	c = mix(c, STRAW, smoothstep(0.64, 0.85, t));
	return mix(c, WHITEHOT, smoothstep(0.84, 1.0, t));
}
`;

export const NOISE = `
float hash1(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
vec2 hash2(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.xx + q.yz) * q.zy);
}
float vnoise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	return mix(
		mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x),
		mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Straight runs between corners: how brittle things break.
float jag(float x, float seed) {
	float i = floor(x);
	return mix(hash1(vec2(i, seed)), hash1(vec2(i + 1.0, seed)), x - i);
}
const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);
float fbm3(vec2 p) {
	float v = 0.5 * vnoise(p);
	p = TURN * p;
	v += 0.25 * vnoise(p);
	p = TURN * p;
	return (v + 0.125 * vnoise(p)) / 0.875;
}
float fbm4(vec2 p) {
	float v = 0.5 * vnoise(p);
	p = TURN * p;
	v += 0.25 * vnoise(p);
	p = TURN * p;
	v += 0.125 * vnoise(p);
	p = TURN * p;
	return (v + 0.0625 * vnoise(p)) / 0.9375;
}
// x: distance to the nearest plate edge, yz: the plate's own cell.
vec3 plates(vec2 x) {
	vec2 n = floor(x), f = fract(x);
	vec2 mg = vec2(0.0), mr = vec2(0.0);
	float md = 8.0;
	for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
		vec2 g = vec2(float(i), float(j));
		vec2 r = g + 0.12 + 0.76 * hash2(n + g) - f;
		float d = dot(r, r);
		if (d < md) { md = d; mr = r; mg = g; }
	}
	md = 8.0;
	for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
		vec2 g = mg + vec2(float(i), float(j));
		vec2 r = g + 0.12 + 0.76 * hash2(n + g) - f;
		vec2 away = r - mr;
		if (dot(away, away) > 0.0001) md = min(md, dot(0.5 * (mr + r), normalize(away)));
	}
	return vec3(md, n + mg);
}
`;

// Every stage mesh is the unit square stretched over its place.
export const QUAD_VERTEX = `#version 300 es
in vec2 aPosition;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
	vUV = aPosition;
	mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}
`;
