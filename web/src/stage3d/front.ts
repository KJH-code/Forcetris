const VERTEX = `#version 300 es
in vec2 aAt; void main() { gl_Position = vec4(aAt, 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uTime, uFall, uDrain, uPlain; uniform vec4 uHot[3];
out vec4 o;
// In whole numbers. The usual fract(sin()) comes out different for the right
// edge of one cell and the left edge of the next on some cards, which rounds
// their sums each its own way, and every such edge is then a cut in the fire.
uint stir(uint h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; return h ^ (h >> 16); }
float hash(float n) { return float(stir(uint(int(n)) + 0x9e3779b9u) >> 8) / 16777216.; }
float hash2(vec2 p) { return float(stir(uint(int(p.x)) + stir(uint(int(p.y)) + 0x9e3779b9u)) >> 8) / 16777216.; }
float line(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
float cloud(vec2 p) {
	vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
	return mix(mix(hash2(i), hash2(i + vec2(1., 0.)), f.x), mix(hash2(i + vec2(0., 1.)), hash2(i + 1.), f.x), f.y);
}
void main() {
	vec2 p = gl_FragCoord.xy / uSize; p.y = 1. - p.y;
	float wide = uSize.x / uSize.y;
	vec4 sum = vec4(0.);
	if (uPlain > -.5) sum = vec4(.043, .035, .039, 1.) * uPlain;
	else if (uFall > 0.) {
		float x = p.x * wide * 9.;
		// It comes down in ropes, some well ahead of the rest, and runs off the
		// same way. Round at the tip and narrow between, as anything thick is.
		float rope = 0.;
		for (int i = -1; i <= 1; i++) {
			float id = floor(x * 1.15) + float(i);
			float d = x * 1.15 - id - .5 - (hash(id + 7.) - .5) * .7;
			float r = .34 + .4 * hash(id + 3.);
			// Nothing at all at its edge, or it shows where the next takes over.
			rope = max(rope, hash(id) * max(0., 1. - d * d / (r * r)));
		}
		rope = mix(rope, line(x * .6), .35);
		float low = uFall * 1.42 - .4 * (1. - rope) - p.y;
		float high = p.y - (uDrain * 1.5 - .42 * line(x * .9 + 31.) - .02);
		float in_ = min(low, uDrain > 0. ? high : 1.);
		if (in_ > 0.) {
			float a = cloud(vec2(x * 1.1, p.y * 3.2 - uTime * 5.));
			float b = cloud(vec2(x * 3.1, p.y * 7. - uTime * 8. + a));
			float h = a * .62 + b * .4;
			vec3 col = mix(vec3(.93, .2, .02), vec3(1., .5, .07), smoothstep(.2, .7, h));
			col = mix(col, vec3(1., .82, .4), smoothstep(.62, .95, h + .7 * smoothstep(.07, .0, in_)));
			sum = vec4(col, 1.) * smoothstep(0., 2.5 / uSize.y, in_);
		}
	}
	for (int i = 0; i < 3; i++) {
		vec4 s = uHot[i];
		if (s.w <= 0.) continue;
		vec2 d = gl_FragCoord.xy - s.xy;
		float r = length(d) / s.z;
		float ray = pow(cloud(vec2(atan(d.y, d.x) * 5., s.x * .13 + s.y * .07)), 2.2);
		float k = s.w * smoothstep(1., 0., r / (.3 + ray * .9)) ;
		vec3 hot = mix(vec3(1., .3, .03), vec3(1., .93, .72), smoothstep(.2, .8, k));
		sum += vec4(hot * k, k * .55) * (1. - sum.a * .5);
	}
	o = sum;
}`;
const COVER = 0.24;
const HOLD = 0.05;
const DRAIN = 0.28;
const LATE_MS = 420;

// The page lies on top of the room, so what has to cover the page is drawn on
// a second, see-through canvas in front of it. It is only shown while it is
// used.
export class Front {
	readonly canvas = document.createElement('canvas');
	plain = false; // Reduced motion: a shade instead of a pour.
	private gl: WebGL2RenderingContext | null;
	private at: Record<string, WebGLUniformLocation | null> = {};
	private age = -1;
	private time = 0;
	private hot = new Float32Array(12);
	private next = 0;
	private ratio = 1;
	private covered: (() => void) | null = null;
	private waiting: Promise<void> | null = null;
	private timer = 0;
	private blank = true;

	constructor() {
		const { canvas } = this;
		canvas.className = 'stage-front';
		canvas.setAttribute('aria-hidden', 'true');
		canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50;visibility:hidden';
		document.body.appendChild(canvas);
		canvas.addEventListener('webglcontextlost', this.lost);
		canvas.addEventListener('webglcontextrestored', this.build);
		this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
		this.build();
	}
	private lost = (event: Event) => event.preventDefault();
	private build = () => {
		const { gl } = this;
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
		gl.bindAttribLocation(program, 0, 'aAt');
		gl.linkProgram(program);
		gl.useProgram(program);
		for (const name of ['uSize', 'uTime', 'uFall', 'uDrain', 'uPlain', 'uHot']) this.at[name] = gl.getUniformLocation(program, name);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.clearColor(0, 0, 0, 0);
	};

	resize(width: number, height: number, ratio: number): void {
		this.ratio = ratio;
		this.canvas.width = Math.round(width * ratio);
		this.canvas.height = Math.round(height * ratio);
	}

	flare(x: number, y: number, strength: number): void {
		const { ratio } = this;
		this.hot.set([x * ratio, this.canvas.height - y * ratio, (60 + 90 * strength) * ratio, Math.min(1.2, 0.6 + strength * 0.5)], this.next * 4);
		this.next = (this.next + 1) % 3;
	}

	pour(): Promise<void> {
		if (this.waiting) return this.waiting;
		this.age = 0;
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
		const { gl, hot } = this;
		this.time += dt;
		let fall = 0;
		let drain = 0;
		if (this.age >= 0) {
			// The first frame after a pour starts may be a long one; it must not
			// eat the wipe.
			this.age += Math.min(dt, 0.05);
			fall = Math.min(1, this.age / COVER);
			fall = 1 - (1 - fall) * (1 - fall);
			drain = Math.max(0, (this.age - COVER - HOLD) / DRAIN);
			if (drain >= 1) {
				this.age = -1;
				fall = 0;
			}
		}
		let lit = false;
		for (let i = 3; i < 12; i += 4) {
			hot[i] = Math.max(0, hot[i]! - dt * 4.5);
			lit ||= hot[i]! > 0;
		}
		if (fall > 0 || lit) {
			if (gl && !gl.isContextLost()) {
				gl.viewport(0, 0, this.canvas.width, this.canvas.height);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.uniform2f(this.at.uSize!, this.canvas.width, this.canvas.height);
				gl.uniform1f(this.at.uTime!, this.time % 60);
				gl.uniform1f(this.at.uFall!, fall);
				gl.uniform1f(this.at.uDrain!, drain);
				gl.uniform1f(this.at.uPlain!, this.plain ? (fall > 0 ? fall * (1 - drain) : 0) : -1);
				gl.uniform4fv(this.at.uHot!, hot);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			// One that has lost its picture is a white page, over everything.
			this.blank = !gl || gl.isContextLost();
			this.canvas.style.visibility = this.blank ? 'hidden' : 'visible';
		} else if (!this.blank) {
			this.canvas.style.visibility = 'hidden';
			this.blank = true;
		}
		if (this.age >= COVER || this.age < 0) this.covered?.();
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
