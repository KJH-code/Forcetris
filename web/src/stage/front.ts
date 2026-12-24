import { FX, FX_FRAGMENT, type FxKind } from './effects.glsl';

const VERTEX = `#version 300 es
in vec2 aPosition;
out vec2 vUV;
uniform vec4 uRect;
uniform vec2 uView;
void main() {
	vUV = aPosition;
	vec2 at = (uRect.xy + aPosition * uRect.zw) / uView * 2.0 - 1.0;
	gl_Position = vec4(at.x, -at.y, 0.0, 1.0);
}
`;
const NAMES = ['uRect', 'uView', 'uKind', 'uSize', 'uT', 'uSeed', 'uPar'] as const;
const COVER = 0.24;
const HOLD = 0.05;
const DRAIN = 0.27;
const LATE_MS = 420;

interface Slot {
	kind: FxKind;
	x: number;
	y: number;
	w: number;
	h: number;
	age: number;
	span: number;
	seed: number;
	a: number;
	b: number;
}

// The page lies on top of the stage: a foe is an SVG, a menu is DOM. A wipe
// has to cover them and a blow has to land on them, so those two are drawn on
// a second, see-through canvas in front. It is only shown while it is used.
export class Front {
	readonly canvas = document.createElement('canvas');
	private gl: WebGL2RenderingContext | null = null;
	private at = {} as Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
	private readonly slots: Slot[] = [];
	private width = 1;
	private height = 1;
	private pourAge = -1;
	private covered: (() => void) | null = null;
	private waiting: Promise<void> | null = null;
	private timer = 0;
	private blank = true;
	plain = false; // Reduced motion: fade instead of pour.

	constructor() {
		const { style } = this.canvas;
		this.canvas.className = 'stage-front';
		this.canvas.setAttribute('aria-hidden', 'true');
		style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50;visibility:hidden';
		document.body.appendChild(this.canvas);
		for (let i = 0; i < 10; i++) {
			this.slots.push({ kind: FX.hit, x: 0, y: 0, w: 0, h: 0, age: 0, span: 0, seed: 0, a: 0, b: 0 });
		}
		this.canvas.addEventListener('webglcontextlost', this.lost);
		this.canvas.addEventListener('webglcontextrestored', this.build);
		this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
		this.build();
	}

	private lost = (event: Event) => event.preventDefault();

	private build = () => {
		const gl = this.gl;
		if (!gl) return;
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, VERTEX],
			[gl.FRAGMENT_SHADER, FX_FRAGMENT.replace('#version 300 es', '#version 300 es\nprecision highp float;')],
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('stage front:', gl.getShaderInfoLog(shader));
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			if (!gl.isContextLost()) console.error('stage front:', gl.getProgramInfoLog(program));
			return;
		}
		gl.useProgram(program);
		for (const name of NAMES) this.at[name] = gl.getUniformLocation(program, name);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.clearColor(0, 0, 0, 0);
	};

	resize(width: number, height: number, ratio: number): void {
		this.width = width;
		this.height = height;
		this.canvas.width = Math.round(width * ratio);
		this.canvas.height = Math.round(height * ratio);
	}

	spawn(kind: FxKind, cx: number, cy: number, w: number, h: number, span: number, seed: number, a = 0, b = 0): void {
		let best = this.slots[0]!;
		for (const slot of this.slots) {
			if (slot.span === 0) {
				best = slot;
				break;
			}
			if (slot.age / slot.span > best.age / best.span) best = slot;
		}
		best.kind = kind;
		best.x = cx - w / 2;
		best.y = cy - h / 2;
		best.w = w;
		best.h = h;
		best.age = 0;
		best.span = span;
		best.seed = seed;
		best.a = a;
		best.b = b;
	}

	pour(): Promise<void> {
		if (this.waiting) return this.waiting;
		this.pourAge = 0;
		this.waiting = new Promise((resolve) => {
			this.covered = () => {
				clearTimeout(this.timer);
				this.covered = this.waiting = null;
				resolve();
			};
			// A hidden tab draws nothing, and the page must not hang on it.
			this.timer = window.setTimeout(() => this.covered?.(), LATE_MS);
		});
		return this.waiting;
	}

	render(dt: number): void {
		let live = false;
		for (const slot of this.slots) {
			if (slot.span === 0) continue;
			slot.age += dt;
			if (slot.age >= slot.span) slot.span = 0;
			else live = true;
		}
		let pour = -1;
		if (this.pourAge >= 0) {
			// The first frame after a pour starts may be a long one; it must not
			// eat the wipe.
			this.pourAge += Math.min(dt, 0.05);
			if (this.pourAge < COVER) {
				const k = this.pourAge / COVER;
				pour = 1 - (1 - k) * (1 - k);
			} else {
				const k = Math.max(0, (this.pourAge - COVER - HOLD) / DRAIN);
				pour = 1 + k * k * (3 - 2 * k);
				if (k >= 1) {
					pour = -1;
					this.pourAge = -1;
				}
			}
		}
		const gl = this.gl;
		if (live || pour >= 0) {
			if (gl && !gl.isContextLost()) {
				gl.viewport(0, 0, this.canvas.width, this.canvas.height);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.uniform2f(this.at.uView, this.width, this.height);
				for (const slot of this.slots) {
					if (slot.span > 0) this.draw(slot.kind, slot.x, slot.y, slot.w, slot.h, slot.age / slot.span, slot.seed, slot.a, slot.b);
				}
				if (pour >= 0) this.draw(this.plain ? FX.fade : FX.pour, 0, 0, this.width, this.height, pour, 3.7, 0, 0);
			}
			if (this.blank) this.canvas.style.visibility = 'visible';
			this.blank = false;
		} else if (!this.blank) {
			this.canvas.style.visibility = 'hidden';
			this.blank = true;
		}
		if (this.pourAge >= COVER || this.pourAge < 0) this.covered?.();
	}

	private draw(kind: FxKind, x: number, y: number, w: number, h: number, t: number, seed: number, a: number, b: number): void {
		const gl = this.gl!;
		gl.uniform4f(this.at.uRect, x, y, w, h);
		gl.uniform2f(this.at.uSize, w, h);
		gl.uniform1f(this.at.uKind, kind);
		gl.uniform1f(this.at.uT, t);
		gl.uniform1f(this.at.uSeed, seed);
		gl.uniform4f(this.at.uPar, a, b, 0, 0);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}

	clear(): void {
		for (const slot of this.slots) slot.span = 0;
	}

	destroy(): void {
		this.covered?.();
		this.canvas.removeEventListener('webglcontextlost', this.lost);
		this.canvas.removeEventListener('webglcontextrestored', this.build);
		this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
		this.gl = null;
		this.canvas.remove();
	}
}
