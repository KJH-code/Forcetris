import { BufferImageSource, type Geometry } from 'pixi.js';
import { HEIGHT } from '../core/types';
import { COLORS, NOISE } from './glsl';
import { AROUND, type BoardModel, SHAPES } from './model';
import { makeQuad, place, type Quad } from './quad';

// The whole board is one quad: the cells travel as a tiny texture and the
// shader forges them. That buys joined pieces, real bevels and light per
// pixel for a single draw call.
const FRAGMENT = `#version 300 es
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uCells;
uniform vec2 uGrid;
uniform vec2 uOrigin;
uniform float uPx;
uniform float uTime;
uniform float uGhost;
uniform float uFade;
uniform float uDim;
uniform float uInvert;
uniform float uDead;
uniform float uOpacity;
uniform vec4 uLamp;
uniform vec4 uFlash;
uniform float uSlide[${HEIGHT}];
${COLORS}
${NOISE}
vec3 lit(vec4 lamp, vec3 tint, vec2 at, vec2 facing, float edge) {
	vec2 to = lamp.xy - at;
	float d = length(to);
	float near = max(0.0, 1.0 - d / lamp.z);
	float face = 0.32 + 1.5 * edge * max(0.0, dot(facing, to / max(d, 0.001)));
	return tint * lamp.w * near * near * face;
}
void main() {
	vec2 p = vUV * uGrid;
	int rows = int(uGrid.y);
	int home = int(floor(p.y));
	int row = -1;
	float y = 0.0;
	for (int k = -4; k <= 4; k++) {
		int r = home + k;
		if (r < 0 || r >= rows) continue;
		float at = p.y - uSlide[r];
		if (int(floor(at)) == r) { row = r; y = at; break; }
	}
	if (row < 0) discard;
	vec4 data = texelFetch(uCells, ivec2(int(p.x), row), 0) * 255.0;
	int code = int(data.r + 0.5);
	if (code == 0) discard;
	bool frozen = code >= 16;
	int form = (code & 15) - 1;
	int mask = int(data.b + 0.5);
	float heat = data.g / 255.0;
	float seed = data.a / 255.0;

	vec2 q = vec2(fract(p.x), fract(y)) - 0.5;
	bool openX = (mask & (q.x > 0.0 ? 2 : 8)) == 0;
	bool openY = (mask & (q.y > 0.0 ? 4 : 1)) == 0;
	int corner = q.x > 0.0 ? (q.y > 0.0 ? 32 : 16) : (q.y > 0.0 ? 64 : 128);
	vec2 e = 0.5 - abs(q);
	vec2 s = vec2(q.x > 0.0 ? 1.0 : -1.0, q.y > 0.0 ? 1.0 : -1.0);
	float round_ = form == 7 ? 0.26 : 0.15;
	float d = 0.5;
	vec2 facing = vec2(0.0);
	if (openX && openY) {
		vec2 c = round_ - e;
		if (c.x > 0.0 && c.y > 0.0) { d = round_ - length(c); facing = normalize(c) * s; }
		else if (e.x < e.y) { d = e.x; facing = vec2(s.x, 0.0); }
		else { d = e.y; facing = vec2(0.0, s.y); }
	} else if (openX) { d = e.x; facing = vec2(s.x, 0.0); }
	else if (openY) { d = e.y; facing = vec2(0.0, s.y); }
	else if ((mask & corner) == 0) { d = length(e); facing = normalize(e + 0.0001) * s; }

	vec2 at = vec2(p.x, y) + uOrigin;
	float aa = 1.0 / uPx;
	if (form == 7) d -= 0.05 * vnoise(at * 5.0 + seed * 9.0);
	d -= 0.028;
	float cover = smoothstep(0.0, aa, d);
	vec3 base = formColor(form);

	if (uGhost > 0.5) {
		float line = cover * (1.0 - smoothstep(0.055, 0.055 + aa, d));
		float a = line * 0.6 + cover * 0.05;
		finalColor = vec4(mix(base, ASH3, 0.35) * a, a) * uOpacity;
		return;
	}

	float edge = 1.0 - smoothstep(0.075, 0.075 + 2.0 * aa, d);
	float light = dot(facing, normalize(vec2(-0.42, -0.9)));
	vec2 grain = at * vec2(3.4, 3.1) + seed * 40.0;
	float dent = vnoise(grain + vec2(0.16, 0.2)) - vnoise(grain);
	float grit = hash1(floor(at * 22.0) + seed);

	// Cold: painted iron, struck by hand. A flat face, a hard chamfer.
	vec3 face = base * (0.72 + 0.34 * dent + 0.05 * (grit - 0.5) + 0.06 * (seed - 0.5));
	vec3 cut = base * (0.74 + 0.66 * light) + vec3(0.30) * max(0.0, light);
	vec3 cold = mix(face, cut, edge);
	cold *= 1.0 - 0.28 * smoothstep(0.17, 0.075, d) * (1.0 - edge);

	if (form == 7) {
		// Burnt out: ash on the shoulders, one or two seams still alive.
		float lump = vnoise(at * 3.7 + 3.0) * 0.6 + vnoise(at * 9.0) * 0.4;
		cold = mix(SOOT7 * 1.55, ASH5 * 0.72, smoothstep(0.35, 0.8, lump) * 0.55 + 0.45 * edge * max(0.0, light));
		cold *= 0.75 + 0.5 * edge * light + 0.7 * dent;
		float seam = 1.0 - smoothstep(0.0, 0.05, abs(vnoise(at * 2.3 + 11.0) - 0.5));
		float alive = smoothstep(0.55, 0.95, vnoise(at * 0.7 + vec2(0.0, uTime * 0.22)));
		cold += ramp(0.48) * seam * alive * 0.8;
	}
	if (frozen) {
		float frostline = abs(vnoise(at * vec2(2.6, 5.2)) - 0.5);
		vec3 ice = mix(QUENCH * 0.42, FROST, 0.35 * smoothstep(0.1, 0.0, frostline) + 0.55 * edge * (0.6 + 0.4 * light) + 0.18 * grit);
		cold = mix(cold, ice, 0.78);
	}
	cold = mix(cold, vec3(dot(cold, vec3(0.3, 0.5, 0.2))) * vec3(0.62, 0.55, 0.53), uDead);

	vec3 albedo = mix(base, vec3(0.8), 0.25);
	cold += lit(uLamp, ramp(0.72), at, facing, edge) * albedo;
	cold += lit(uFlash, ramp(0.88), at, facing, edge) * albedo;

	// Hot: the light is inside and the skin keeps the colour, so a piece can
	// be told from its neighbours while it glows.
	float core = smoothstep(0.09, 0.44, d);
	float churn = fbm3(at * 2.2 + vec2(0.0, -uTime * 0.7) + seed * 20.0) - 0.5;
	vec3 skin = base * (1.0 + 0.45 * edge * light) + 0.10 + 0.22 * edge * max(0.0, light);
	vec3 hot = mix(skin, ramp(0.62 + 0.42 * core + 0.40 * churn), smoothstep(0.12, 0.80, core + 0.45 * churn));
	// It cools from the skin in, so the last glow is a dull red heart.
	vec3 dull = cold + ramp(heat * 0.8) * (0.25 + 0.75 * core) * heat;
	vec3 color = mix(dull, hot, smoothstep(0.55, 1.0, heat));

	float glow = smoothstep(0.3, 1.0, heat);
	float lantern = exp(-dot(at - uLamp.xy, at - uLamp.xy) / 9.0);
	color *= mix(1.0, max(glow, 0.035 + lantern), uDim);
	color = mix(color, SOOT9 + BLOOD * 0.35 * edge * max(0.0, light), uInvert);
	float a = cover * uOpacity * mix(1.0, smoothstep(0.2, 2.2, at.y) * 0.55 + 0.45 * step(2.0, at.y), uFade);
	finalColor = vec4(color * a, a);
}
`;

const makeUniforms = () => ({
	uGrid: { value: new Float32Array([4, 4]), type: 'vec2<f32>' as const },
	uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' as const },
	uPx: { value: 30, type: 'f32' as const },
	uTime: { value: 0, type: 'f32' as const },
	uGhost: { value: 0, type: 'f32' as const },
	uFade: { value: 0, type: 'f32' as const },
	uDim: { value: 0, type: 'f32' as const },
	uInvert: { value: 0, type: 'f32' as const },
	uDead: { value: 0, type: 'f32' as const },
	uOpacity: { value: 1, type: 'f32' as const },
	uLamp: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' as const },
	uFlash: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' as const },
	uSlide: { value: new Float32Array(HEIGHT), type: 'f32' as const, size: HEIGHT },
});

export interface SheetUniforms {
	uGrid: Float32Array;
	uOrigin: Float32Array;
	uPx: number;
	uTime: number;
	uGhost: number;
	uFade: number;
	uDim: number;
	uInvert: number;
	uDead: number;
	uOpacity: number;
	uLamp: Float32Array;
	uFlash: Float32Array;
	uSlide: Float32Array;
}

export class Sheet {
	readonly quad: Quad;
	readonly u: SheetUniforms;
	private readonly bytes: Uint8Array;
	private readonly source: BufferImageSource;
	private shown = -1;

	constructor(square: Geometry, readonly columns: number, readonly rows: number) {
		this.bytes = new Uint8Array(columns * rows * 4);
		this.source = new BufferImageSource({
			resource: this.bytes,
			width: columns,
			height: rows,
			format: 'rgba8unorm',
			scaleMode: 'nearest',
			// Alpha carries a number here, not transparency.
			alphaMode: 'no-premultiply-alpha',
			autoGarbageCollect: false,
		});
		this.quad = makeQuad(square, 'cells', FRAGMENT, makeUniforms(), { uCells: this.source });
		this.u = this.quad.shader!.resources.u.uniforms as SheetUniforms;
		this.u.uGrid[0] = columns;
		this.u.uGrid[1] = rows;
	}

	// The board, or its bottom part when this sheet has no hidden rows.
	drawBoard(model: BoardModel): void {
		const skip = 22 - this.rows;
		const { bytes } = this;
		for (let i = 0, from = skip * this.columns; i < this.columns * this.rows; i++, from++) {
			const cell = model.raw[from]!;
			const o = i * 4;
			bytes[o] = cell < 0 ? 0 : cell + 1;
			bytes[o + 1] = model.heat[from]! * 255;
			bytes[o + 2] = model.masks[from]!;
			bytes[o + 3] = (model.ids[from]! * 83) & 255;
		}
		for (let r = 0; r < this.rows; r++) this.u.uSlide[r] = model.slide[r + skip]!;
		this.shown = -1;
		this.source.update();
	}

	// One piece on its own, from cells already moved to the corner.
	drawPiece(form: number, cells: ArrayLike<number>, heat: number): void {
		let key = form + 1 + Math.round(heat * 255) * 16;
		for (let i = 0; i < 8; i++) key = (key * 7 + cells[i]!) % 0x7fffffff;
		if (key === this.shown) return;
		this.shown = key;
		const { bytes, columns, rows } = this;
		bytes.fill(0);
		if (form >= 0) {
			for (let i = 0; i < 8; i += 2) {
				const x = cells[i]!;
				const y = cells[i + 1]!;
				if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
				let mask = 0;
				for (let bit = 0; bit < 8; bit++) {
					for (let j = 0; j < 8; j += 2) {
						if (cells[j] === x + AROUND[bit * 2]! && cells[j + 1] === y + AROUND[bit * 2 + 1]!) mask |= 1 << bit;
					}
				}
				const o = (y * columns + x) * 4;
				bytes[o] = form + 1;
				bytes[o + 1] = heat * 255;
				bytes[o + 2] = mask;
				bytes[o + 3] = 90;
			}
		}
		this.source.update();
	}

	drawShape(form: number, heat: number): void {
		this.drawPiece(form, SHAPES[form] ?? SHAPES[0]!, heat);
	}

	put(x: number, y: number, cell: number, px: number): void {
		place(this.quad, x, y, cell * this.columns, cell * this.rows);
		this.u.uPx = cell * px;
	}

	destroy(): void {
		this.quad.shader?.destroy();
		this.quad.destroy();
		this.source.destroy();
	}
}
