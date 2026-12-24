import { autoDetectRenderer, Container, Rectangle, Texture, type WebGLRenderer } from 'pixi.js';
import { AdvancedBloomFilter } from 'pixi-filters/advanced-bloom';
import type { FrameView } from '../core/api';
import { type CoreEvent, HEIGHT, HIDDEN, INTENTS, type IntentId, PREVIEWS, type RoomInfo, WIDTH } from '../core/types';
import { Background } from './background';
import { FX } from './effects.glsl';
import { Effects, makeFxQuad, setFx } from './effects';
import { Front } from './front';
import { BoardModel, shapeHeight, shapeWidth } from './model';
import { makeSquare } from './quad';
import { Shake } from './shake';
import { Sheet } from './sheet';
import { type Bolt, LOOK_ALARM, LOOK_CHIP, LOOK_COAL, LOOK_COOL, LOOK_EMBER, LOOK_SMOKE, LOOK_SPARK, Sparks } from './sparks';
import { stopFor } from './stops';
import type { CreateStage, Rect, Scene, Stage, StageLayout, StageOptions } from './types';
import { Well } from './well';

const SCENES: Scene[] = ['home', 'map', 'plate', 'battle'];
const UP = -Math.PI / 2;
const DOWN = Math.PI / 2;
const FLIP_SECONDS = 0.25;
const GARBAGE = 7;

// What a bolt does when it lands. Below 10 it is the tier of a hit.
const LAND_GUARD = 10;
const LAND_GAUGE = 20;
const LAND_ACT = 40; // Plus the index of the intent.

// By tier: small, solid, heavy, monstrous.
const HIT = [
	{ bolts: 2, size: 5, span: 0.36, bend: 0.22, burst: 14, speed: 420, flash: 0.9, kick: 0 },
	{ bolts: 5, size: 7.5, span: 0.33, bend: 0.34, burst: 34, speed: 620, flash: 1.35, kick: 2 },
	{ bolts: 10, size: 10, span: 0.3, bend: 0.46, burst: 70, speed: 860, flash: 1.9, kick: 6 },
	{ bolts: 18, size: 15, span: 0.27, bend: 0.6, burst: 130, speed: 1150, flash: 2.3, kick: 13 },
] as const;

export interface StageDebug {
	// Never trade quality for speed: a frozen picture is drawn on whatever
	// machine happens to take it.
	steady?: boolean;
}

export const createStage = (async (host: HTMLElement, options: StageOptions, debug: StageDebug = {}): Promise<Stage> => {
	const renderer = (await autoDetectRenderer({
		preference: ['webgl'],
		width: Math.max(1, host.clientWidth),
		height: Math.max(1, host.clientHeight),
		resolution: pixelRatio(),
		autoDensity: true,
		antialias: false,
		backgroundAlpha: 1,
		backgroundColor: 0x0b090a,
		powerPreference: 'high-performance',
	})) as WebGLRenderer;
	return new Forge(host, renderer, options, debug);
}) satisfies CreateStage;

function pixelRatio(): number {
	return Math.min(2, window.devicePixelRatio || 1);
}

const ease = (from: number, to: number, dt: number, rate: number) => to + (from - to) * Math.exp(-dt * rate);

class Forge implements Stage {
	private readonly square = makeSquare();
	private readonly root = new Container();
	private readonly world = new Container();
	private readonly glowing = new Container();
	private readonly bloom = new AdvancedBloomFilter({ threshold: 0.5, bloomScale: 0.3, brightness: 1, blur: 7, quality: 4 });
	private readonly background: Background;
	private readonly well: Well;
	private readonly holdWell: Well;
	private readonly nextWell: Well;
	private readonly duelWell: Well;
	private readonly board: Sheet;
	private readonly duelBoard: Sheet;
	private readonly piece: Sheet;
	private readonly ghost: Sheet;
	private readonly hold: Sheet;
	private readonly next: Sheet[] = [];
	private readonly smoke;
	private readonly bars;
	private readonly sparks = new Sparks();
	private readonly effects: Effects;
	private readonly front = new Front();
	private readonly shake = new Shake();
	private readonly model = new BoardModel();
	private readonly duelModel = new BoardModel();
	private readonly watcher: ResizeObserver;
	private readonly calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');

	private layout: StageLayout | null = null;
	private scene: Scene = 'home';
	private cut = true; // The very first scene does not fade in from another.
	private width = 1;
	private height = 1;
	private px = 1;
	private cell = 30;
	private time = 0;
	private view: FrameView | null = null;

	private readonly at = new Int32Array(8);
	private readonly ghostAt = new Int32Array(8);
	private readonly local = new Int32Array(8);
	private readonly lastShape = new Int32Array(8);
	private pieceId = -1;
	private frame = -1;
	private wasY = 0;
	private nowY = 0;
	private drawnY = 0;

	private foesLeft = 0;
	private stack = 0;
	private gauge = 0;
	private gaugeHold = 0;
	private heat = 0;
	private over = 0;
	private overdrive = false;
	private flip = 0;
	private dim = 0;
	private fog = 0;
	private barred = 0;
	private cold = 0;
	private heavy = 0;
	private dead = 0;
	private danger = 0;
	private alarm = 0;
	private alarmLeft = 0;
	private alarmFoe = -1;
	private flash = 0;
	private blaze = 0;
	private wave = 0;
	private waveSpeed = 1.6;
	private loud = 0;
	private drip = 0;
	private clearY = 0;
	private clearAge = 9;
	private clearRows: number[] = [];
	private lockX = 0;
	private lockY = 0;

	private lastStamp = 0;
	private slow = 0;
	private quality = 2; // 2 all, 1 no bloom, 0 a smaller background as well.
	private lost = false;

	constructor(private readonly host: HTMLElement, private readonly renderer: WebGLRenderer, private options: StageOptions, private readonly debug: StageDebug) {
		const { square } = this;
		this.background = new Background(square);
		this.well = new Well(square, true);
		this.duelWell = new Well(square, true);
		this.holdWell = new Well(square, false);
		this.nextWell = new Well(square, false);
		this.board = new Sheet(square, WIDTH, HEIGHT);
		this.board.u.uFade = 1;
		this.duelBoard = new Sheet(square, WIDTH, HEIGHT - HIDDEN);
		this.duelBoard.u.uOrigin[1] = HIDDEN;
		this.piece = new Sheet(square, 4, 4);
		this.ghost = new Sheet(square, 4, 4);
		this.ghost.u.uGhost = 1;
		this.hold = new Sheet(square, 4, 2);
		for (let i = 0; i < PREVIEWS; i++) this.next.push(new Sheet(square, 4, 2));
		this.smoke = makeFxQuad(square);
		this.bars = makeFxQuad(square);
		this.effects = new Effects(square, 14);

		this.glowing.addChild(this.effects.view, this.sparks.hot);
		this.glowing.filters = [this.bloom];
		this.world.addChild(
			this.well.quad, this.duelWell.quad, this.holdWell.quad, this.nextWell.quad,
			this.board.quad, this.duelBoard.quad, this.ghost.quad, this.piece.quad,
			this.hold.quad, ...this.next.map((sheet) => sheet.quad),
			this.smoke, this.bars, this.sparks.cold, this.glowing,
		);
		this.root.addChild(this.background.quad, this.world);
		this.sparks.onLand = this.land;

		const canvas = renderer.canvas as HTMLCanvasElement;
		canvas.style.cssText += ';position:absolute;inset:0;display:block;touch-action:none';
		canvas.setAttribute('aria-hidden', 'true');
		host.appendChild(canvas);
		canvas.addEventListener('webglcontextlost', this.contextLost);
		canvas.addEventListener('webglcontextrestored', this.contextBack);
		this.background.u.uPointer.set([0.3, 0.5, 0]);
		window.addEventListener('pointermove', this.pointer, { passive: true });
		window.addEventListener('pointerdown', this.pointer, { passive: true });
		this.calm?.addEventListener('change', this.applyOptions);
		this.watcher = new ResizeObserver(this.resize);
		this.watcher.observe(host);
		this.applyOptions();
		this.resize();
	}

	// --- The contract. --------------------------------------------------------

	setScene(scene: Scene): void {
		this.scene = scene;
	}

	setLayout(layout: StageLayout | null): void {
		this.layout = layout;
		if (!layout) return;
		const { board, hold, next, duel } = layout;
		const { px } = this;
		const cell = (this.cell = board.w / WIDTH);
		this.well.put(board, cell, px);
		this.board.put(board.x, board.y - HIDDEN * cell, cell, px);
		if (hold) {
			this.holdWell.put(hold, Math.min(hold.w, hold.h) / 3, px);
			setFx(this.bars, FX.bars, hold.x, hold.y, hold.w, hold.h);
		}
		if (next) {
			this.nextWell.put(next, Math.min(next.w, next.h) / 3, px);
			setFx(this.smoke, FX.smoke, next.x, next.y, next.w, next.h);
		}
		if (duel) {
			this.duelWell.put(duel, duel.w / WIDTH, px);
			this.duelBoard.put(duel.x, duel.y, duel.w / WIDTH, px);
		}
	}

	setOptions(options: StageOptions): void {
		this.options = options;
		this.applyOptions();
	}

	openRoom(room: RoomInfo): void {
		this.reset();
		this.foesLeft = room.foes.length;
	}

	closeRoom(): void {
		this.reset();
	}

	// `seconds` is the time since the last call, not a clock.
	render(view: FrameView | null, alpha: number, seconds: number): void {
		// One NaN in here would sit in every timer for good.
		const dt = seconds > 0 ? Math.min(0.1, seconds) : 0;
		this.time += dt;
		this.view = view;
		if (this.lost) {
			this.front.render(dt);
			return;
		}
		this.govern();
		this.breathe(dt, view);
		this.shake.step(dt);

		// The piece goes first: its lamp lights everything else.
		const shown = !!view && !!this.layout && view.int('phase') !== 0;
		this.drawBoard(shown ? view : null, alpha, dt);

		this.effects.step(dt);
		this.sparks.step(dt);
		if (shown && this.piece.quad.visible) this.glowPiece();
		this.sparks.finish();

		const { world, shake } = this;
		const cx = this.layout ? this.layout.board.x + this.layout.board.w / 2 : this.width / 2;
		const cy = this.layout ? this.layout.board.y + this.layout.board.h / 2 : this.height / 2;
		world.pivot.set(cx, cy);
		world.position.set(cx + shake.x, cy + shake.y);
		world.rotation = shake.turn;

		this.loud = Math.max(0, this.loud - dt);
		this.bloom.enabled = this.loud > 0 && this.options.particles >= 0.5 && this.quality === 2;
		this.background.update(this.renderer);
		this.renderer.render(this.root);
		// The bloom keeps pointing at a pooled texture that a resize throws away.
		if (this.bloom.enabled) this.bloom.resources.uMapTexture = Texture.EMPTY.source;
		this.front.render(dt);
	}

	event(event: CoreEvent): number {
		this.play(event);
		return stopFor(event, this.foesLeft, this.strength());
	}

	flare(x: number, y: number, strength: number): void {
		const k = Math.max(0.15, Math.min(1.5, strength));
		const { sparks } = this;
		sparks.burst(LOOK_SPARK, 26 * k, x, y, UP, 1.5, 520 * (0.6 + 0.5 * k), 0.55, 4 + 2 * k, 1100);
		sparks.burst(LOOK_EMBER, 8 * k, x, y, UP, 1.2, 180, 0.9, 2.6, -60, 1.6);
		this.front.spawn(FX.hit, x, y, 150 * k, 150 * k, 0.24, sparks.random() * 6, 0.4);
		this.loud = Math.max(this.loud, 0.6);
	}

	pour(): Promise<void> {
		return this.front.pour();
	}

	destroy(): void {
		const canvas = this.renderer.canvas as HTMLCanvasElement;
		canvas.removeEventListener('webglcontextlost', this.contextLost);
		canvas.removeEventListener('webglcontextrestored', this.contextBack);
		window.removeEventListener('pointermove', this.pointer);
		window.removeEventListener('pointerdown', this.pointer);
		this.calm?.removeEventListener('change', this.applyOptions);
		this.watcher.disconnect();
		this.front.destroy();
		this.glowing.filters = [];
		this.bloom.destroy();
		for (const part of [this.well, this.duelWell, this.holdWell, this.nextWell, this.board, this.duelBoard, this.piece, this.ghost, this.hold, ...this.next]) part.destroy();
		this.smoke.shader?.destroy();
		this.bars.shader?.destroy();
		this.sparks.destroy();
		this.effects.destroy();
		this.background.destroy();
		this.root.destroy({ children: true });
		this.square.destroy(true);
		this.renderer.destroy({ removeView: true });
		// The renderer's own particle shader holds this one until it is gone.
		this.sparks.release();
	}

	// --- Housekeeping. --------------------------------------------------------

	private strength(): number {
		return this.calm?.matches ? 0 : this.options.shake;
	}

	private applyOptions = () => {
		this.sparks.amount = Math.max(0.12, Math.min(1, this.options.particles));
		this.front.plain = !!this.calm?.matches;
		if (this.strength() === 0) this.shake.still();
	};

	private pointer = (event: PointerEvent) => {
		const u = this.background.u.uPointer;
		u[0] = event.clientX / this.width;
		u[1] = event.clientY / this.height;
		u[2] = 1;
	};

	private contextLost = (event: Event) => {
		event.preventDefault();
		this.lost = true;
	};
	private contextBack = () => {
		this.lost = false;
	};

	private resize = () => {
		const width = Math.max(1, this.host.clientWidth);
		const height = Math.max(1, this.host.clientHeight);
		const px = pixelRatio();
		if (width === this.width && height === this.height && px === this.px) return;
		this.width = width;
		this.height = height;
		this.px = px;
		this.renderer.resize(width, height, px);
		this.fitBackground();
		this.front.resize(width, height, Math.min(px, 1.5));
		this.glowing.filterArea = new Rectangle(-40, -40, width + 80, height + 80);
		this.setLayout(this.layout);
	};

	private fitBackground(): void {
		// Half the real pixels, and never more than a laptop's worth of them.
		const scale = Math.min(0.5 * this.px, Math.sqrt(420000 / (this.width * this.height)));
		this.background.resize(this.width, this.height, this.quality === 0 ? scale * 0.6 : scale);
	}

	// Step down once when the machine clearly cannot keep up. It never steps
	// back up: a picture that flickers between two looks is worse than either.
	private govern(): void {
		if (this.debug.steady) return;
		const now = performance.now();
		const gap = now - this.lastStamp;
		this.lastStamp = now;
		if (gap > 250) return; // A tab coming back, a screen being built.
		this.slow = gap > 23 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
		if (this.slow < 45 || this.quality === 0) return;
		this.slow = 0;
		this.quality--;
		this.fitBackground();
	}

	private reset(): void {
		this.model.reset();
		this.duelModel.reset();
		this.sparks.clear();
		this.effects.clear();
		this.front.clear();
		this.shake.still();
		this.pieceId = this.frame = this.alarmFoe = -1;
		this.gauge = this.gaugeHold = this.flip = this.dim = this.fog = this.barred = 0;
		this.cold = this.heavy = this.dead = this.danger = this.alarm = this.alarmLeft = 0;
		this.flash = this.wave = this.blaze = this.stack = 0;
		this.overdrive = false;
		this.clearAge = 9;
	}

	private breathe(dt: number, view: FrameView | null): void {
		const u = this.background.u;
		for (let i = 0; i < 4; i++) {
			const want = SCENES[i] === this.scene ? 1 : 0;
			const now = this.cut ? want : ease(u.uScene[i]!, want, dt, 9);
			u.uScene[i] = Math.abs(now - want) < 0.004 ? want : now;
		}
		this.cut = false;

		let want = 0;
		if (view) {
			this.overdrive = view.int('overdrive') > 0;
			const combo = view.int('combo');
			want = Math.min(1, (view.int('flow') / 1000) * 0.72 + Math.min(combo, 8) * 0.055);
			if (this.overdrive) want = 1;
			this.stack = view.int('stack');
			this.dead = ease(this.dead, view.int('phase') === 4 ? 1 : 0, dt, 3.5);
			this.dim = ease(this.dim, view.int('dim') ? 1 : 0, dt, 7);
			this.fog = ease(this.fog, view.int('fog') ? 1 : 0, dt, 5);
			this.barred = ease(this.barred, view.int('holdBarred') ? 1 : 0, dt, 14);
			this.cold = ease(this.cold, view.int('coldIron') ? 1 : 0, dt, 4);
			this.heavy = ease(this.heavy, view.int('heavy') ? 1 : 0, dt, 6);
			const risk = Math.max(0, Math.min(1, (this.stack - 9) / 9));
			this.danger = ease(this.danger, risk * (0.82 + 0.18 * Math.sin(this.time * 6.5)), dt, 5);
			this.gaugeHold = Math.max(0, this.gaugeHold - dt);
			const pending = Math.min(20, view.int('pending'));
			if (this.gaugeHold === 0 || pending < this.gauge) this.gauge = ease(this.gauge, pending, dt, 18);
		} else this.overdrive = false;
		this.heat = ease(this.heat, want * (1 - this.dead), dt, 2.6);
		this.over = ease(this.over, this.overdrive ? 1 : 0, dt, this.overdrive ? 10 : 2.5);

		this.alarmLeft = Math.max(0, this.alarmLeft - dt);
		if (this.alarmLeft > 0) {
			// Quicker as it comes closer.
			const rate = 5 + 13 * Math.exp(-this.alarmLeft * 0.9);
			this.alarm = ease(this.alarm, 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(this.time * rate), 2), dt, 20);
		} else this.alarm = ease(this.alarm, 0, dt, 7);

		this.flip = Math.max(0, this.flip - dt);
		this.flash = ease(this.flash, 0, dt, 6.5);
		this.blaze = ease(this.blaze, 0, dt, 5);
		this.clearAge += dt;
		const wave = u.uWave;
		if (this.wave > 0) {
			wave[2]! += dt * this.waveSpeed;
			this.wave = Math.max(0, this.wave - dt * 1.35);
		}
		wave[3] = this.wave;

		const inverted = this.inverted();
		u.uTime = this.time;
		u.uHeat = this.heat;
		u.uOver = this.over;
		u.uFlip = inverted;
		u.uDark = this.dim;
		u.uBlaze[3] = this.blaze;
		if (u.uPointer[2]! > 0) u.uPointer[2] = ease(u.uPointer[2]!, 0.35, dt, 0.8);

		// Loose embers, so nothing hot ever stands perfectly still.
		const rate = this.scene === 'home' ? 16 : this.scene === 'plate' ? 9 : this.scene === 'battle' ? 1.5 + 34 * this.heat * this.heat + 40 * this.over : 1.2;
		this.drip += rate * dt * this.sparks.amount;
		while (this.drip >= 1) {
			this.drip--;
			const s = this.sparks;
			s.add(LOOK_EMBER, s.random() * this.width, this.height + 6, s.between(-18, 18), -s.between(60, 190) * (1 + this.over), s.between(1.6, 4.2), s.between(1, 2.6), 0.15, -14, s.between(0.6, 0.95));
		}
	}

	// Held at full for most of its life, then gone: a frame, not a fade.
	private inverted(): number {
		const left = this.flip / FLIP_SECONDS;
		return Math.min(1, left * 3) * (this.calm?.matches ? 0.3 : 1);
	}

	// --- The board. -----------------------------------------------------------

	private readonly cellAt = (i: number) => this.view!.int('board', i);
	private readonly duelAt = (i: number) => this.view!.int('duelBoard', i);

	private drawBoard(view: FrameView | null, alpha: number, dt: number): void {
		const { layout, well, board } = this;
		const on = !!view && !!layout;
		well.quad.visible = board.quad.visible = on;
		this.holdWell.quad.visible = on && !!layout.hold;
		this.nextWell.quad.visible = on && !!layout.next;
		this.duelWell.quad.visible = this.duelBoard.quad.visible = on && !!layout.duel;
		if (!on) {
			this.piece.quad.visible = this.ghost.quad.visible = this.hold.quad.visible = false;
			this.smoke.visible = this.bars.visible = false;
			for (const sheet of this.next) sheet.quad.visible = false;
			return;
		}
		const changed = this.model.sync(this.cellAt);
		if (this.model.step(dt) || changed) board.drawBoard(this.model);

		this.drawPiece(view, layout, alpha);

		const inverted = this.inverted();
		const w = well.u;
		w.uTime = this.time;
		w.uStack = this.stack;
		w.uDanger = Math.max(this.danger, this.over * 0.62);
		w.uGauge = this.gauge;
		w.uHeat = this.heat;
		w.uSealed = view.int('sealed');
		w.uCold = this.cold;
		w.uHeavy = this.heavy;
		w.uDim = this.dim;
		w.uAlarm = this.alarm;
		w.uInvert = inverted;
		const b = board.u;
		b.uTime = this.time;
		b.uDim = this.dim;
		b.uInvert = inverted;
		b.uDead = this.dead;
		b.uFlash[3] = w.uFlash[3] = this.flash;
		this.ghost.u.uInvert = this.piece.u.uInvert = inverted;
		this.piece.u.uTime = this.time;

		this.drawSide(view, layout, inverted);
		if (layout.duel) {
			const moved = this.duelModel.sync(this.duelAt);
			if (this.duelModel.step(dt) || moved) this.duelBoard.drawBoard(this.duelModel);
			this.duelWell.u.uTime = this.time;
			this.duelWell.u.uGauge = ease(this.duelWell.u.uGauge, Math.min(20, view.int('duelPending')), dt, 18);
			this.duelBoard.u.uInvert = this.duelWell.u.uInvert = inverted;
		}
	}

	private drawPiece(view: FrameView, layout: StageLayout, alpha: number): void {
		const { at, local, lastShape, cell, piece, ghost } = this;
		const form = view.int('form');
		const lamp = this.board.u.uLamp;
		if (form < 0 || view.int('phase') > 2) {
			piece.quad.visible = ghost.quad.visible = false;
			lamp[3] = ease(lamp[3]!, 0, 1 / 60, 12);
			this.well.u.uLamp[3] = lamp[3];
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
			local[i] = at[i]! - (i & 1 ? top : left);
			if (local[i] !== lastShape[i]) same = false;
			lastShape[i] = local[i]!;
		}
		// Only a fall is smoothed. Anything the player's thumb did is there at
		// once, or the controls feel like they are under water.
		const frame = view.int('frame');
		if (!same || top < this.nowY) this.wasY = this.nowY = top;
		else if (frame !== this.frame) {
			this.wasY = this.nowY;
			this.nowY = top;
		}
		this.pieceId = view.int('pieceId');
		this.frame = frame;
		const y = this.wasY + (this.nowY - this.wasY) * Math.min(1, Math.max(0, alpha));
		this.drawnY = y;

		piece.drawPiece(form, local, 1);
		piece.u.uOrigin[0] = left;
		piece.u.uOrigin[1] = y;
		piece.put(layout.board.x + left * cell, layout.board.y + (y - HIDDEN) * cell, cell, this.px);
		piece.quad.visible = true;

		lamp[0] = cx + 0.5;
		lamp[1] = cy + 0.5 + y - top;
		lamp[2] = 5.2;
		lamp[3] = 0.85 + 0.08 * Math.sin(this.time * 11);
		this.well.u.uLamp.set(lamp);

		ghost.quad.visible = this.options.ghost;
		if (!this.options.ghost) return;
		let gx = 99;
		let gy = 99;
		for (let i = 0; i < 8; i++) this.ghostAt[i] = view.int('ghostCells', i);
		for (let i = 0; i < 8; i += 2) {
			gx = Math.min(gx, this.ghostAt[i]!);
			gy = Math.min(gy, this.ghostAt[i + 1]!);
		}
		for (let i = 0; i < 8; i++) this.ghostAt[i]! -= i & 1 ? gy : gx;
		ghost.drawPiece(form, this.ghostAt, 0);
		ghost.put(layout.board.x + gx * cell, layout.board.y + (gy - HIDDEN) * cell, cell, this.px);
	}

	private glowPiece(): void {
		const lamp = this.board.u.uLamp;
		const { board } = this.layout!;
		this.sparks.stamp(board.x + lamp[0]! * this.cell, board.y + (lamp[1]! - HIDDEN) * this.cell, this.cell * 3.1, 0.42, 0.2 * (1 - this.inverted()));
	}

	private drawSide(view: FrameView, layout: StageLayout, inverted: number): void {
		this.holdWell.u.uInvert = this.nextWell.u.uInvert = this.hold.u.uInvert = inverted;
		for (const sheet of this.next) sheet.u.uInvert = inverted;
		const { hold, next } = layout;
		const { px } = this;
		const held = view.int('hold');
		this.hold.quad.visible = !!hold && held >= 0;
		if (hold && held >= 0) {
			const cell = Math.min(hold.w / 4.8, hold.h / 2.9);
			this.hold.drawShape(held, 0);
			this.hold.u.uDead = view.int('holdLocked') ? 0.85 : 0;
			this.hold.put(hold.x + (hold.w - shapeWidth(held) * cell) / 2, hold.y + (hold.h - shapeHeight(held) * cell) / 2, cell, px);
		}
		this.bars.visible = !!hold && this.barred > 0.02;
		if (this.bars.visible) this.bars.shader!.resources.u.uniforms.uPar[0] = this.barred;

		for (let i = 0; i < PREVIEWS; i++) {
			const sheet = this.next[i]!;
			const form = view.int('next', i);
			sheet.quad.visible = !!next && form >= 0;
			if (!next || form < 0) continue;
			const down = next.h >= next.w;
			const w = down ? next.w : next.w / PREVIEWS;
			const h = down ? next.h / PREVIEWS : next.h;
			const cell = Math.min(w / 4.7, h / 2.8);
			// The queue warms up as its turn comes.
			sheet.drawShape(form, i === 0 ? 0.5 : i === 1 ? 0.24 : 0);
			sheet.u.uTime = this.time;
			sheet.put(next.x + (down ? 0 : i * w) + (w - shapeWidth(form) * cell) / 2, next.y + (down ? i * h : 0) + (h - shapeHeight(form) * cell) / 2, cell, px);
		}
		this.smoke.visible = !!next && this.fog > 0.02;
		if (this.smoke.visible) {
			const u = this.smoke.shader!.resources.u.uniforms;
			u.uPar[0] = this.fog;
			u.uSeed = this.time;
		}
	}

	// --- What happened. -------------------------------------------------------

	private kick(dx: number, dy: number, turn = 0): void {
		const k = this.strength() * Math.min(1, this.width / 900 + 0.35);
		if (k > 0) this.shake.kick(dx * k, dy * k, turn * k);
	}

	private waveFrom(x: number, y: number, strength: number, speed: number): void {
		const { uWave } = this.background.u;
		uWave[0] = x / this.width;
		uWave[1] = y / this.height;
		uWave[2] = 0;
		this.wave = strength;
		this.waveSpeed = speed;
	}

	private blazeAt(x: number, y: number, reach: number, strength: number): void {
		const { uBlaze } = this.background.u;
		uBlaze[0] = x / this.width;
		uBlaze[1] = y / this.height;
		uBlaze[2] = reach;
		this.blaze = strength;
	}

	private lightAt(x: number, y: number, reach: number, strength: number): void {
		for (const lamp of [this.board.u.uFlash, this.well.u.uFlash]) {
			lamp[0] = x;
			lamp[1] = y;
			lamp[2] = reach;
		}
		this.flash = strength;
	}

	private foe(index: number): Rect {
		const { layout } = this;
		return layout?.foes[index] ?? layout?.foes[0] ?? { x: this.width * 0.5 - 60, y: this.height * 0.12, w: 120, h: 120 };
	}

	private play(event: CoreEvent): void {
		// The state behind an event counts even while there is nowhere to draw.
		switch (event.t) {
			case 'lock':
				this.model.lock(event.form, event.cells);
				break;
			case 'clear':
				this.model.clear(event.rows);
				break;
			case 'rise':
				this.model.rise(event.rows);
				break;
			case 'down':
				this.foesLeft = Math.max(0, this.foesLeft - 1);
				break;
		}
		const { layout } = this;
		if (!layout) return;
		const { board } = layout;
		const { cell, sparks, effects, front } = this;
		const midX = board.x + board.w / 2;
		const midY = board.y + board.h / 2;
		const floor = board.y + board.h;
		const seed = sparks.random() * 9;
		this.loud = Math.max(this.loud, event.t === 'cue' || event.t === 'spawn' || event.t === 'lock' ? 0 : 1.3);

		switch (event.t) {
			case 'lock': {
				let left = 99;
				let right = -1;
				let low = -1;
				let sumX = 0;
				let sumY = 0;
				const { cells } = event;
				for (let i = 0; i + 1 < cells.length; i += 2) {
					left = Math.min(left, cells[i]!);
					right = Math.max(right, cells[i]!);
					low = Math.max(low, cells[i + 1]!);
					sumX += cells[i]! / 4;
					sumY += cells[i + 1]! / 4;
				}
				if (right < 0) return;
				this.lockX = board.x + (sumX + 0.5) * cell;
				this.lockY = board.y + (sumY + 0.5 - HIDDEN) * cell;
				const x = board.x + left * cell;
				const w = (right - left + 1) * cell;
				const y = board.y + (low + 1 - HIDDEN) * cell;
				if (event.hard) {
					const from = board.y + (Math.max(0, this.drawnY) - HIDDEN) * cell;
					if (y - from > cell * 2) effects.spawn(FX.trail, x, from, w, y - from, 0.24, seed, right - left + 1);
					effects.spawn(FX.impact, x - cell * 3, y - cell * 1.6, w + cell * 6, cell * 3.2, 0.28, seed, 1.35);
					sparks.burst(LOOK_SPARK, 9, x, y - 3, Math.PI + 0.35, 0.4, 460, 0.32, 3.4, 1300);
					sparks.burst(LOOK_SPARK, 9, x + w, y - 3, -0.35, 0.4, 460, 0.32, 3.4, 1300);
					this.kick(0, 4.5);
				} else {
					effects.spawn(FX.impact, x - cell, y - cell * 0.7, w + cell * 2, cell * 1.4, 0.2, seed, 0.6);
					sparks.burst(LOOK_SPARK, 6, x + w / 2, y - 2, UP, 1.5, 220, 0.3, 2.6, 1000);
					this.kick(0, 1.4);
				}
				return;
			}
			case 'clear':
				this.tear(event.rows, event.cells, board);
				if (event.spin > 0) {
					const r = cell * (event.spin === 2 ? 6.4 : 4.2);
					effects.spawn(FX.spin, this.lockX - r, this.lockY - r, r * 2, r * 2, event.spin === 2 ? 0.62 : 0.42, seed);
					for (let i = 0; i < 26 * sparks.amount * event.spin; i++) {
						const a = sparks.random() * Math.PI * 2;
						const v = sparks.between(260, 620);
						// Thrown sideways off a wheel, not outwards from a point.
						sparks.add(LOOK_SPARK, this.lockX + Math.cos(a) * cell * 1.6, this.lockY + Math.sin(a) * cell * 1.6, Math.cos(a + 1.25) * v, Math.sin(a + 1.25) * v, sparks.between(0.3, 0.7), sparks.between(3, 6), 2.4, 240);
					}
					this.kick(event.spin === 2 ? 5 : 2, 0, event.spin === 2 ? 0.018 : 0.006);
				}
				if (event.lines >= 4) {
					const w = board.w * 1.9;
					effects.spawn(FX.pillar, midX - w / 2, -20, w, floor + 20, 0.62, seed, 0.5);
					this.blazeAt(midX, midY, 0.7, 1.5);
					sparks.burst(LOOK_SPARK, 90, midX, this.clearY, UP, 0.35, 1500, 0.8, 7, 700, 1.3);
					this.kick(0, 12);
				}
				if (event.perfect) {
					this.waveFrom(midX, midY, 1.7, 2.1);
					const r = Math.hypot(this.width, this.height) * 0.62;
					front.spawn(FX.ring, midX, midY, r * 2, r * 2, 0.8, seed, 0.035);
					for (let i = 0; i < 3; i++) sparks.burst(LOOK_SPARK, 80, board.x + (board.w * (i + 0.5)) / 3, floor, UP, 0.9, 1500, 1.2, 6, 800, 1.1);
					this.blazeAt(midX, midY, 1.6, 1.6);
					this.kick(0, -10);
				}
				return;
			case 'damage':
				this.throwDamage(event, board);
				return;
			case 'cancel': {
				const rows = Math.max(1, Math.min(event.rows, 20));
				for (let i = 0; i < rows; i++) {
					const y = floor - (Math.max(0, this.gauge - i) - 0.5) * cell;
					sparks.burst(LOOK_COOL, 9, board.x - cell * 0.2, y, Math.PI, 1.5, 420, 0.5, 4.6, 700);
					sparks.burst(LOOK_COAL, 3, board.x - cell * 0.2, y, Math.PI, 1.3, 260, 0.7, 8, 1300);
				}
				return;
			}
			case 'incoming': {
				const rect = this.foe(this.view?.int('target') ?? 0);
				const n = Math.min(8, Math.max(1, event.rows));
				for (let i = 0; i < n; i++) {
					sparks.bolt(LOOK_ALARM, rect.x + rect.w / 2, rect.y + rect.h * 0.6, board.x - cell * 0.18, floor - (this.gauge + i + 0.5) * cell, -0.25 - 0.05 * i, 0.34, i * 0.045, 11, LAND_GAUGE, 0);
				}
				this.gaugeHold = 0.34;
				return;
			}
			case 'rise': {
				const k = Math.min(1, 0.45 + event.rows * 0.12);
				const top = floor - event.rows * cell;
				effects.spawn(FX.impact, board.x - cell, floor - cell * 1.6, board.w + cell * 2, cell * 3.2, 0.34, seed, 0.9 * k);
				for (let i = 0; i < 5; i++) {
					const x = board.x + (i + 0.5) * board.w * 0.2;
					sparks.burst(LOOK_COAL, 5 * k, x, top, UP, 0.7, 520, 0.6, 9, 1700);
					sparks.burst(LOOK_SMOKE, 1, x, floor, UP, 0.6, 90, 0.8, 34, -40);
				}
				this.gauge = Math.max(0, this.gauge - event.rows);
				this.kick(0, -9 * k);
				return;
			}
			case 'windup':
				if (event.intent !== 'smash') return;
				this.alarmLeft = event.frames / 50;
				this.alarmFoe = event.foe;
				return;
			case 'act':
				this.act(event.foe, event.intent, board);
				return;
			case 'broken': {
				if (event.foe === this.alarmFoe) this.alarmLeft = 0;
				const r = this.foe(event.foe);
				const x = r.x + r.w / 2;
				const y = r.y + r.h / 2;
				const big = Math.max(r.w, r.h);
				front.spawn(FX.crack, x, y, big * 2.3, big * 2.3, 0.75, seed);
				front.spawn(FX.ring, x, y, big * 3, big * 3, 0.45, seed, 0.035);
				sparks.burst(LOOK_CHIP, 46, x, y, 0, Math.PI, 900, 1.1, big * 0.085, 1500, 1.4);
				sparks.burst(LOOK_SPARK, 110, x, y, 0, Math.PI, 1250, 0.7, 6, 700, 2);
				this.blazeAt(x, y, 0.45, 2.2);
				this.waveFrom(x, y, 0.9, 1.9);
				this.kick(x > midX ? 11 : -7, y < midY ? -7 : 5, 0.012);
				return;
			}
			case 'phase': {
				const r = this.foe(event.foe);
				const big = Math.max(r.w, r.h);
				front.spawn(FX.ring, r.x + r.w / 2, r.y + r.h / 2, big * 2.6, big * 2.6, 0.5, seed, 0.05);
				sparks.burst(LOOK_SPARK, 60, r.x + r.w / 2, r.y + r.h / 2, 0, Math.PI, 900, 0.7, 5.5, 300);
				this.blazeAt(r.x + r.w / 2, r.y + r.h / 2, 0.35, 1.4);
				this.kick(0, -5);
				return;
			}
			case 'down': {
				if (event.foe === this.alarmFoe) this.alarmLeft = 0;
				const r = this.foe(event.foe);
				const x = r.x + r.w / 2;
				const y = r.y + r.h / 2;
				const big = Math.max(r.w, r.h);
				const last = this.foesLeft === 0;
				front.spawn(FX.blast, x, y, big * (last ? 2.9 : 2.1), big * (last ? 2.9 : 2.1), last ? 1.05 : 0.8, seed);
				sparks.burst(LOOK_CHIP, last ? 80 : 40, x, y, UP, Math.PI, 1100, 1.5, big * 0.12, 1500, 1);
				sparks.burst(LOOK_SPARK, last ? 220 : 90, x, y, 0, Math.PI, 1500, 0.95, 7, 600, 1.7);
				sparks.burst(LOOK_SMOKE, 10, x, y, UP, Math.PI, 220, 1.3, big * 0.5, -60);
				this.blazeAt(x, y, last ? 1.2 : 0.5, last ? 2.6 : 1.8);
				if (last) this.waveFrom(x, y, 1.5, 2);
				this.kick(x > midX ? 14 : -9, y < midY ? -10 : 6, last ? 0.02 : 0.01);
				return;
			}
			case 'overdrive':
				if (event.on) {
					this.flip = FLIP_SECONDS;
					this.over = 1;
					this.heat = 1;
					this.blazeAt(midX, midY, 1.4, 0.8);
					this.waveFrom(midX, midY, 1.2, 2.4);
					for (const side of [-1, 1]) {
						sparks.burst(LOOK_SPARK, 80, midX + (side * board.w) / 2, floor, UP + side * 0.35, 0.5, 1700, 1, 7, 700, 1.2);
					}
					this.kick(0, -13);
				} else {
					sparks.burst(LOOK_SMOKE, 8, midX, floor, UP, 1.4, 260, 1.4, 70, -90);
					sparks.burst(LOOK_EMBER, 40, midX, midY, UP, Math.PI, 300, 1.6, 3, 220, 1);
				}
				return;
			case 'effect':
				if (!event.on) sparks.burst(LOOK_EMBER, 14, midX, board.y, UP, 1.5, 200, 0.9, 2.6, 160);
				return;
			case 'tool':
				this.useTool(event.id, event.ok, board);
				return;
			case 'round':
			case 'end':
				if (event.won) {
					this.waveFrom(midX, midY, 1, 1.5);
					for (let i = 0; i < 4; i++) sparks.burst(LOOK_SPARK, 40, board.x + (i / 3) * board.w, floor, UP, 0.5, 1500, 1.2, 6, 900, 1);
				} else {
					sparks.burst(LOOK_SMOKE, 10, midX, midY, UP, 1.6, 240, 1.6, 90, -50);
					this.kick(0, 9);
				}
				return;
			default:
				return;
		}
	}

	private tear(rows: number[], cells: number[], board: Rect): void {
		if (!rows.length) return;
		const { cell, sparks, effects } = this;
		const sorted = [...rows].sort((a, b) => a - b);
		const side = cell * 2.6;
		const wide = board.w + side * 2;
		for (let i = 0; i < sorted.length; ) {
			let n = 1;
			while (i + n < sorted.length && sorted[i + n] === sorted[i]! + n) n++;
			effects.spawn(FX.tear, board.x - side, board.y + (sorted[i]! - HIDDEN) * cell, wide, n * cell, 0.5, sparks.random() * 9, board.w / wide, n);
			i += n;
		}
		const loud = Math.min(1, 0.4 + sorted.length * 0.16);
		sorted.forEach((row, r) => {
			const y = board.y + (row - HIDDEN + 0.5) * cell;
			for (let x = 0; x < WIDTH; x++) {
				const out = x - 4.5;
				const px = board.x + (x + 0.5) * cell;
				const coal = cells[r * WIDTH + x] === GARBAGE;
				const aim = out < 0 ? Math.PI + 0.25 : -0.25;
				sparks.burst(LOOK_SPARK, 3.2 * loud, px, y, aim, 0.85, 560 + 60 * Math.abs(out), 0.6, 4.6, 900);
				sparks.burst(coal ? LOOK_COAL : LOOK_CHIP, 0.9, px, y, aim, 0.9, 420, 0.8, cell * 0.27, 1700, 1);
			}
		});
		this.clearRows = sorted;
		this.clearY = board.y + (sorted.reduce((sum, row) => sum + row, 0) / sorted.length - HIDDEN + 0.5) * cell;
		this.clearAge = 0;
		this.lightAt(WIDTH / 2, sorted[0]!, 9 + sorted.length, 0.7 + 0.35 * sorted.length);
		this.kick(0, [0, 1.5, 3.5, 6, 3][Math.min(4, sorted.length)]!);
	}

	private throwDamage(event: Extract<CoreEvent, { t: 'damage' }>, board: Rect): void {
		const { sparks, cell } = this;
		const tier = Math.max(0, Math.min(3, event.tier));
		const hit = HIT[tier]!;
		const rect = this.foe(event.foe);
		const tx = rect.x + rect.w / 2;
		const ty = rect.y + rect.h / 2;
		const fresh = event.from === 'clear' && this.clearAge < 0.4;
		const eaten = event.guarded > 0 && event.amount <= event.guarded;
		const n = Math.max(1, Math.round(hit.bolts * (0.4 + 0.6 * sparks.amount)));
		for (let i = 0; i < n; i++) {
			const lead = i === 0;
			const row = this.clearRows[i % Math.max(1, this.clearRows.length)] ?? 21;
			const x0 = event.from === 'opening' ? tx + sparks.between(-60, 60) : fresh && !lead ? board.x + sparks.random() * board.w : board.x + board.w / 2;
			const y0 = event.from === 'opening' ? -30 : fresh ? board.y + (row - HIDDEN + 0.5) * cell : board.y + board.h * 0.6;
			const swing = (i % 2 ? 1 : -1) * sparks.between(0.35, 1) * hit.bend;
			const miss = lead ? 0 : 0.26;
			sparks.bolt(
				event.from === 'riposte' ? LOOK_COOL : LOOK_SPARK, x0, y0,
				tx + sparks.between(-miss, miss) * rect.w, ty + sparks.between(-miss, miss) * rect.h,
				lead ? hit.bend * 0.45 * (tx > x0 ? -1 : 1) : swing,
				hit.span * (lead ? 1 : sparks.between(0.95, 1.35)), 0.07 + (lead ? 0 : sparks.random() * 0.1),
				hit.size * (lead ? 1.25 : sparks.between(0.45, 0.85)),
				lead ? (eaten ? LAND_GUARD : tier) + (event.weak ? 100 : 0) : -1, event.foe,
			);
		}
	}

	private readonly land = (bolt: Bolt, x: number, y: number) => {
		const { sparks, front, layout } = this;
		if (!layout) return;
		const angle = Math.atan2(y - bolt.y1, x - bolt.x1);
		const seed = sparks.random() * 9;
		if (bolt.land < 0) {
			sparks.burst(bolt.look, 5, x, y, angle + Math.PI, 1.1, 380, 0.35, bolt.size * 0.45, 700);
			return;
		}
		const weak = bolt.land >= 100;
		const land = bolt.land % 100;
		if (land === LAND_GAUGE) {
			sparks.burst(LOOK_ALARM, 10, x, y, 0, Math.PI, 260, 0.35, 4, 500);
			this.gaugeHold = 0;
			return;
		}
		if (land >= LAND_ACT) {
			this.actLands(INTENTS[land - LAND_ACT]!, x, y, layout);
			return;
		}
		const rect = this.foe(bolt.foe);
		const big = Math.max(rect.w, rect.h);
		if (land === LAND_GUARD) {
			front.spawn(FX.hit, x, y, big * 1.6, big * 1.6, 0.4, seed, 1, 1);
			sparks.burst(LOOK_COOL, 30, x, y, angle + Math.PI, 0.9, 760, 0.5, 5, 700);
			return;
		}
		const hit = HIT[land]!;
		const size = big * hit.flash * (weak ? 1.25 : 1);
		front.spawn(FX.hit, x, y, size, size, 0.24 + 0.08 * land, seed, land);
		if (land >= 2 || weak) front.spawn(FX.crack, x, y, size * 0.85, size * 0.85, 0.3 + 0.08 * land, seed + 2);
		if (land === 3) front.spawn(FX.ring, x, y, size * 1.5, size * 1.5, 0.5, seed, 0.04);
		// Most of it splashes back the way it came, some goes straight through.
		sparks.burst(LOOK_SPARK, hit.burst * 0.7, x, y, angle + Math.PI, 1.3, hit.speed, 0.6, 4 + land, 800);
		sparks.burst(LOOK_SPARK, hit.burst * 0.5, x, y, angle, 0.7, hit.speed * 1.3, 0.5, 4 + land, 500);
		if (land > 0) sparks.burst(LOOK_CHIP, land * 6, x, y, angle, 1.6, hit.speed * 0.7, 0.9, big * 0.05, 1500, 1);
		this.blazeAt(x, y, 0.12 + 0.1 * land, 0.7 + 0.5 * land);
		this.loud = Math.max(this.loud, 0.8);
		this.kick(Math.cos(angle) * hit.kick, Math.sin(angle) * hit.kick);
	};

	// Whatever a foe does leaves its body and arrives somewhere.
	private act(foe: number, intent: IntentId, board: Rect): void {
		const { front, sparks, layout, cell } = this;
		const rect = this.foe(foe);
		const x = rect.x + rect.w / 2;
		const y = rect.y + rect.h / 2;
		const big = Math.max(rect.w, rect.h);
		const seed = sparks.random() * 9;
		if (intent === 'guard' || intent === 'mend') {
			front.spawn(FX.gather, x, y, big * 1.9, big * 1.9, 0.8, seed, intent === 'guard' ? 1 : 0);
			return;
		}
		if (intent === 'smash') {
			this.alarmLeft = 0;
			this.alarm = 1.6;
			this.effects.spawn(FX.claw, board.x - cell, board.y - cell, board.w + cell * 2, board.h + cell * 2, 0.5, seed);
			sparks.burst(LOOK_ALARM, 90, board.x + board.w / 2, board.y + board.h * 0.45, DOWN, 1.3, 1100, 0.7, 7, 900);
			sparks.burst(LOOK_COAL, 24, board.x + board.w / 2, board.y + board.h * 0.45, DOWN, 1.5, 700, 0.9, cell * 0.35, 1500, 1);
			this.kick(-13, 11, -0.02);
			return;
		}
		sparks.burst(LOOK_ALARM, 16, x, y + big * 0.2, DOWN, 1.4, 420, 0.4, 4.5, 500);
		if (intent === 'strike' || intent === 'barrage') return;
		const land = LAND_ACT + INTENTS.indexOf(intent);
		if (intent === 'steal') {
			for (let i = 0; i < 9; i++) sparks.bolt(LOOK_SPARK, board.x + sparks.random() * board.w, board.y + board.h - 4, x, y, sparks.between(-0.5, 0.5), 0.5, i * 0.03, 6, i === 8 ? land : -1, foe);
			return;
		}
		const to = intent === 'fog' ? layout?.next : intent === 'bar' ? layout?.hold : null;
		const tx = to ? to.x + to.w / 2 : board.x + board.w / 2;
		const ty = to ? to.y + to.h / 2 : intent === 'heavy' || intent === 'seal' ? board.y : board.y + board.h * 0.4;
		sparks.bolt(LOOK_ALARM, x, y, tx, ty, 0.24, 0.3, 0, 10, land, foe);
	}

	private actLands(intent: IntentId, x: number, y: number, layout: StageLayout): void {
		const { sparks, effects, cell } = this;
		const { board } = layout;
		const seed = sparks.random() * 9;
		switch (intent) {
			case 'seal': {
				const mask = this.view?.int('sealed') ?? 0;
				for (let c = 0; c < WIDTH; c++) {
					if (!((mask >> c) & 1)) continue;
					const cx = board.x + (c + 0.5) * cell;
					effects.spawn(FX.trail, cx - cell / 2, board.y, cell, board.h, 0.3, seed + c, 1);
					sparks.burst(LOOK_SPARK, 18, cx, board.y + board.h, UP, 1.2, 520, 0.4, 4, 1200);
				}
				this.kick(0, 6);
				return;
			}
			case 'heavy':
				effects.spawn(FX.impact, board.x - cell, board.y - cell, board.w + cell * 2, cell * 3, 0.35, seed, 1);
				this.kick(0, 11);
				return;
			case 'chill':
				for (let i = 0; i < 5; i++) sparks.burst(LOOK_COOL, 14, board.x + ((i + 0.5) * board.w) / 5, board.y + board.h, UP, 0.8, 520, 0.9, 4.5, 500);
				this.kick(0, 3);
				return;
			case 'dark':
				for (let i = 0; i < 9; i++) sparks.burst(LOOK_SMOKE, 1, board.x + sparks.random() * board.w, board.y + sparks.random() * board.h, UP, Math.PI, 90, 1.1, cell * 4, 0);
				return;
			case 'fog':
				sparks.burst(LOOK_SMOKE, 9, x, y, UP, Math.PI, 130, 1, cell * 2.6, -20);
				return;
			case 'bar':
				sparks.burst(LOOK_SPARK, 26, x, y, UP, Math.PI, 460, 0.4, 4.5, 1100);
				this.kick(-4, 2);
				return;
			case 'steal':
				this.front.spawn(FX.gather, x, y, 220, 220, 0.5, seed);
				return;
			default:
				return;
		}
	}

	private useTool(id: string, ok: boolean, board: Rect): void {
		const { sparks, effects, cell } = this;
		const midX = board.x + board.w / 2;
		const floor = board.y + board.h;
		const seed = sparks.random() * 9;
		if (!ok) {
			sparks.burst(LOOK_COAL, 8, midX, floor, UP, 1.3, 260, 0.5, 7, 1300);
			return;
		}
		if (id.endsWith('shear')) {
			const side = cell * 3;
			const wide = board.w + side * 2;
			effects.spawn(FX.tear, board.x - side, floor - cell, wide, cell, 0.45, seed, board.w / wide, 1);
			// One pass of a blade, left to right.
			for (let i = 0; i < 20; i++) sparks.burst(LOOK_SPARK, 4, board.x + (i / 19) * board.w, floor - cell, -0.45, 0.35, 700 + i * 30, 0.5, 5, 900);
			this.kick(8, 0);
		} else if (id.endsWith('cull')) {
			for (let i = 0; i < 4; i++) {
				const y = floor - (i + 0.5) * cell;
				sparks.burst(LOOK_COOL, 22, board.x - cell * 0.2, y, Math.PI, 1.2, 760, 0.6, 6, 600);
				sparks.burst(LOOK_COAL, 6, board.x - cell * 0.2, y, Math.PI, 1, 420, 0.8, 9, 1400);
			}
			effects.spawn(FX.ring, board.x - cell * 5, floor - cell * 7, cell * 10, cell * 10, 0.4, seed, 0.05, 1);
			this.kick(-7, 0);
		} else {
			effects.spawn(FX.pillar, board.x - cell, floor - board.h * 0.7, board.w + cell * 2, board.h * 0.7 + cell, 0.6, seed, 0.55);
			for (let i = 0; i < 5; i++) sparks.burst(LOOK_SPARK, 18, board.x + ((i + 0.5) * board.w) / 5, floor, UP, 0.4, 1200, 0.9, 6, 300, 1.4);
			this.lightAt(WIDTH / 2, 21, 16, 1.5);
			this.kick(0, -7);
		}
	}
}
