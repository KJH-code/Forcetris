import type { Geometry } from 'pixi.js';
import { COLORS, NOISE } from './glsl';
import { makeQuad, place, type Quad } from './quad';
import type { Rect } from './types';

// A hole milled out of a block of iron. There is no outline anywhere: the
// wall has thickness, the lip catches light and the inside is in shadow.
const FRAGMENT = `#version 300 es
in vec2 vUV;
out vec4 finalColor;
uniform vec4 uBox; // The hole inside the quad, in px: x y w h.
uniform vec2 uSize;
uniform float uCell;
uniform float uPx;
uniform float uTime;
uniform float uOpen; // 1 for a board (no lid, a grid), 0 for a closed slot.
uniform float uStack;
uniform float uDanger;
uniform float uGauge;
uniform float uHeat;
uniform float uSealed;
uniform float uCold;
uniform float uHeavy;
uniform float uDim;
uniform float uAlarm;
uniform float uInvert;
uniform vec4 uLamp;
uniform vec4 uFlash;
${COLORS}
${NOISE}
void main() {
	vec2 p = vUV * uSize - uBox.xy;
	vec2 b = uBox.zw;
	vec2 c = p / uCell;
	vec2 g = b / uCell;
	float aa = 1.0 / uPx;
	float wall = uCell * mix(0.30, 0.46, uOpen);
	float base = uCell * mix(0.30, 0.72, uOpen);
	float lid = uOpen > 0.5 ? 0.0 : wall;
	// How far outside the hole this pixel is, per side.
	float ox = max(-p.x, p.x - b.x);
	float oy = p.y > b.y * 0.5 ? p.y - b.y : -p.y;
	bool inside = ox < 0.0 && p.y < b.y && (p.y > 0.0 || uOpen > 0.5);

	float grit = hash1(floor(p * 0.9));
	float dent = vnoise(p / uCell * 2.1 + vec2(0.15, 0.22)) - vnoise(p / uCell * 2.1);

	if (inside) {
		vec3 col = mix(SOOT9 * 0.55, SOOT9 * 1.25, smoothstep(0.0, 1.0, p.y / b.y));
		col += SOOT8 * dent * 0.55;
		// The rim throws its shadow down and to the right.
		float shade = max(exp(-p.x / (uCell * 0.55)), uOpen > 0.5 ? 0.0 : exp(-p.y / (uCell * 0.4)));
		shade = max(shade, 0.55 * exp(-(b.x - p.x) / (uCell * 0.3)));
		col *= 1.0 - 0.85 * shade;
		if (uOpen > 0.5) {
			vec2 l = abs(fract(c + 0.5) - 0.5) * uCell;
			float cross_ = (1.0 - smoothstep(0.0, aa * 1.2, min(l.x, l.y))) * smoothstep(uCell * 0.13, uCell * 0.06, max(l.x, l.y));
			col += SOOT6 * (cross_ * 0.75 + 0.10 * (1.0 - smoothstep(0.0, aa * 1.2, l.x)));

			int column = int(clamp(floor(c.x), 0.0, 9.0));
			if (((int(uSealed + 0.5) >> column) & 1) == 1) {
				// A shutter, bolted over the column.
				vec2 f = vec2(fract(c.x), fract(c.y * 0.5));
				float slat = fract(c.y * 2.0 + (f.x < 0.5 ? f.x : 1.0 - f.x) * 1.1);
				vec3 iron = mix(SOOT7, SOOT6 * 1.25, smoothstep(0.0, 0.9, slat)) * (0.9 + dent);
				iron *= smoothstep(0.0, 0.1, f.x) * smoothstep(1.0, 0.9, f.x);
				float bolt = length((f - vec2(0.5, 0.5)) * vec2(1.0, 2.0));
				iron = mix(iron, ASH5 * (0.55 + 0.6 * (0.5 - f.y) * 4.0), smoothstep(0.17, 0.14, bolt));
				iron += ALARM * 0.32 * smoothstep(0.86, 1.0, slat) * (0.7 + 0.3 * sin(uTime * 3.0));
				col = mix(col, iron, 0.94);
			}
			if (uHeavy > 0.01) {
				float fall = vnoise(vec2(c.x * 3.0, c.y * 0.28 - uTime * 5.0));
				col += SOOT6 * smoothstep(0.62, 0.95, fall) * 0.9 * uHeavy;
				col *= 1.0 - 0.35 * uHeavy * (1.0 - p.y / b.y);
			}
			if (uCold > 0.01) {
				float creep = fbm3(c * 1.3) * 1.5 + 0.2;
				float side = min(min(c.x, g.x - c.x), g.y - c.y);
				float rime = smoothstep(creep, creep - 0.5, side);
				float needle = smoothstep(0.09, 0.0, abs(vnoise(c * vec2(5.0, 9.0)) - 0.5)) + 0.5 * vnoise(c * 14.0);
				col += mix(QUENCH * 0.16, FROST * 0.55, 0.7 * needle * rime) * rime * uCold * 0.62;
			}
		}
		vec2 toLamp = c - (uLamp.xy - vec2(0.0, 2.0 * uOpen));
		float near = exp(-dot(toLamp, toLamp) / 7.0);
		col += ramp(0.42) * near * uLamp.w * (0.10 + 0.35 * abs(dent));
		vec2 toFlash = c - (uFlash.xy - vec2(0.0, 2.0 * uOpen));
		col += ramp(0.5) * max(0.0, 1.0 - length(toFlash) / uFlash.z) * uFlash.w * 0.28;
		// Heat soaks through the floor.
		col += ramp(0.36) * exp(-(b.y - p.y) / (uCell * 1.5)) * uHeat * 0.55;
		// A blow is coming: the rim of the hole pulses, never its middle.
		float rim = min(min(p.x, b.x - p.x), b.y - p.y) / uCell;
		col += ALARM * exp(-max(rim, 0.0) * 1.7) * uAlarm * 0.7;
		col *= mix(1.0, 0.25 + near, uDim);
		col = mix(col, mix(WHITEHOT, STRAW, 0.35 * length(vUV - 0.5)), uInvert);
		float a = p.y < 0.0 ? smoothstep(-1.1 * uCell, -0.3 * uCell, p.y) : 1.0;
		finalColor = vec4(col * a, a);
		return;
	}

	float top = uOpen > 0.5 ? -uCell * 1.1 : -lid;
	bool bottom = p.y > b.y;
	float thick = bottom ? base : wall;
	float out_ = bottom ? max(p.y - b.y, ox > 0.0 ? ox * base / wall : 0.0) : (p.y < 0.0 && uOpen < 0.5 ? max(ox, -p.y) : ox);
	// Clipped corners, like every other plate in the game.
	float snip = uCell * 0.34;
	float dx = b.x * 0.5 + wall - abs(p.x - b.x * 0.5);
	float dyb = b.y + base - p.y;
	float dyt = p.y - top;
	float d = min(min(dx, min(dyb, dyt)), min(dx + dyb - snip, dx + dyt - snip) * 0.7071);
	float solid = smoothstep(0.0, aa, d);

	float shadow = 0.62 * exp(-max(0.0, -d) / (uCell * 0.55)) * smoothstep(-uCell * 1.0, 0.0, d);
	if (uOpen > 0.5) shadow *= smoothstep(-1.6 * uCell, 1.5 * uCell, p.y);
	float across = clamp(out_ / thick, 0.0, 1.0);
	// The wall slopes into the hole, so it is a broad face and not a line:
	// bright where it turns up to the light, black where it turns away.
	float up_ = bottom ? 1.0 : (ox > 0.0 ? (p.x > b.x * 0.5 ? 0.72 : 0.20) : 0.08);
	vec3 slope = mix(SOOT8 * 0.55, SOOT6 * 1.15, up_);
	vec3 iron = mix(slope, SOOT7 * 0.95, smoothstep(0.42, 0.52, across)) * (0.95 + 1.3 * dent + 0.16 * (grit - 0.5));
	// Lips: the outer one looks up, the inner one is where the hand strikes.
	float lipOut = 1.0 - smoothstep(aa * 1.0, aa * 2.4, d);
	bool upper = p.x < b.x * 0.5 || dyt < dx;
	iron += lipOut * (upper && !bottom ? SOOT6 * 0.45 : -SOOT7 * 0.6);
	float lipIn = 1.0 - smoothstep(aa * 1.0, aa * 2.6, out_);
	iron += lipIn * up_ * SOOT6 * 0.7;

	if (uOpen > 0.5) {
		// The wall heats up from the floor to as high as the stack reaches.
		float up = (b.y - p.y) / uCell;
		float reach = smoothstep(uStack + 1.2, uStack - 2.0, up);
		float lick = 0.75 + 0.5 * (fbm3(vec2(c.y * 0.7, uTime * 0.35 + step(b.x * 0.5, p.x) * 7.0)) - 0.5);
		float t = uDanger * reach * lick * (1.0 - 0.55 * across) + uHeat * 0.26 * smoothstep(8.0, -1.0, up) * (1.0 - across);
		iron = mix(iron, ramp(t) + iron * 0.4, smoothstep(0.02, 0.3, t));

		// Rows on their way in, stacked up inside the left wall.
		if (p.x < 0.0 && !bottom && p.y > 0.0) {
			float slot = -p.x / wall;
			float groove = smoothstep(0.16, 0.24, slot) * smoothstep(0.86, 0.78, slot);
			iron *= 1.0 - 0.78 * groove;
			float lit_ = step(up, uGauge) * smoothstep(0.05, 0.12, fract(up)) * smoothstep(0.97, 0.90, fract(up));
			float beat = 0.82 + 0.18 * sin(uTime * 9.0 - up * 0.6);
			iron = mix(iron, mix(ALARM, WHITEHOT, 0.28 * vnoise(vec2(up * 3.0, uTime * 2.0))) * beat, groove * lit_);
		}
		if (bottom) {
			vec2 r = vec2(abs(p.x - b.x * 0.5) - b.x * 0.42, p.y - b.y - base * 0.5) / uCell;
			float rivet = length(r);
			iron = mix(iron, SOOT6 * (1.5 - r.y * 6.0), smoothstep(0.13, 0.10, rivet));
			iron *= 1.0 - 0.6 * smoothstep(0.17, 0.13, rivet) * smoothstep(0.10, 0.13, rivet);
		}
	}
	iron += ALARM * uAlarm * 0.5 * (1.0 - across);
	iron *= mix(1.0, 0.45, uDim);
	iron = mix(iron, SOOT9, uInvert);
	float a = max(solid, shadow);
	finalColor = vec4(iron * solid, a);
}
`;

export interface WellUniforms {
	uBox: Float32Array;
	uSize: Float32Array;
	uCell: number;
	uPx: number;
	uTime: number;
	uOpen: number;
	uStack: number;
	uDanger: number;
	uGauge: number;
	uHeat: number;
	uSealed: number;
	uCold: number;
	uHeavy: number;
	uDim: number;
	uAlarm: number;
	uInvert: number;
	uLamp: Float32Array;
	uFlash: Float32Array;
}

export class Well {
	readonly quad: Quad;
	readonly u: WellUniforms;

	constructor(square: Geometry, open: boolean) {
		const f = (value: number) => ({ value, type: 'f32' as const });
		this.quad = makeQuad(square, 'well', FRAGMENT, {
			uBox: { value: new Float32Array(4), type: 'vec4<f32>' },
			uSize: { value: new Float32Array(2), type: 'vec2<f32>' },
			uCell: f(30),
			uPx: f(1),
			uTime: f(0),
			uOpen: f(open ? 1 : 0),
			uStack: f(0),
			uDanger: f(0),
			uGauge: f(0),
			uHeat: f(0),
			uSealed: f(0),
			uCold: f(0),
			uHeavy: f(0),
			uDim: f(0),
			uAlarm: f(0),
			uInvert: f(0),
			uLamp: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' },
			uFlash: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' },
		});
		this.u = this.quad.shader!.resources.u.uniforms as WellUniforms;
	}

	put(rect: Rect, cell: number, px: number): void {
		const side = cell * 1.6;
		const above = cell * 2.4;
		const w = rect.w + side * 2;
		const h = rect.h + above + cell * 2;
		place(this.quad, rect.x - side, rect.y - above, w, h);
		this.u.uBox[0] = side;
		this.u.uBox[1] = above;
		this.u.uBox[2] = rect.w;
		this.u.uBox[3] = rect.h;
		this.u.uSize[0] = w;
		this.u.uSize[1] = h;
		this.u.uCell = cell;
		this.u.uPx = px;
	}

	destroy(): void {
		this.quad.shader?.destroy();
		this.quad.destroy();
	}
}
