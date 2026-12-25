import { Effects, type FxKind, pour as pourInk, shield } from './effects';
import { Ink, pack } from './ink';
import { HEAT } from './palette';
import type { Rect } from './types';

const VERTEX = `#version 300 es
in vec2 aPosition;
in vec4 aColor;
out vec4 vColor;
uniform vec2 uView;
void main() {
	vColor = aColor;
	vec2 at = aPosition / uView * 2.0 - 1.0;
	gl_Position = vec4(at.x, -at.y, 0.0, 1.0);
}
`;
const FRAGMENT = `#version 300 es
precision mediump float;
in vec4 vColor;
out vec4 finalColor;
void main() {
	finalColor = vColor;
}
`;
const COVER = 0.24;
const HOLD = 0.05;
const DRAIN = 0.27;
const LATE_MS = 420;
const MAX = 9000;

// The page lies on top of the stage: a foe is an SVG, a menu is DOM. A wipe
// has to cover them and a blow has to land on them, so those two are drawn on
// a second, see-through canvas in front. It is only shown while it is used.
export class Front {
	readonly canvas = document.createElement('canvas');
	private gl: WebGL2RenderingContext | null = null;
	private view: WebGLUniformLocation | null = null;
	private readonly ink = new Ink(MAX);
	private readonly effects = new Effects(12);
	private readonly shy = new Effects(10);
	private kept: Rect[] = [];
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
		this.canvas.addEventListener('webglcontextlost', this.lost);
		this.canvas.addEventListener('webglcontextrestored', this.build);
		this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: true, depth: false, premultipliedAlpha: true });
		this.build();
	}

	private lost = (event: Event) => event.preventDefault();

	private build = () => {
		const gl = this.gl;
		if (!gl) return;
		const program = gl.createProgram();
		for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('stage front:', gl.getShaderInfoLog(shader));
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.bindAttribLocation(program, 0, 'aPosition');
		gl.bindAttribLocation(program, 1, 'aColor');
		gl.linkProgram(program);
		gl.useProgram(program);
		this.view = gl.getUniformLocation(program, 'uView');
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, this.ink.floats.byteLength, gl.DYNAMIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 12, 8);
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

	// Placed by its middle: what it lands on has one, corners are its own.
	spawn(kind: FxKind, cx: number, cy: number, w: number, h: number, span: number, seed: number, a = 0, b = 0, c = 0, d = 0, e = 0): void {
		this.effects.spawn(kind, cx - w / 2, cy - h / 2, w, h, span, seed, a, b, c, d, e);
	}

	// The same, but it goes by behind the well and what stands beside it.
	behind(kind: FxKind, cx: number, cy: number, w: number, h: number, span: number, seed: number, a = 0, b = 0, c = 0, d = 0, e = 0): void {
		this.shy.spawn(kind, cx - w / 2, cy - h / 2, w, h, span, seed, a, b, c, d, e);
	}
	keep(rects: Rect[]): void {
		this.kept = rects;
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
		this.effects.still = this.shy.still = this.plain;
		const hidden = this.shy.step(dt);
		const live = this.effects.step(dt) || hidden;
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
				const { ink } = this;
				ink.begin();
				this.shy.draw(ink);
				const back = ink.count;
				this.effects.draw(ink);
				if (pour >= 0) {
					if (this.plain) shield(ink, this.width, this.height, pack(HEAT.soot900, pour <= 1 ? pour : 2 - pour));
					else pourInk(ink, this.width, this.height, pour);
				}
				gl.viewport(0, 0, this.canvas.width, this.canvas.height);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.uniform2f(this.view, this.width, this.height);
				gl.bufferSubData(gl.ARRAY_BUFFER, 0, ink.floats, 0, ink.count * 3);
				if (back) {
					gl.drawArrays(gl.TRIANGLES, 0, back);
					const { width, height } = this.canvas;
					const [sx, sy] = [width / this.width, height / this.height];
					gl.enable(gl.SCISSOR_TEST);
					for (const { x, y, w, h } of this.kept) {
						gl.scissor(Math.floor(x * sx), Math.floor(height - (y + h) * sy), Math.ceil(w * sx) + 1, Math.ceil(h * sy) + 1);
						gl.clear(gl.COLOR_BUFFER_BIT);
					}
					gl.disable(gl.SCISSOR_TEST);
				}
				if (ink.count > back) gl.drawArrays(gl.TRIANGLES, back, ink.count - back);
			}
			// One that has lost its picture is a white page, over everything.
			this.blank = !gl || gl.isContextLost();
			this.canvas.style.visibility = this.blank ? 'hidden' : 'visible';
		} else if (!this.blank) {
			this.canvas.style.visibility = 'hidden';
			this.blank = true;
		}
		if (this.pourAge >= COVER || this.pourAge < 0) this.covered?.();
	}

	clear(): void {
		this.shy.clear();
		this.effects.clear();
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
