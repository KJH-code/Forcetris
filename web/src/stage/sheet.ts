import { BufferImageSource, type Geometry } from 'pixi.js';
import { HEIGHT } from '../core/types';
import { COLORS } from './glsl';
import { AROUND, type BoardModel, SHAPES } from './model';
import { makeQuad, place, type Quad } from './quad';

// The whole board is one quad: the cells travel as a tiny texture and the
// shader cuts them out as plates. Four flat facets and a black gap, the way
// the foes are drawn, and a piece is one casting however many cells it has.
const FRAGMENT = `#version 300 es
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uCells;
uniform vec2 uGrid;
uniform vec2 uOrigin;
uniform float uPx;
uniform float uGhost;
uniform float uFade;
uniform float uDim;
uniform float uInvert;
uniform float uDead;
uniform float uUnder;
uniform vec2 uLamp;
uniform float uSlide[${HEIGHT}];
${COLORS}
void main() {
	// Multisampling can ask about a point just outside the quad.
	vec2 p = clamp(vUV * uGrid, vec2(0.0), uGrid - 0.001);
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

	const float GAP = 0.035;
	const float BAND = 0.155;
	const float CUT = 0.20;
	vec2 q = vec2(fract(p.x), fract(y)) - 0.5;
	bool openX = (mask & (q.x > 0.0 ? 2 : 8)) == 0;
	bool openY = (mask & (q.y > 0.0 ? 4 : 1)) == 0;
	int corner = q.x > 0.0 ? (q.y > 0.0 ? 32 : 16) : (q.y > 0.0 ? 64 : 128);
	vec2 e = 0.5 - abs(q);
	vec2 s = vec2(q.x > 0.0 ? 1.0 : -1.0, q.y > 0.0 ? 1.0 : -1.0);
	float aa = 0.75 / uPx;
	float d = 0.5; // How deep inside the casting.
	vec2 facing = vec2(0.0); // Which edge this pixel belongs to.
	float mitre = 1.0; // How far from the line where two facets meet.
	if (openX && openY) {
		float slant = (e.x + e.y - CUT) * 0.7071;
		d = min(min(e.x, e.y), slant);
		facing = d == slant ? s * 0.7071 : (e.x < e.y ? vec2(s.x, 0.0) : vec2(0.0, s.y));
	} else if (openX) { d = e.x; facing = vec2(s.x, 0.0); }
	else if (openY) { d = e.y; facing = vec2(0.0, s.y); }
	else if ((mask & corner) == 0) {
		d = max(e.x, e.y);
		facing = e.y < e.x ? vec2(s.x, 0.0) : vec2(0.0, s.y);
	}
	d -= GAP;
	float cover = smoothstep(-aa, aa, d);
	vec3 base = formColor(form);

	if (uGhost > 0.5) {
		float line = cover * (1.0 - smoothstep(0.075 - aa, 0.075 + aa, d));
		vec3 c = mix(base, SOOT9, uInvert > 0.5 ? 0.0 : 0.30);
		finalColor = vec4(c, 1.0) * line;
		return;
	}

	// Lit from above and the left, turned away below and to the right.
	bool lit = facing.x + facing.y < -0.1;
	vec3 face = base;
	vec3 hi = mix(base, WHITEHOT, 0.42);
	vec3 lo = mix(base, SOOT9, 0.46);
	if (form == 7) { face = IRON; hi = EDGE; lo = SHADE; }
	if (frozen) { face = mix(FROST, QUENCH, 0.18); hi = WHITEHOT; lo = form == 7 ? QUENCH : mix(base, QUENCH, 0.35); }
	if (uDead > 0.5) {
		float l = dot(base, vec3(0.3, 0.5, 0.2));
		face = l > 0.5 ? mix(IRON, EDGE, 0.55) : IRON; hi = EDGE; lo = SHADE;
	}
	// Cooling drops a step at a time. The shoulder keeps the piece's own
	// colour the whole way, so a hot piece can still be told from the next.
	if (heat > 0.76) { face = STRAW; hi = WHITEHOT; lo = mix(base, SOOT9, 0.12); }
	else if (heat > 0.51) { face = FLAME; hi = STRAW; lo = mix(base, SOOT9, 0.25); }
	else if (heat > 0.26) { face = EMBER; hi = FLAME; lo = mix(base, SOOT9, 0.38); }
	else if (heat > 0.01) { face = mix(base, BLOOD, 0.45); lo = mix(base, SOOT9, 0.46); }
	bool under = facing.y > 0.5;
	// Fire below the well catches the undersides of the lowest rows.
	if (under && heat < 0.01 && uUnder > 0.36) {
		float up = float(rows - 1 - row);
		if (up < 1.0) lo = uUnder > 0.68 ? FLAME : EMBER;
		else if (up < 3.0 && uUnder > 0.68) lo = mix(lo, EMBER, 0.6);
	}
	float band = 1.0 - smoothstep(BAND - aa, BAND + aa, d);
	vec3 color = mix(face, lit ? hi : lo, band);

	if (form == 7 && !frozen) {
		// A square hole punched through, as in the hound's flank.
		float hole = max(abs(q.x), abs(q.y));
		color = mix(color, SHADE, 1.0 - smoothstep(0.15 - aa, 0.15 + aa, hole));
		color = mix(color, SOOT9, 1.0 - smoothstep(0.10 - aa, 0.10 + aa, hole));
	}
	vec2 at = vec2(p.x, y) + uOrigin;
	if (uDim > 0.5 && heat < 0.76) {
		// A lantern has corners here too, and two steps of light.
		vec2 to = abs(at - uLamp);
		float far = max(max(to.x, to.y), (to.x + to.y) * 0.7071);
		color = far < 2.6 ? color : far < 4.1 ? mix(SOOT9, color, 0.42) : mix(SOOT9, SOOT8, 0.6);
	}
	if (uFade > 0.5 && at.y < 2.0 && heat < 0.76) color = mix(color, SOOT9, 0.55);
	if (uInvert > 0.5) color = SOOT9;
	finalColor = vec4(color, 1.0) * cover;
}
`;

const makeUniforms = () => ({
	uGrid: { value: new Float32Array([4, 4]), type: 'vec2<f32>' as const },
	uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' as const },
	uPx: { value: 0, type: 'f32' as const },
	uGhost: { value: 0, type: 'f32' as const },
	uFade: { value: 0, type: 'f32' as const },
	uDim: { value: 0, type: 'f32' as const },
	uInvert: { value: 0, type: 'f32' as const },
	uDead: { value: 0, type: 'f32' as const },
	uUnder: { value: 0, type: 'f32' as const },
	uLamp: { value: new Float32Array(2), type: 'vec2<f32>' as const },
	uSlide: { value: new Float32Array(HEIGHT), type: 'f32' as const, size: HEIGHT },
});

export interface SheetUniforms {
	uGrid: Float32Array;
	uOrigin: Float32Array;
	uPx: number;
	uGhost: number;
	uFade: number;
	uDim: number;
	uInvert: number;
	uDead: number;
	uUnder: number;
	uLamp: Float32Array;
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
