import * as THREE from 'three';
import type { FrameView } from '../core/api';
import { HEIGHT, HIDDEN, PREVIEWS } from '../core/types';
import { BoardModel, shapeHeight, SHAPES, shapeWidth } from '../stage/model';
import type { Rect } from '../stage/types';
import { COMMON, shared } from './glsl';
import { iron } from './iron';
import { chase, clamp, mix, Spring } from './math';
import { bar, blockGeometry, weld } from './solid';

export const W = 10;
export const H = 20;
const SIDE = 4 * (2 + PREVIEWS); // The piece, the hold and the next ones.
const BURNING = 40;
const GARBAGE = 7;
const FROZEN = 16;

// What a block is, as the shader reads it.
const PLAIN = 0;
const FALLING = 1;
const ICE = 2;
const DULL = 3;
const SLAG = 4;

// The page's own seven, and slag. I O T S Z J L.
export const STEEL = ['#35c9e0', '#ffcf3f', '#b565e8', '#5fcf57', '#f0443a', '#4a7df0', '#ff8f2b', '#8d8083'].map((c) => new THREE.Color(c));

const WHITE = new THREE.Color('#ffffff');

const FLAT_VERT = 'varying vec2 vP; varying vec3 vWPos; void main() { vP = uv; vec4 w = modelMatrix * vec4(position, 1.); vWPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

const GHOST_FRAG = /* glsl */ `
varying vec2 vP; varying vec4 vJ; uniform vec3 uTone;
void main() {
	vec2 d = vec2(vP.x > 0. ? mix(.5 - vP.x, 1., vJ.y) : mix(.5 + vP.x, 1., vJ.w), vP.y > 0. ? mix(.5 - vP.y, 1., vJ.x) : mix(.5 + vP.y, 1., vJ.z));
	float e = min(d.x, d.y);
	float line = smoothstep(.015, .035, e) * smoothstep(.15, .13, e);
	gl_FragColor = vec4(uTone * (line * 1.5 + .13), mix(.28, .96, line));
}`;

// Rows on their way in: a tube down the cheek of the well that metal rises in.
const GAUGE_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos; uniform float uFill, uAlarm;
void main() {
	float y = vP.y * 20.;
	float slosh = (grain(vec2(vP.x * .2, uTime * .21)).z - .5) * .5 * min(uFill, 1.);
	float in_ = smoothstep(.03, -.03, y - uFill - slosh);
	float across = 1. - abs(vP.x * 2. - 1.);
	float notch = smoothstep(.0, .09, abs(fract(y + .5) - .5));
	float beat = .82 + .18 * sin(uTime * 9. - y * .8);
	vec3 metal = mix(vec3(1.5, .05, .06), vec3(4.6, 1.1, .3), smoothstep(.2, 1., across) * beat);
	vec3 glass = vec3(.012, .009, .01) + vec3(.05, .045, .05) * smoothstep(.75, .6, across) + vec3(.6, .02, .05) * uAlarm;
	gl_FragColor = vec4(mix(glass, metal * notch, in_), 1.);
}`;

// What is wrong with the well, painted on its back wall and never in front of
// a block.
const VEIL_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos; uniform float uHeavy, uDanger, uStack, uAlarm, uCold;
void main() {
	vec2 at = vP * vec2(10., 20.);
	float side = exp(-min(at.x, 10. - at.x) * 1.5);
	vec3 col = vec3(1.7, .12, .015) * side * uDanger * smoothstep(uStack + 1.5, uStack - 3., at.y) * .8;
	col += vec3(2.6, .03, .12) * (side + exp(-min(at.y, 20. - at.y) * 1.3)) * uAlarm;
	col += vec3(.06, .3, .44) * (side * .8 + exp(-at.y * .4) * .5) * uCold;
	// Weights coming down every other lane.
	vec2 c = vec2(fract(at.x) - .5, fract(at.y * .25 + uTime * 1.1 + fract(sin(floor(at.x) * 12.99) * 43758.5)) * 4.);
	float arrow = smoothstep(.06, .0, abs(c.y - 1. - abs(c.x) * 1.1) - .22) * step(abs(c.x), .36);
	col += vec3(.3, .24, .25) * arrow * uHeavy;
	gl_FragColor = vec4(col, 1.);
}`;

const FOG_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos; uniform float uShut;
void main() {
	float a = grain(vWPos.xy * .035 + vec2(uTime * .02, -uTime * .05)).z;
	float b = grain(vWPos.xy * .09 + vec2(-uTime * .03, -uTime * .08) + a * .2).z;
	float body = smoothstep(.02, .16, uShut * 1.3 - (1. - vP.y) * .3 - .02);
	vec2 e = min(vP, 1. - vP);
	float edge = smoothstep(0., .05, min(e.x, e.y * 2.));
	gl_FragColor = vec4(mix(vec3(.035, .03, .032), vec3(.2, .165, .155), a * .55 + b * .6), smoothstep(.0, .8, body * edge));
}`;

const flat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
	new THREE.ShaderMaterial({ vertexShader: FLAT_VERT, fragmentShader, uniforms: { ...shared, ...uniforms }, ...extra });

// The board: a trough of thick iron, and everything lying in it. It draws
// what the sim says is there and decides nothing.
export class Well {
	readonly group = new THREE.Group();
	readonly home = new THREE.Vector3();
	readonly model = new BoardModel();
	private blocks: THREE.InstancedMesh;
	private ghost: THREE.InstancedMesh;
	private frame: THREE.Mesh;
	private slots: THREE.Mesh | null = null;
	private bars: THREE.Mesh | null = null;
	private fog: THREE.Mesh | null = null;
	private shutters: THREE.InstancedMesh | null = null;
	private ice: THREE.InstancedMesh | null = null;
	private metal = iron({ kind: 'plain', rough: 0.5, metal: 0.6, grain: 0.085 });
	private join: THREE.InstancedBufferAttribute;
	private warm: THREE.InstancedBufferAttribute;
	private ghostJoin: THREE.InstancedBufferAttribute;
	private tone = { value: new THREE.Color() };
	private g = { uFill: { value: 0 }, uAlarm: { value: 0 } };
	private v = { uHeavy: { value: 0 }, uDanger: { value: 0 }, uStack: { value: 0 }, uAlarm: this.g.uAlarm, uCold: { value: 0 } };
	private f = { uShut: { value: 0 } };
	private haze = flat(FOG_FRAG, this.f, { transparent: true, depthWrite: false });
	private veil: THREE.Mesh;
	private m = new THREE.Matrix4();
	private count = 0;
	private last: THREE.InstancedBufferAttribute[];

	private at = new Int32Array(8);
	private under = new Int32Array(8);
	private shape = new Int32Array(8);
	private pieceId = -1;
	private simFrame = -1;
	private wasY = 0;
	private nowY = 0;
	readonly pieceAt = new THREE.Vector3(0, 16, 0);
	falling = false;
	private hold: Rect | null = null; // In cells, from the middle of the board's foot.
	private next: Rect | null = null;
	private burning: { rows: number[]; cells: number[]; age: number } = { rows: [], cells: [], age: 9 };
	private seals = new Float32Array(W);
	private sealing = new Float32Array(W);
	private barred = new Spring(16, 0.5);
	private gaugeHold = 0;
	height = 0;

	private sx = new Spring(21, 0.24);
	private sy = new Spring(25, 0.26);
	private sz = new Spring(17, 0.3);
	private rz = new Spring(17, 0.22);
	private rx = new Spring(16, 0.26);
	private ry = new Spring(13, 0.26);

	constructor(private readonly rival = false) {
		const room = HEIGHT * W + SIDE + BURNING;
		const geo = blockGeometry();
		this.join = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4);
		this.warm = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
		geo.setAttribute('aJoin', this.join);
		geo.setAttribute('aHeat', this.warm);
		const mat = iron({ kind: 'block', rough: 0.42, metal: 0.25, grain: 0.16 });
		mat.envMapIntensity = 1.5;
		this.blocks = new THREE.InstancedMesh(geo, mat, room);
		this.blocks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
		this.blocks.frustumCulled = false;
		this.blocks.castShadow = this.blocks.receiveShadow = true;
		// The shadow pass knows nothing of corner signs; hand it a plain cube.
		const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
		depth.onBeforeCompile = (s) => {
			s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position * .48;');
		};
		this.blocks.customDepthMaterial = depth;
		this.last = [this.join, this.warm, this.blocks.instanceMatrix, this.blocks.instanceColor];
		for (const a of this.last) a.setUsage(THREE.DynamicDrawUsage);

		const g = new THREE.PlaneGeometry(1, 1);
		this.ghostJoin = new THREE.InstancedBufferAttribute(new Float32Array(16), 4);
		g.setAttribute('aJoin', this.ghostJoin);
		this.ghost = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
			vertexShader: 'attribute vec4 aJoin; varying vec2 vP; varying vec4 vJ; void main() { vP = position.xy; vJ = aJoin; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
			fragmentShader: GHOST_FRAG, uniforms: { uTone: this.tone }, depthWrite: false, transparent: true,
		}), 4);
		this.ghost.frustumCulled = false;
		this.ghost.renderOrder = 1;

		const parts: THREE.BufferGeometry[] = [];
		const wall = '#6b5f63';
		for (const s of [-1, 1]) {
			parts.push(bar(0.5, H + 1.3, 2.3, 0.12, { color: wall, at: [s * (W / 2 + 0.26), H / 2 + 0.1, -0.15] }));
			// Horns at the lip, and straps holding the plates together.
			parts.push(bar(0.86, 0.95, 2.6, 0.2, { color: '#7a6c70', at: [s * (W / 2 + 0.3), H + 0.3, -0.1] }));
			for (const y of [0.5, 6.7, 13.3]) parts.push(bar(0.8, 1.05, 2.55, 0.15, { color: '#5a4f53', at: [s * (W / 2 + 0.3), y + 0.3, -0.15] }));
		}
		// The plate behind, one strip per column so a glance finds the lane.
		for (let x = 0; x < W; x++) parts.push(bar(0.95, H + 0.4, 0.3, 0.05, { color: x & 1 ? '#262123' : '#1b1719', ao: 0.55, at: [x - W / 2 + 0.5, H / 2, -1.28] }));
		for (const y of [5, 10, 15]) parts.push(bar(W, 0.06, 0.06, 0.02, { color: '#4c4044', at: [0, y, -1.1] }));
		parts.push(bar(W + 1.9, 0.9, 2.9, 0.22, { color: '#74676b', at: [0, -0.46, -0.15] }));
		parts.push(bar(W + 0.8, 0.12, 0.1, 0.03, { glow: 0.66, at: [0, -0.5, 1.32] }));
		if (!rival) for (const s of [-1, 1]) parts.push(bar(2.4, 0.7, 3.3, 0.2, { color: '#5a4f53', at: [s * (W / 2 - 0.4), -1.02, -0.15] }));
		this.frame = new THREE.Mesh(weld(parts), this.metal);
		this.frame.castShadow = this.frame.receiveShadow = true;

		const gauge = new THREE.Mesh(new THREE.PlaneGeometry(0.3, H), flat(GAUGE_FRAG, this.g));
		gauge.position.set(-W / 2 - 0.27, H / 2, 1.16);
		this.veil = new THREE.Mesh(new THREE.PlaneGeometry(W, H), flat(VEIL_FRAG, this.v, { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
		this.veil.position.set(0, H / 2, -1.08);
		this.group.add(this.frame, this.blocks, this.ghost, gauge, this.veil);
		if (rival) return;

		const slab: THREE.BufferGeometry[] = [];
		for (let i = 0; i < 5; i++) {
			slab.push(bar(0.94, 3.86, 1, 0.12, { color: '#6b5f63', at: [0, i * 4 + 2, 0] }));
			slab.push(bar(0.42, 0.42, 0.2, 0.05, { color: '#200808', glow: 0.5, at: [0, i * 4 + 2, 0.5], turn: [0, 0, Math.PI / 4] }));
		}
		this.shutters = new THREE.InstancedMesh(weld(slab), this.metal, W);
		this.shutters.frustumCulled = false;
		const blade = bar(1, 1, 1, 0.3, { color: '#a5dcec' });
		this.ice = new THREE.InstancedMesh(blade, this.metal, 26);
		this.ice.frustumCulled = false;
		this.group.add(this.shutters, this.ice);
	}

	dispose(): void {
		this.blocks.dispose();
		this.ghost.dispose();
		this.shutters?.dispose();
		this.ice?.dispose();
		this.haze.dispose();
		this.group.traverse((o) => {
			if (!(o instanceof THREE.Mesh)) return;
			o.geometry.dispose();
			(o.material as THREE.Material).dispose();
		});
	}

	reset(): void {
		this.model.reset();
		this.pieceId = this.simFrame = -1;
		this.burning.age = 9;
		this.seals.fill(0);
		this.sealing.fill(0);
		this.gaugeHold = this.g.uFill.value = this.g.uAlarm.value = 0;
		for (const u of [this.v.uHeavy, this.v.uDanger, this.v.uCold, this.f.uShut]) u.value = 0;
		for (const s of [this.sx, this.sy, this.sz, this.rx, this.ry, this.rz, this.barred]) s.set(0);
	}

	// Hold and next, each cast to the place the page left for it.
	fit(board: Rect, hold: Rect | null, next: Rect | null): void {
		const cell = board.w / W;
		const own = (r: Rect | null): Rect | null =>
			r && { x: (r.x + r.w / 2 - board.x - board.w / 2) / cell, y: (board.y + board.h - r.y - r.h / 2) / cell, w: r.w / cell, h: r.h / cell };
		this.hold = own(hold);
		this.next = own(next);
		for (const old of [this.slots, this.bars, this.fog]) {
			if (!old) continue;
			old.removeFromParent();
			old.geometry.dispose();
		}
		this.slots = this.bars = this.fog = null;
		const parts: THREE.BufferGeometry[] = [];
		for (const r of [this.hold, this.next]) {
			if (!r) continue;
			const t = 0.26;
			parts.push(bar(r.w - 0.2, r.h - 0.2, 0.3, 0.05, { color: '#1d191b', ao: 0.7, at: [r.x, r.y, -1] }));
			for (const s of [-1, 1]) {
				parts.push(bar(t, r.h, 1.5, 0.09, { color: '#6b5f63', at: [r.x + s * (r.w / 2 - t / 2), r.y, -0.4] }));
				parts.push(bar(r.w - t, t, 1.4, 0.09, { color: s > 0 ? '#7a6c70' : '#5a4f53', at: [r.x, r.y + s * (r.h / 2 - t / 2), -0.4] }));
			}
		}
		if (parts.length) {
			this.slots = new THREE.Mesh(weld(parts), this.metal);
			this.slots.castShadow = this.slots.receiveShadow = true;
			this.group.add(this.slots);
		}
		if (this.hold) {
			const r = this.hold;
			const n = Math.max(3, Math.round(r.w));
			const rods = Array.from({ length: n }, (_, i) => bar(0.24, r.h - 0.4, 0.24, 0.07, { color: '#9b8d91', at: [((i + 0.5) / n - 0.5) * (r.w - 0.5), -(r.h - 0.4) / 2, 0] }));
			rods.push(bar(r.w - 0.3, 0.42, 0.34, 0.08, { color: '#7a6c70', at: [0, -r.h / 2, 0.12] }));
			this.bars = new THREE.Mesh(weld(rods), this.metal);
			this.bars.position.set(r.x, r.y + r.h / 2 - 0.2, 0.5);
			this.group.add(this.bars);
		}
		if (this.next) {
			// The very next piece stays in sight; only what follows it is lost.
			const r = this.next;
			const down = r.h >= r.w;
			const w = down ? r.w - 0.3 : (r.w * (PREVIEWS - 1)) / PREVIEWS - 0.15;
			const h = down ? (r.h * (PREVIEWS - 1)) / PREVIEWS - 0.15 : r.h - 0.3;
			this.fog = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.haze);
			this.fog.position.set(r.x + (down ? 0 : (r.w - w) / 2 - 0.15), r.y - (down ? (r.h - h) / 2 - 0.15 : 0), 0.55);
			this.fog.renderOrder = 2;
			this.group.add(this.fog);
		}
	}

	// Rows go white for a moment where they stood, while the board is already
	// the next one.
	burn(rows: number[], cells: number[]): void {
		this.burning = { rows: [...rows], cells: [...cells], age: 0 };
	}
	// Keep the metal down until what was thrown at it has arrived.
	await(seconds: number): void {
		this.gaugeHold = seconds;
	}
	pour(): void {
		this.gaugeHold = 0;
	}
	drain(rows: number): void {
		this.g.uFill.value = Math.max(0, this.g.uFill.value - rows);
	}
	get gauge(): number {
		return this.g.uFill.value;
	}

	kick(x: number, y: number, z: number, twist = 0, tip = 0, yaw = 0): void {
		this.sx.v += x;
		this.sy.v += y;
		this.sz.v += z;
		this.rz.v += twist;
		this.rx.v += tip;
		this.ry.v += yaw;
	}

	private n = 0;
	private put(x: number, y: number, z: number, size: number, up: number, right: number, down: number, left: number, heat: number, seed: number, look: number, form: number, squash = 1): void {
		const i = this.n++;
		const e = this.m.elements;
		e[0] = e[10] = size;
		e[5] = size * squash;
		e[12] = x;
		e[13] = y;
		e[14] = z;
		this.blocks.setMatrixAt(i, this.m);
		this.join.setXYZW(i, up, right, down, left);
		this.warm.setXYZ(i, heat, seed, look);
		const c = STEEL[form] ?? STEEL[GARBAGE]!;
		this.blocks.instanceColor!.setXYZ(i, c.r, c.g, c.b);
	}
	// Four loose cells that know which of the others they touch.
	private four(cells: ArrayLike<number>, x: number, y: number, z: number, size: number, look: number, form: number, heat = 0): void {
		for (let i = 0; i < 8; i += 2) {
			let mask = 0;
			for (let k = 0; k < 8; k += 2) {
				const dx = cells[k]! - cells[i]!;
				const dy = cells[k + 1]! - cells[i + 1]!;
				if (!dx && dy === -1) mask |= 1;
				if (dx === 1 && !dy) mask |= 2;
				if (!dx && dy === 1) mask |= 4;
				if (dx === -1 && !dy) mask |= 8;
			}
			this.put(x + cells[i]! * size, y - cells[i + 1]! * size, z, size, mask & 1, (mask >> 1) & 1, (mask >> 2) & 1, (mask >> 3) & 1, heat, 0.3, look, form);
		}
	}

	// `dt` is real time: the board is never held back by what the room does.
	draw(view: FrameView | null, alpha: number, dt: number, ghosts: boolean): void {
		const { model, g, v } = this;
		this.n = 0;
		this.falling = false;
		this.ghost.visible = false;
		if (view) {
			model.sync(this.rival ? (i) => view.int('duelBoard', i) : (i) => view.int('board', i));
			model.step(dt);
			this.cells();
			if (!this.rival) {
				this.piece(view, alpha, ghosts);
				this.side(view);
			}
			this.gaugeHold = Math.max(0, this.gaugeHold - dt);
			const pending = Math.min(H, view.int(this.rival ? 'duelPending' : 'pending'));
			if (this.gaugeHold === 0 || pending < g.uFill.value) g.uFill.value = chase(g.uFill.value, pending, 18, dt);
		}
		const on = view && !this.rival ? view : null;
		this.height = on ? on.int('stack') : 0;
		const risk = clamp((this.height - 9) / 9);
		v.uStack.value = this.height;
		v.uDanger.value = chase(v.uDanger.value, risk * (0.8 + 0.2 * Math.sin(shared.uTime.value * 6.5)), 5, dt);
		v.uHeavy.value = chase(v.uHeavy.value, on?.int('heavy') ? 1 : 0, 6, dt);
		v.uCold.value = chase(v.uCold.value, on?.int('coldIron') ? 1 : 0, 4, dt);
		this.veil.visible = v.uDanger.value + v.uHeavy.value + v.uCold.value + v.uAlarm.value > 0.02;
		this.trouble(on, dt);

		this.blocks.count = this.n;
		for (const a of this.last) {
			a.needsUpdate = true;
			a.clearUpdateRanges();
			a.addUpdateRange(0, Math.max(1, this.n) * a.itemSize);
		}
		this.count = this.n;
		this.group.position.set(this.home.x + this.sx.step(dt), this.home.y + this.sy.step(dt), this.home.z + this.sz.step(dt));
		this.group.rotation.set(this.rx.step(dt), this.ry.step(dt), this.rz.step(dt));
		if (this.burning.age < 9) this.burning.age += dt;
	}
	set alarm(k: number) {
		this.g.uAlarm.value = k;
	}
	get drawn(): number {
		return this.count;
	}

	private cells(): void {
		const { model } = this;
		const { forms, ids, heat, slide, masks, raw } = model;
		for (let row = this.rival ? HIDDEN : 0; row < HEIGHT; row++) {
			const y = HEIGHT - 0.5 - row - slide[row]!;
			for (let x = 0; x < W; x++) {
				const i = row * W + x;
				const form = forms[i]!;
				if (form < 0) continue;
				const mask = masks[i]!;
				const look = raw[i]! & FROZEN && raw[i]! >= 0 ? ICE : form === GARBAGE ? SLAG : PLAIN;
				this.put(x - W / 2 + 0.5, y, -0.5, 1, mask & 1, (mask >> 1) & 1, (mask >> 2) & 1, (mask >> 3) & 1, heat[i]!, (ids[i]! * 0.618) % 1, look, form);
			}
		}
		const { burning } = this;
		const gone = burning.age / 0.13;
		if (gone >= 1) return;
		burning.rows.slice(0, BURNING / W).forEach((row, r) => {
			for (let x = 0; x < W; x++) {
				const k = clamp(gone * 1.4 - Math.abs(x - 4.5) * 0.08);
				if (k < 1) this.put(x - W / 2 + 0.5, HEIGHT - 0.5 - row, -0.2, 1, 0, 1, 0, 1, 1, 0.4, PLAIN, burning.cells[r * W + x]! & 7, 1 - k * k);
			}
		});
	}

	private piece(view: FrameView, alpha: number, ghosts: boolean): void {
		const { at, under, shape } = this;
		const form = view.int('form');
		if (form < 0 || view.int('phase') > 2) {
			this.pieceId = -1;
			return;
		}
		let left = 99;
		let top = 99;
		let cx = 0;
		let cy = 0;
		for (let i = 0; i < 8; i++) at[i] = view.int('pieceCells', i);
		for (let i = 0; i < 8; i += 2) {
			left = Math.min(left, at[i]!);
			top = Math.min(top, at[i + 1]!);
			cx += at[i]! / 4;
			cy += at[i + 1]! / 4;
		}
		let same = view.int('pieceId') === this.pieceId;
		for (let i = 0; i < 8; i++) {
			const local = at[i]! - (i & 1 ? top : left);
			if (local !== shape[i]) same = false;
			shape[i] = local;
		}
		// Only a fall of its own is smoothed. Anything the player's thumb did is there at
		// once, or the controls feel like they are under water.
		const frame = view.int('frame');
		if (!same || top < this.nowY || view.int('soft')) this.wasY = this.nowY = top;
		else if (frame !== this.simFrame) {
			this.wasY = this.nowY;
			this.nowY = top;
		}
		this.pieceId = view.int('pieceId');
		this.simFrame = frame;
		const y = this.wasY + (this.nowY - this.wasY) * clamp(alpha);
		this.four(shape, left - W / 2 + 0.5, HEIGHT - 0.5 - y, -0.4, 1, FALLING, form, 0.3);
		this.pieceAt.set(cx - W / 2 + 0.5, HEIGHT - 0.5 - (cy + y - top), 0.4);
		shared.uLamp.value.set(this.pieceAt.x, this.pieceAt.y);
		this.falling = true;
		if (!ghosts) return;
		this.ghost.visible = true;
		this.tone.value.copy(STEEL[form]!).lerp(WHITE, 0.07);
		for (let i = 0; i < 8; i++) under[i] = view.int('ghostCells', i);
		for (let i = 0; i < 8; i += 2) {
			let mask = 0;
			for (let k = 0; k < 8; k += 2) {
				const dx = under[k]! - under[i]!;
				const dy = under[k + 1]! - under[i + 1]!;
				if (!dx && dy === -1) mask |= 1;
				if (dx === 1 && !dy) mask |= 2;
				if (!dx && dy === 1) mask |= 4;
				if (dx === -1 && !dy) mask |= 8;
			}
			this.m.makeTranslation(under[i]! - W / 2 + 0.5, HEIGHT - 0.5 - under[i + 1]!, -0.42);
			this.ghost.setMatrixAt(i / 2, this.m);
			this.ghostJoin.setXYZW(i / 2, mask & 1, (mask >> 1) & 1, (mask >> 2) & 1, (mask >> 3) & 1);
		}
		this.m.identity();
		this.ghost.instanceMatrix.needsUpdate = this.ghostJoin.needsUpdate = true;
	}

	private side(view: FrameView): void {
		const show = (form: number, x: number, y: number, w: number, h: number, look: number) => {
			if (form < 0) return;
			const size = Math.min(w / 4.9, h / 2.9);
			this.four(SHAPES[form]!, x - ((shapeWidth(form) - 1) / 2) * size, y + ((shapeHeight(form) - 1) / 2) * size, -0.35, size, look, form);
		};
		const { hold, next } = this;
		if (hold) show(view.int('hold'), hold.x, hold.y, hold.w, hold.h, view.int('holdLocked') ? DULL : PLAIN);
		if (!next) return;
		const down = next.h >= next.w;
		for (let i = 0; i < PREVIEWS; i++) {
			const w = down ? next.w : next.w / PREVIEWS;
			const h = down ? next.h / PREVIEWS : next.h;
			show(view.int('next', i), next.x + (down ? 0 : (i + 0.5) * w - next.w / 2), next.y + (down ? next.h / 2 - (i + 0.5) * h : 0), w, h, PLAIN);
		}
	}

	// Everything a foe can do to it.
	private trouble(view: FrameView | null, dt: number): void {
		const { shutters, ice, fog, bars, m } = this;
		if (!shutters || !ice) return;
		const mask = view?.int('sealed') ?? 0;
		let n = 0;
		for (let x = 0; x < W; x++) {
			const on = (mask >> x) & 1;
			// Dropped like a blade, hauled back up.
			if (on) {
				this.sealing[x]! += dt * 14;
				this.seals[x] = Math.min(1, this.seals[x]! + this.sealing[x]! * dt * 3);
			} else {
				this.sealing[x] = 0;
				this.seals[x] = chase(this.seals[x]!, 0, 12, dt);
			}
			const k = this.seals[x]!;
			if (k < 0.02) continue;
			// Behind the blocks: what is already in the column is still there to read.
			m.makeScale(1, k, 0.4).setPosition(x - W / 2 + 0.5, H * (1 - k), -0.92);
			shutters.setMatrixAt(n++, m);
		}
		shutters.count = n;
		shutters.visible = n > 0;
		shutters.instanceMatrix.needsUpdate = n > 0;

		const cold = this.v.uCold.value;
		ice.visible = cold > 0.02;
		if (ice.visible) {
			for (let i = 0; i < 26; i++) {
				const s = i & 1 ? 1 : -1;
				const long = (0.5 + ((i * 37) % 11) / 11) * cold;
				m.makeRotationZ(s * (0.5 + ((i * 13) % 7) * 0.06)).scale(new THREE.Vector3(0.34, long * 1.5, 0.5)).setPosition(s * (W / 2 - 0.02), (Math.floor(i / 2) + 0.4) * (H / 13), -0.95);
				ice.setMatrixAt(i, m);
			}
			ice.instanceMatrix.needsUpdate = true;
		}
		m.identity();

		this.f.uShut.value = chase(this.f.uShut.value, view?.int('fog') ? 1 : 0, 6, dt);
		if (fog) fog.visible = this.f.uShut.value > 0.02;
		this.barred.to = view?.int('holdBarred') ? 1 : 0;
		const shut = clamp(this.barred.step(dt), 0, 1.08);
		if (bars) {
			bars.visible = shut > 0.02;
			bars.scale.y = mix(0.02, 1, shut);
		}
	}
}

const JET_VERT = /* glsl */ `
${COMMON}
uniform float uRise, uBase, uAge; varying vec2 vQ; varying vec3 vN, vV;
void main() {
	float up = position.y; // 0..1
	float y = mix(uBase, uRise, up);
	float n1 = texture2D(uNoise, vec2(position.x * .06 + position.z * .05, y * .022 - uAge * .9)).z;
	float n2 = texture2D(uNoise, vec2(position.x * .13 - position.z * .09 + .4, y * .06 - uAge * 1.7)).z;
	float head = smoothstep(1., .8, up);
	float r = mix(1., .55, smoothstep(0., .5, up)) * (.55 + n1 * .62 + n2 * .3) * mix(.15, 1., head);
	r *= 1.12 + .35 * exp(-y * .7);
	vec3 p = vec3(position.x * r * 4.7, y - .3 + (n2 - .5) * 1.6 * up, position.z * r * .45);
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

// Metal bursting up out of the floor. `quick` is the one inside the well: it
// is up and out of the top before the next piece needs the room.
export class Jet {
	readonly mesh: THREE.Mesh;
	private age = 9;
	private height = 27;
	private u = { ...shared, uRise: { value: 0 }, uBase: { value: 0 }, uHot: { value: 1 }, uAge: { value: 0 } };
	constructor(private readonly quick: boolean) {
		const geo = new THREE.CylinderGeometry(1, 1, 1, 30, 44, true).translate(0, 0.5, 0);
		this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: JET_VERT, fragmentShader: JET_FRAG, uniforms: this.u, side: THREE.DoubleSide }));
		this.mesh.frustumCulled = false;
		this.mesh.visible = false;
	}
	fire(height: number): void {
		this.height = height;
		this.age = 0;
	}
	stop(): void {
		this.age = 9;
		this.mesh.visible = false;
	}
	get power(): number {
		return this.age < 0.6 ? Math.min(1, this.age / 0.05) * (1 - this.age / 0.6) : 0;
	}
	step(dt: number): void {
		this.age += dt;
		const t = this.age;
		const { u, quick, height } = this;
		this.mesh.visible = t < (quick ? 0.17 : 0.8);
		u.uAge.value = t;
		u.uRise.value = height * (1 - (1 - clamp(t / (quick ? 0.055 : 0.17))) ** 3) * (quick ? 1 : 1 - clamp((t - 0.4) / 0.4) ** 2);
		u.uBase.value = quick ? height * clamp((t - 0.03) / 0.13) ** 1.3 : 0;
		u.uHot.value = 1.12 - clamp((t - 0.22) / 0.55) * 0.6;
	}
}
