import * as THREE from 'three';
import { COMMON, shared } from './glsl';
import { iron } from './iron';
import { clamp, Spring } from './math';
import { bar, blockGeometry, weld } from './solid';

export const W = 10;
export const H = 20;
const N = W * H;
const COOL = 1.5; // Seconds from white to its own colour.

// Temper colours: what oil and heat leave on steel, not paint.
export const STEEL = ['#6cc4d0', '#edc352', '#b274c4', '#78c070', '#dc5442', '#6488e4', '#ee8a3a', '#574f52'].map((c) => new THREE.Color(c));

const GHOST_FRAG = /* glsl */ `
varying vec2 vP; varying vec4 vJ; uniform float uTime;
void main() {
	vec2 d = vec2(vP.x > 0. ? mix(.5 - vP.x, 1., vJ.y) : mix(.5 + vP.x, 1., vJ.w), vP.y > 0. ? mix(.5 - vP.y, 1., vJ.x) : mix(.5 + vP.y, 1., vJ.z));
	float e = min(d.x, d.y);
	float line = smoothstep(.03, .05, e) * smoothstep(.12, .09, e);
	gl_FragColor = vec4(vec3(1.5, .5, .13) * (line * .8 + .045), 1.);
}`;

// The board: a trough of thick iron, and everything lying in it.
export class Well {
	readonly group = new THREE.Group();
	readonly blocks: THREE.InstancedMesh;
	readonly ghost: THREE.InstancedMesh;
	readonly frame: THREE.Mesh;
	private forms = new Int8Array(N).fill(-1);
	private ids = new Int32Array(N);
	private heat = new Float32Array(N);
	private seed = new Float32Array(N);
	private drop = new Float32Array(N); // How far above its place a cell still is.
	private fall = new Float32Array(N);
	private nextId = 1;
	private join: THREE.InstancedBufferAttribute;
	private warm: THREE.InstancedBufferAttribute;
	private ghostJoin: THREE.InstancedBufferAttribute;
	private m = new THREE.Matrix4();
	private burning = new Set<number>();
	private burn = 0;

	// The falling piece: where its cells are, and where they are drawn.
	form = -1;
	readonly cells = new Float32Array(8);
	readonly shown = new Float32Array(8);
	private ghostCells = new Float32Array(8);
	readonly pieceAt = new THREE.Vector3(0, 16, 0);

	private sx = new Spring(21, 0.24);
	private sy = new Spring(25, 0.26);
	private sz = new Spring(17, 0.3);
	private rz = new Spring(17, 0.22);
	private rx = new Spring(16, 0.26);
	private ry = new Spring(13, 0.26);

	constructor() {
		const geo = blockGeometry();
		this.join = new THREE.InstancedBufferAttribute(new Float32Array((N + 8) * 4), 4);
		this.warm = new THREE.InstancedBufferAttribute(new Float32Array((N + 8) * 2), 2);
		geo.setAttribute('aJoin', this.join);
		geo.setAttribute('aHeat', this.warm);
		const mat = iron({ kind: 'block', rough: 0.4, metal: 0.5, grain: 0.16 });
		mat.envMapIntensity = 2.1;
		this.blocks = new THREE.InstancedMesh(geo, mat, N + 8);
		this.blocks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((N + 8) * 3), 3);
		this.blocks.frustumCulled = false;
		this.blocks.castShadow = this.blocks.receiveShadow = true;
		// The shadow pass knows nothing of corner signs; hand it a plain cube.
		const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
		depth.onBeforeCompile = (s) => {
			s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position * .48;');
		};
		this.blocks.customDepthMaterial = depth;

		const g = new THREE.PlaneGeometry(1, 1);
		this.ghostJoin = new THREE.InstancedBufferAttribute(new Float32Array(16), 4);
		g.setAttribute('aJoin', this.ghostJoin);
		this.ghost = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
			vertexShader: 'attribute vec4 aJoin; varying vec2 vP; varying vec4 vJ; void main() { vP = position.xy; vJ = aJoin; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
			fragmentShader: GHOST_FRAG, uniforms: { uTime: shared.uTime }, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
		}), 4);
		this.ghost.frustumCulled = false;

		const parts: THREE.BufferGeometry[] = [];
		const wall = '#6b5f63';
		for (const s of [-1, 1]) {
			parts.push(bar(0.72, H + 1.5, 2.5, 0.13, { color: wall, at: [s * (W / 2 + 0.36), H / 2 + 0.2, -0.15] }));
			parts.push(bar(0.36, H - 1.2, 0.34, 0.09, { color: '#8a7c80', at: [s * (W / 2 + 0.42), H / 2, 1.2] }));
			// Horns at the lip, and straps holding the plates together.
			parts.push(bar(1.35, 1.1, 2.9, 0.24, { color: '#7a6c70', at: [s * (W / 2 + 0.52), H + 0.55, -0.1] }));
			for (const y of [0.5, 6.7, 13.3]) {
				parts.push(bar(1.12, 1.15, 2.95, 0.17, { color: '#5a4f53', at: [s * (W / 2 + 0.46), y + 0.3, -0.15] }));
				for (const dy of [-0.26, 0.26]) parts.push(bar(0.24, 0.24, 0.2, 0.08, { color: '#968a8e', at: [s * (W / 2 + 0.46), y + 0.3 + dy, 1.4] }));
			}
		}
		// The plate behind, one strip per column so a glance finds the lane.
		for (let x = 0; x < W; x++) parts.push(bar(0.95, H + 0.6, 0.3, 0.05, { color: x & 1 ? '#2a2527' : '#231f21', ao: 0.62, at: [x - W / 2 + 0.5, H / 2 + 0.1, -1.28] }));
		for (const y of [5, 10, 15]) parts.push(bar(W, 0.07, 0.06, 0.02, { color: '#57494d', at: [0, y, -1.1] }));
		parts.push(bar(W + 2.7, 0.95, 3.3, 0.24, { color: '#74676b', at: [0, -0.48, -0.15] }));
		parts.push(bar(W + 1.5, 0.12, 0.1, 0.03, { glow: 0.66, at: [0, -0.52, 1.53] }));
		for (const s of [-1, 1]) parts.push(bar(2.6, 0.9, 3.9, 0.24, { color: '#5a4f53', at: [s * (W / 2 - 0.3), -1.05, -0.15] }));
		this.frame = new THREE.Mesh(weld(parts), iron({ kind: 'plain', rough: 0.5, metal: 0.6, grain: 0.085 }));
		this.frame.castShadow = this.frame.receiveShadow = true;
		this.group.add(this.frame, this.blocks, this.ghost);
	}

	// Rows are given bottom to top, in the letters of the pieces.
	fill(rows: readonly string[], heat = 0): void {
		this.forms.fill(-1);
		this.heat.fill(0);
		this.drop.fill(0);
		this.fall.fill(0);
		this.burning.clear();
		this.burn = 0;
		const known = new Map<string, number>();
		rows.forEach((row, y) => {
			row.split(' ').forEach((name, x) => {
				if (name === '..') return;
				if (!known.has(name)) known.set(name, this.nextId++);
				this.put(x, y, 'IOTSZJL'.indexOf(name[0]!), known.get(name)!, heat);
			});
		});
	}
	private put(x: number, y: number, form: number, id: number, heat: number): void {
		const i = y * W + x;
		this.forms[i] = form;
		this.ids[i] = id;
		this.heat[i] = heat;
		this.seed[i] = (id * 0.618) % 1;
		this.drop[i] = this.fall[i] = 0;
	}
	height(): number {
		for (let i = N - 1; i >= 0; i--) if (this.forms[i]! >= 0) return Math.floor(i / W) + 1;
		return 0;
	}

	piece(form: number, cells: readonly number[] | null, snap = false): void {
		this.form = form;
		if (!cells) return;
		this.cells.set(cells);
		if (snap) this.shown.set(cells);
		let down = 0;
		const free = () => {
			for (let i = 0; i < 8; i += 2) {
				const y = cells[i + 1]! - down - 1;
				if (y < 0 || (y < H && this.forms[y * W + cells[i]!]! >= 0)) return false;
			}
			return true;
		};
		while (free()) down++;
		for (let i = 0; i < 8; i += 2) {
			this.ghostCells[i] = cells[i]!;
			this.ghostCells[i + 1] = cells[i + 1]! - down;
		}
	}
	// Where it would land, as the lock wants it.
	landing(): number[] {
		return Array.from(this.ghostCells);
	}
	lock(cells: readonly number[], form: number): void {
		const id = this.nextId++;
		for (let i = 0; i < 8; i += 2) if (cells[i + 1]! < H) this.put(cells[i]!, cells[i + 1]!, form, id, 1);
		this.form = -1;
	}
	fullRows(): number[] {
		const out: number[] = [];
		for (let y = 0; y < H; y++) {
			let n = 0;
			for (let x = 0; x < W; x++) if (this.forms[y * W + x]! >= 0) n++;
			if (n === W) out.push(y);
		}
		return out;
	}
	// The rows begin to burn; `cut` takes them out once they are white.
	ignite(rows: readonly number[]): void {
		for (const r of rows) this.burning.add(r);
		this.burn = 0;
	}
	cut(): void {
		let to = 0;
		for (let y = 0; y < H; y++) {
			if (this.burning.has(y)) continue;
			if (to !== y) {
				for (let x = 0; x < W; x++) {
					const a = y * W + x;
					const b = to * W + x;
					this.forms[b] = this.forms[a]!;
					this.ids[b] = this.ids[a]!;
					this.heat[b] = this.heat[a]!;
					this.seed[b] = this.seed[a]!;
					this.drop[b] = this.drop[a]! + y - to;
					// Not a lift going down: the far end of a row lets go last.
					this.fall[b] = -0.4 - ((x * 7) % 5) * 0.12;
				}
			}
			to++;
		}
		for (; to < H; to++) for (let x = 0; x < W; x++) this.forms[to * W + x] = -1;
		this.burning.clear();
	}
	rise(rows: number, hole: number): void {
		for (let y = H - 1; y >= rows; y--) {
			for (let x = 0; x < W; x++) {
				const a = (y - rows) * W + x;
				const b = y * W + x;
				this.forms[b] = this.forms[a]!;
				this.ids[b] = this.ids[a]!;
				this.heat[b] = this.heat[a]!;
				this.seed[b] = this.seed[a]!;
				this.drop[b] = this.drop[a]! - rows;
				this.fall[b] = 0;
			}
		}
		for (let y = 0; y < rows; y++) {
			for (let x = 0; x < W; x++) {
				this.put(x, y, 7, this.nextId++, 0.4);
				if (x === hole) this.forms[y * W + x] = -1;
				this.drop[y * W + x] = -rows;
			}
		}
	}
	lift(rows: number): void {
		for (let i = 0; i < N; i++) if (this.forms[i]! >= 0) this.drop[i] = -rows;
	}

	kick(x: number, y: number, z: number, twist = 0, tip = 0, yaw = 0): void {
		this.sx.v += x;
		this.sy.v += y;
		this.sz.v += z;
		this.rz.v += twist;
		this.rx.v += tip;
		this.ry.v += yaw;
	}

	step(dt: number): void {
		const keep = 1 - Math.exp(-dt * 26);
		for (let i = 0; i < 8; i++) this.shown[i]! += (this.cells[i]! - this.shown[i]!) * keep;
		if (this.form >= 0) {
			let x = 0;
			let y = 0;
			for (let i = 0; i < 8; i += 2) {
				x += this.shown[i]! / 4;
				y += this.shown[i + 1]! / 4;
			}
			this.pieceAt.set(x - W / 2 + 0.5, y + 0.5, 0.4);
		}
		if (this.burning.size) this.burn += dt;
		for (let i = 0; i < N; i++) {
			if (this.forms[i]! < 0) continue;
			if (this.burning.has(Math.floor(i / W))) {
				// Runs out from the middle of the row.
				const lag = Math.abs((i % W) - 4.5) * 0.011;
				this.heat[i] = Math.max(this.heat[i]!, clamp((this.burn - lag) / 0.1) * 1.12);
			} else if (this.heat[i]! > 0) this.heat[i] = Math.max(0, this.heat[i]! - (dt / COOL) * (this.heat[i]! > 0.75 ? 2.2 : 0.8));
			const d = this.drop[i]!;
			if (d > 0) {
				this.fall[i]! += 95 * dt;
				this.drop[i] = d - Math.max(0, this.fall[i]!) * dt;
				if (this.drop[i]! <= 0) {
					this.drop[i] = this.fall[i]! > 9 ? 0.001 : 0;
					this.fall[i]! *= -0.16;
				}
			} else if (d < 0) this.drop[i] = d > -0.01 ? 0 : d * Math.exp(-dt * 13);
		}
		this.group.position.set(this.sx.step(dt), this.sy.step(dt), this.sz.step(dt));
		this.group.rotation.set(this.rx.step(dt), this.ry.step(dt), this.rz.step(dt));
	}

	write(): void {
		const { blocks, join, warm } = this;
		const color = blocks.instanceColor!;
		let n = 0;
		const same = (x: number, y: number, id: number) => (x >= 0 && x < W && y >= 0 && y < H && this.forms[y * W + x]! >= 0 && this.ids[y * W + x] === id ? 1 : 0);
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const i = y * W + x;
				const form = this.forms[i]!;
				if (form < 0) continue;
				const id = this.ids[i]!;
				this.m.makeTranslation(x - W / 2 + 0.5, y + 0.5 + this.drop[i]!, -0.5);
				blocks.setMatrixAt(n, this.m);
				join.setXYZW(n, same(x, y + 1, id), same(x + 1, y, id), same(x, y - 1, id), same(x - 1, y, id));
				warm.setXY(n, this.heat[i]!, this.seed[i]!);
				const c = STEEL[form]!;
				color.setXYZ(n, c.r, c.g, c.b);
				n++;
			}
		}
		this.ghost.visible = this.form >= 0;
		if (this.form >= 0) {
			const c = STEEL[this.form]!;
			for (let i = 0; i < 8; i += 2) {
				let up = 0;
				let right = 0;
				let down = 0;
				let left = 0;
				for (let k = 0; k < 8; k += 2) {
					const dx = this.cells[k]! - this.cells[i]!;
					const dy = this.cells[k + 1]! - this.cells[i + 1]!;
					if (dx === 0 && dy === 1) up = 1;
					if (dx === 1 && dy === 0) right = 1;
					if (dx === 0 && dy === -1) down = 1;
					if (dx === -1 && dy === 0) left = 1;
				}
				this.m.makeTranslation(this.shown[i]! - W / 2 + 0.5, this.shown[i + 1]! + 0.5, -0.4);
				blocks.setMatrixAt(n, this.m);
				join.setXYZW(n, up, right, down, left);
				warm.setXY(n, 0.93, 0.3);
				color.setXYZ(n, c.r, c.g, c.b);
				n++;
				this.m.makeTranslation(this.ghostCells[i]! - W / 2 + 0.5, this.ghostCells[i + 1]! + 0.5, -0.45);
				this.ghost.setMatrixAt(i / 2, this.m);
				this.ghostJoin.setXYZW(i / 2, up, right, down, left);
			}
			this.ghost.instanceMatrix.needsUpdate = this.ghostJoin.needsUpdate = true;
		}
		blocks.count = n;
		blocks.instanceMatrix.needsUpdate = join.needsUpdate = warm.needsUpdate = color.needsUpdate = true;
	}
}

const JET_VERT = /* glsl */ `
${COMMON}
uniform float uRise, uAge; varying vec2 vQ; varying vec3 vN, vV;
void main() {
	float up = position.y; // 0..1
	float y = up * uRise;
	float n1 = texture2D(uNoise, vec2(position.x * .06 + position.z * .05, y * .022 - uAge * .9)).z;
	float n2 = texture2D(uNoise, vec2(position.x * .13 - position.z * .09 + .4, y * .06 - uAge * 1.7)).z;
	float head = smoothstep(1., .8, up);
	float r = mix(1., .55, smoothstep(0., .5, up)) * (.55 + n1 * .62 + n2 * .3) * mix(.15, 1., head);
	r *= 1.12 + .35 * exp(-y * .7);
	vec3 p = vec3(position.x * r * 4.7, y - .3 + (n2 - .5) * 1.6 * up, position.z * r * 1.15);
	vQ = vec2(atan(position.x, position.z), y);
	vN = normalMatrix * normalize(vec3(position.x, .1, position.z * 2.));
	vec4 mv = modelViewMatrix * vec4(p, 1.); vV = -mv.xyz;
	gl_Position = projectionMatrix * mv;
}`;
const JET_FRAG = /* glsl */ `
${COMMON}
uniform float uHot, uAge; varying vec2 vQ; varying vec3 vN, vV;
void main() {
	float a = grain(vec2(vQ.x * .21, vQ.y * .024 - uAge * .85)).z;
	float b = grain(vec2(vQ.x * .5 + .3, vQ.y * .07 - uAge * 1.6) + a * .1).z;
	float face = clamp(dot(normalize(vN), normalize(vV)), 0., 1.);
	float c = grain(vec2(vQ.x * 1.1, vQ.y * .035 - uAge * 2.1) + b * .12).z;
	float t = (.2 + a * .42 + b * .3 + c * .34) * mix(.5, 1.05, face) * uHot;
	t -= smoothstep(6., 26., vQ.y) * .16;
	if (t < .3) discard;
	gl_FragColor = vec4(ember(t) * 1.1, 1.);
}`;

// Metal bursting up out of the floor of the well.
export class Jet {
	readonly mesh: THREE.Mesh;
	private age = 9;
	private height = 27;
	private u = { ...shared, uRise: { value: 0 }, uHot: { value: 1 }, uAge: { value: 0 } };
	constructor() {
		const geo = new THREE.CylinderGeometry(1, 1, 1, 30, 44, true).translate(0, 0.5, 0);
		this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: JET_VERT, fragmentShader: JET_FRAG, uniforms: this.u, side: THREE.DoubleSide }));
		this.mesh.frustumCulled = false;
		this.mesh.visible = false;
		this.mesh.position.z = -0.35;
	}
	fire(height: number): void {
		this.height = height;
		this.age = 0;
	}
	get power(): number {
		return this.age < 0.75 ? Math.min(1, this.age / 0.07) * (1 - this.age / 0.75) : 0;
	}
	step(dt: number): void {
		this.age += dt;
		const t = this.age;
		this.mesh.visible = t < 0.8;
		this.u.uAge.value = t;
		this.u.uRise.value = this.height * (1 - (1 - clamp(t / 0.17)) ** 3) * (1 - clamp((t - 0.4) / 0.4) ** 2);
		this.u.uHot.value = 1.12 - clamp((t - 0.22) / 0.55) * 0.6;
	}
}
