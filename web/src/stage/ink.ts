import { Buffer, BufferUsage, Geometry, GlProgram, Mesh, Shader } from 'pixi.js';
import { HEAT } from './palette';

// The foes are flat facets with a black gap between them, so the stage is
// drawn the same way: everything that is not a cell is a polygon of one solid
// token colour, laid down back to front into one buffer and drawn at once.
// The multisampled canvas gives the edges; nothing here ever blurs.
const STRIDE = 12; // x y, then four bytes of colour.

export const blend = (a: number, b: number, k: number) => {
	const c = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
	return (c(16) << 16) | (c(8) << 8) | c(0);
};
export const pack = (hex: number, alpha = 1): number => {
	const c = (s: number) => Math.round(((hex >> s) & 255) * alpha);
	return ((Math.round(alpha * 255) << 24) | (c(0) << 16) | (c(8) << 8) | c(16)) >>> 0;
};

// The same iron as src/foes/foe.module.css.
export const EDGE_HEX = blend(HEAT.soot600, HEAT.ash500, 0.42);
export const SHADE_HEX = blend(HEAT.soot700, HEAT.soot600, 0.4);
export const INK = {
	black: pack(HEAT.soot900),
	pit: pack(blend(HEAT.soot900, HEAT.soot800, 0.5)),
	soot8: pack(HEAT.soot800),
	soot75: pack(blend(HEAT.soot800, HEAT.soot700, 0.55)),
	soot7: pack(HEAT.soot700),
	shade: pack(SHADE_HEX),
	iron: pack(HEAT.soot600),
	edge: pack(EDGE_HEX),
	ash: pack(HEAT.ash500),
	pale: pack(HEAT.ash300),
	blood: pack(HEAT.blood),
	ember: pack(HEAT.ember),
	flame: pack(HEAT.flame),
	straw: pack(HEAT.straw),
	white: pack(HEAT.whiteHot),
	quench: pack(HEAT.quench),
	frost: pack(HEAT.frost),
	alarm: pack(HEAT.alarm),
} as const;

export class Ink {
	readonly floats: Float32Array;
	readonly words: Uint32Array;
	count = 0;
	// A path being laid out, and the frame it is laid out in.
	private readonly path = new Float32Array(1024);
	private points = 0;
	private ox = 0;
	private oy = 0;
	private ax = 1;
	private ay = 0;
	private bx = 0;
	private by = 1;

	constructor(private readonly max: number) {
		const bytes = new ArrayBuffer(max * STRIDE);
		this.floats = new Float32Array(bytes);
		this.words = new Uint32Array(bytes);
	}

	begin(): void {
		this.count = this.points = 0;
		this.home();
	}

	// Where the next shapes stand: moved, turned, scaled.
	frame(x: number, y: number, sx = 1, sy = sx, turn = 0): this {
		const c = Math.cos(turn);
		const s = Math.sin(turn);
		this.ox = x;
		this.oy = y;
		this.ax = c * sx;
		this.ay = s * sx;
		this.bx = -s * sy;
		this.by = c * sy;
		return this;
	}
	home(): this {
		return this.frame(0, 0);
	}

	at(x: number, y: number): this {
		const i = this.points++ * 2;
		this.path[i] = this.ox + x * this.ax + y * this.bx;
		this.path[i + 1] = this.oy + x * this.ay + y * this.by;
		return this;
	}
	trace(points: ArrayLike<number>): this {
		for (let i = 0; i + 1 < points.length; i += 2) this.at(points[i]!, points[i + 1]!);
		return this;
	}

	private tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, color: number): void {
		if (this.count + 3 > this.max) return;
		const { floats, words } = this;
		let o = this.count * 3;
		floats[o++] = ax;
		floats[o++] = ay;
		words[o++] = color;
		floats[o++] = bx;
		floats[o++] = by;
		words[o++] = color;
		floats[o++] = cx;
		floats[o++] = cy;
		words[o] = color;
		this.count += 3;
	}

	// A convex path.
	fill(color: number): this {
		const { path } = this;
		for (let i = 1; i + 1 < this.points; i++) {
			this.tri(path[0]!, path[1]!, path[i * 2]!, path[i * 2 + 1]!, path[i * 2 + 2]!, path[i * 2 + 3]!, color);
		}
		this.points = 0;
		return this;
	}
	// A star or anything else that can all be seen from one point inside it.
	fillFrom(x: number, y: number, color: number): this {
		this.at(x, y);
		const { path } = this;
		const n = this.points - 1;
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			this.tri(path[n * 2]!, path[n * 2 + 1]!, path[i * 2]!, path[i * 2 + 1]!, path[j * 2]!, path[j * 2 + 1]!, color);
		}
		this.points = 0;
		return this;
	}
	// A ribbon: the path runs up one side and down the other in pairs.
	fillStrip(color: number): this {
		const { path } = this;
		for (let i = 0; i + 2 < this.points; i++) {
			this.tri(path[i * 2]!, path[i * 2 + 1]!, path[i * 2 + 2]!, path[i * 2 + 3]!, path[i * 2 + 4]!, path[i * 2 + 5]!, color);
		}
		this.points = 0;
		return this;
	}
	// The black line round a plate; `width` is in screen pixels whatever the
	// frame is, so that a big plate and a small one are drawn by one pen.
	pen(width: number, color: number = INK.black, closed = true): this {
		const { path } = this;
		const n = this.points;
		const h = width / 2;
		for (let i = 0; i < (closed ? n : n - 1); i++) {
			const j = (i + 1) % n;
			const x0 = path[i * 2]!;
			const y0 = path[i * 2 + 1]!;
			const x1 = path[j * 2]!;
			const y1 = path[j * 2 + 1]!;
			const long = Math.hypot(x1 - x0, y1 - y0);
			if (long < 0.01) continue;
			const dx = ((x1 - x0) / long) * h;
			const dy = ((y1 - y0) / long) * h;
			this.tri(x0 - dx - dy, y0 - dy + dx, x0 - dx + dy, y0 - dy - dx, x1 + dx + dy, y1 + dy - dx, color);
			this.tri(x0 - dx - dy, y0 - dy + dx, x1 + dx + dy, y1 + dy - dx, x1 + dx - dy, y1 + dy + dx, color);
		}
		this.points = 0;
		return this;
	}

	box(x: number, y: number, w: number, h: number, color: number): this {
		return this.at(x, y).at(x + w, y).at(x + w, y + h).at(x, y + h).fill(color);
	}
	quad(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, color: number): this {
		return this.at(ax, ay).at(bx, by).at(cx, cy).at(dx, dy).fill(color);
	}
	wedge(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, color: number): this {
		return this.at(ax, ay).at(bx, by).at(cx, cy).fill(color);
	}
}

export const INK_VERTEX = `#version 300 es
in vec2 aPosition;
in vec4 aColor;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
	vColor = aColor;
	gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}
`;
export const INK_FRAGMENT = `#version 300 es
in vec4 vColor;
out vec4 finalColor;
void main() {
	finalColor = vColor;
}
`;

// One layer of ink among the Pixi children.
export class InkLayer {
	readonly ink: Ink;
	readonly mesh: Mesh<Geometry, Shader>;
	private readonly buffer: Buffer;
	private readonly geometry: Geometry;

	constructor(max: number) {
		this.ink = new Ink(max);
		this.buffer = new Buffer({
			data: this.ink.floats,
			usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
			shrinkToFit: false,
		});
		this.geometry = new Geometry({
			attributes: {
				aPosition: { buffer: this.buffer, format: 'float32x2', stride: STRIDE, offset: 0 },
				aColor: { buffer: this.buffer, format: 'unorm8x4', stride: STRIDE, offset: 8 },
			},
		});
		// The buffer is as long as it will ever be; only its front is in use.
		Object.defineProperty(this.geometry, 'vertexCount', { get: () => this.ink.count });
		const glProgram = GlProgram.from({ name: 'ink', vertex: INK_VERTEX, fragment: INK_FRAGMENT });
		this.mesh = new Mesh<Geometry, Shader>({ geometry: this.geometry, shader: new Shader({ glProgram, resources: {} }) });
	}

	send(): void {
		this.mesh.visible = this.ink.count > 0;
		if (this.ink.count) this.buffer.setDataWithSize(this.ink.floats, this.ink.count * 3, true);
	}

	destroy(): void {
		this.mesh.shader?.destroy();
		this.mesh.destroy();
		this.geometry.destroy(true);
	}
}
