import { autoDetectRenderer, Container, type WebGLRenderer } from 'pixi.js';
import type { FrameView } from '../core/api';
import { type CoreEvent, type DeviceId, HEIGHT, HIDDEN, INTENTS, type IntentId, type Place, PREVIEWS, type RoomInfo, WIDTH } from '../core/types';
import { type Blow, Arms } from './arms';
import { type Arm, armOf, DRAWN, HIT } from './arsenal';
import { Background } from './background';
import { Effects } from './effects';
import { backdrop, bars, burn, fog, pastFirst, room, slot, survey, well, type WellLook } from './forge';
import { Front } from './front';
import { InkLayer } from './ink';
import { BoardModel, shapeHeight, shapeWidth } from './model';
import { POUR } from './places';
import { makeSquare } from './quad';
import { Shake } from './shake';
import { Sheet } from './sheet';
import { type Bolt, LOOK_ALARM, LOOK_CHIP, LOOK_COAL, LOOK_COOL, LOOK_EMBER, LOOK_SOOT, LOOK_SPARK, Sparks } from './sparks';
import { stopFor } from './stops';
import type { CreateStage, Rect, Scene, Stage, StageLayout, StageOptions } from './types';

const UP = -Math.PI / 2;
const DOWN = Math.PI / 2;
const FLIP_SECONDS = 0.25;
const GARBAGE = 7;

// What a bolt does when it lands. Below 10 it is the tier of a hit.
const LAND_GUARD = 10;
const LAND_GAUGE = 20;
const LANDING = 0.3; // Seconds a foe is in the air as it comes in: Posture.arrive.
const SENT = 0.6; // A parry and its rows are told of this close together, in seconds.
const LAND_ACT = 40; // Plus the index of the intent.

export interface StageDebug {
	// Never trade quality for speed: a frozen picture is drawn on whatever
	// machine happens to take it.
	steady?: boolean;
	// The picture has been taken away, and given back.
	worn?(why: 'lost'): void;
	back?(): void;
}

export const createStage = (async (host: HTMLElement, options: StageOptions, debug: StageDebug = {}): Promise<Stage> => {
	const renderer = (await autoDetectRenderer({
		preference: ['webgl'],
		width: Math.max(1, host.clientWidth),
		height: Math.max(1, host.clientHeight),
		resolution: pixelRatio(),
		autoDensity: true,
		antialias: true,
		backgroundAlpha: 1,
		backgroundColor: 0x0b090a,
		powerPreference: 'high-performance',
	})) as WebGLRenderer;
	return new Forge(host, renderer, options, debug);
}) satisfies CreateStage;

function pixelRatio(): number {
	return Math.min(2, window.devicePixelRatio || 1);
}

// What a slowing machine is asked to draw, in device pixels per CSS pixel.
const DENSITY = [1, 1.5, 2] as const;

const ease = (from: number, to: number, dt: number, rate: number) => to + (from - to) * Math.exp(-dt * rate);

class Forge implements Stage {
	private readonly square = makeSquare();
	private readonly root = new Container();
	private readonly world = new Container();
	private readonly background: Background;
	// Everything built, behind the cells; everything thrown, in front of them.
	private readonly back = new InkLayer(36000);
	private readonly fore = new InkLayer(24000);
	private readonly board: Sheet;
	private readonly duelBoard: Sheet;
	private readonly piece: Sheet;
	private readonly ghost: Sheet;
	private readonly hold: Sheet;
	private readonly next: Sheet[] = [];
	private readonly sparks = new Sparks();
	private readonly arms = new Arms();
	private readonly effects = new Effects(14);
	private readonly front = new Front();
	private readonly shake = new Shake();
	private readonly model = new BoardModel();
	private readonly duelModel = new BoardModel();
	private readonly watcher: ResizeObserver;
	private readonly calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');

	private layout: StageLayout | null = null;
	private scene: Scene = 'home';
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
	private blaze = 0; // The fire jumping at something big.
	private duelGauge = 0;
	private shownHeat = -1;
	private drip = 0;
	private clearY = 0;
	private clearAge = 9;
	private clearRows: number[] = [];
	private clearSpin = 0;
	private clearCombo = 0;
	private arm: Arm | null = null; // What the hits are thrown with, where it is not fire.
	private lockX = 0;
	private lockY = 0;

	private place: Place = 0;
	private trapLeft = -1; // Seconds until the place strikes.
	private trapSince = 9; // And since it did.
	private due: { left: number; run(): void }[] = []; // What follows from something, a little later.

	private strikes: { left: number; x: number; y: number; big: number }[] = []; // Hammers on their way down.
	private sent = 9; // Seconds since rows were last seen leaving a foe.

	private lastStamp = 0;
	private slow = 0;
	private quality = 2; // An index into DENSITY.
	private lost = false;

	constructor(private readonly host: HTMLElement, private readonly renderer: WebGLRenderer, private options: StageOptions, private readonly debug: StageDebug) {
		const { square } = this;
		this.background = new Background(square);
		this.board = new Sheet(square, WIDTH, HEIGHT);
		this.board.u.uFade = 1;
		this.duelBoard = new Sheet(square, WIDTH, HEIGHT - HIDDEN);
		this.duelBoard.u.uOrigin[1] = HIDDEN;
		this.piece = new Sheet(square, 4, 4);
		this.ghost = new Sheet(square, 4, 4);
		this.ghost.u.uGhost = 1;
		this.hold = new Sheet(square, 4, 2);
		for (let i = 0; i < PREVIEWS; i++) this.next.push(new Sheet(square, 4, 2));
		this.world.addChild(
			this.back.mesh,
			this.board.quad, this.duelBoard.quad, this.ghost.quad, this.piece.quad,
			this.hold.quad, ...this.next.map((sheet) => sheet.quad),
			this.fore.mesh,
		);
		this.root.addChild(this.background.quad, this.world);
		this.sparks.onLand = this.land;
		this.arms.onLand = this.armLands;
		this.arms.onLash = this.lashes;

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

	setScene(scene: Scene, place?: Place): void {
		this.scene = scene;
		if (place !== undefined) this.place = place;
	}

	setLayout(layout: StageLayout | null): void {
		this.layout = layout;
		if (!layout) return;
		const { board, duel } = layout;
		const { px } = this;
		const cell = (this.cell = board.w / WIDTH);
		this.board.put(board.x, board.y - HIDDEN * cell, cell, px);
		// With the frame of the well, and the two rows a piece is born in.
		const frame = cell * 0.35;
		const kept = [{ x: board.x - frame, y: board.y - HIDDEN * cell, w: board.w + frame * 2, h: board.h + HIDDEN * cell + frame }, ...[layout.next, layout.hold].filter((one) => !!one)];
		this.front.keep(kept);
		this.sparks.kept = kept;
		if (duel) this.duelBoard.put(duel.x, duel.y, duel.w / WIDTH, px);
	}

	setOptions(options: StageOptions): void {
		this.options = options;
		this.applyOptions();
	}

	openRoom(room: RoomInfo): void {
		this.reset();
		this.foesLeft = room.foes.length + room.queue.length;
		this.place = room.place;
		this.arm = armOf(room.weapon);
	}

	closeRoom(): void {
		this.reset();
	}

	// `seconds` is the time since the last call, not a clock.
	render(view: FrameView | null, alpha: number, seconds: number, page = seconds): void {
		// One NaN in here would sit in every timer for good.
		const dt = seconds > 0 ? Math.min(0.1, seconds) : 0;
		const wall = page > 0 ? Math.min(0.1, page) : 0;
		this.time += dt;
		this.view = view;
		if (this.lost) {
			this.front.render(wall);
			return;
		}
		this.govern();
		this.breathe(dt, view);
		this.shake.step(dt);
		this.sent += wall;
		if (this.strikes.length) {
			for (const one of this.strikes) if ((one.left -= wall) <= 0) this.struck(one.x, one.y, one.big);
			this.strikes = this.strikes.filter(({ left }) => left > 0);
		}

		for (const one of this.due) if ((one.left -= dt) <= 0) one.run();
		if (this.due.length) this.due = this.due.filter(({ left }) => left > 0);

		// The piece goes first: its lamp lights everything else.
		const shown = !!view && !!this.layout && view.int('phase') !== 0;
		this.drawBoard(shown ? view : null, alpha, dt);

		this.paint(shown ? view : null, dt);

		const { world, shake } = this;
		const cx = this.layout ? this.layout.board.x + this.layout.board.w / 2 : this.width / 2;
		const cy = this.layout ? this.layout.board.y + this.layout.board.h / 2 : this.height / 2;
		world.pivot.set(cx, cy);
		world.position.set(cx + shake.x, cy + shake.y);
		world.rotation = shake.turn;

		this.renderer.render(this.root);
		this.front.render(wall);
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
		this.front.spawn('hit', x, y, 170 * k, 170 * k, 0.26, sparks.random() * 6, 0.4);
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
		document.documentElement.style.removeProperty('--stage-heat');
		for (const part of [this.back, this.fore, this.board, this.duelBoard, this.piece, this.ghost, this.hold, ...this.next]) part.destroy();
		this.background.destroy();
		this.root.destroy({ children: true });
		this.square.destroy(true);
		this.renderer.destroy({ removeView: true });
	}

	// --- Housekeeping. --------------------------------------------------------

	private strength(): number {
		return this.calm?.matches ? 0 : this.options.shake;
	}

	private applyOptions = () => {
		this.sparks.amount = Math.max(0.12, Math.min(1, this.options.particles));
		this.arms.fine = this.sparks.amount;
		this.front.plain = this.arms.still = !!this.calm?.matches;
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
		this.debug.worn?.('lost');
	};
	private contextBack = () => {
		this.lost = false;
		this.debug.back?.();
	};

	private resize = () => {
		const width = Math.max(1, this.host.clientWidth);
		const height = Math.max(1, this.host.clientHeight);
		const px = Math.min(pixelRatio(), DENSITY[this.quality]!);
		if (width === this.width && height === this.height && px === this.px) return;
		this.width = width;
		this.height = height;
		this.px = px;
		this.renderer.resize(width, height, px);
		this.background.resize(width, height);
		this.front.resize(width, height, Math.min(px, 1.5));
		this.setLayout(this.layout);
	};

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
		this.resize();
	}

	private reset(): void {
		this.model.reset();
		this.duelModel.reset();
		this.sparks.clear();
		this.arms.clear();
		this.effects.clear();
		this.front.clear();
		this.strikes = [];
		this.due = [];
		this.trapLeft = -1;
		this.trapSince = 9;
		this.sent = 9;
		this.shake.still();
		this.pieceId = this.frame = this.alarmFoe = -1;
		this.gauge = this.gaugeHold = this.flip = this.dim = this.fog = this.barred = 0;
		this.cold = this.heavy = this.dead = this.danger = this.alarm = this.alarmLeft = 0;
		this.blaze = this.duelGauge = this.stack = 0;
		this.overdrive = false;
		this.clearAge = 9;
	}

	private breathe(dt: number, view: FrameView | null): void {
		const u = this.background.u;
		let want = 0;
		if (view) {
			this.overdrive = view.int('overdrive') > 0;
			const combo = view.int('combo');
			want = Math.min(1, (view.int('flow') / 1000) * 0.72 + Math.min(combo, 8) * 0.055);
			if (this.overdrive) want = 1;
			this.stack = view.int('stack');
			const device = view.int('device');
			this.trapLeft = device < 0 || view.int('phase') !== 2 ? -1 : device / 50;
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
		} else {
			this.overdrive = false;
			this.trapLeft = -1;
		}
		this.trapSince += dt;
		this.heat = ease(this.heat, want * (1 - this.dead), dt, 2.6);
		this.over = ease(this.over, this.overdrive ? 1 : 0, dt, this.overdrive ? 10 : 2.5);

		this.alarmLeft = Math.max(0, this.alarmLeft - dt);
		if (this.alarmLeft > 0) {
			// Quicker as it comes closer.
			const rate = 5 + 13 * Math.exp(-this.alarmLeft * 0.9);
			this.alarm = ease(this.alarm, 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(this.time * rate), 2), dt, 20);
		} else this.alarm = ease(this.alarm, 0, dt, 7);

		this.flip = Math.max(0, this.flip - dt);
		this.blaze = ease(this.blaze, 0, dt, 5);
		this.clearAge += dt;
		u.uTime = this.time;
		u.uMelt = this.scene === 'home' ? 1 : 0;
		u.uPlace = this.place;
		if (u.uPointer[2]! > 0) u.uPointer[2] = ease(u.uPointer[2]!, 0.35, dt, 0.8);

		// The page stands its foes in the same firelight. Written in steps,
		// because each write restyles them.
		const shown = Math.round(this.under() * 20) / 20;
		if (shown !== this.shownHeat) {
			this.shownHeat = shown;
			document.documentElement.style.setProperty('--stage-heat', String(shown));
		}

		// Loose embers, so nothing hot ever stands perfectly still.
		const rate = this.scene === 'home' ? 5 : this.scene === 'plate' ? 8 : this.scene === 'battle' ? 1.5 + 34 * this.heat * this.heat + 40 * this.over : 1.2;
		this.drip += rate * dt * this.sparks.amount;
		while (this.drip >= 1) {
			this.drip--;
			const s = this.sparks;
			s.add(LOOK_EMBER, s.random() * this.width, this.height + 6, s.between(-18, 18), -s.between(60, 190) * (1 + this.over), s.between(1.6, 4.2), s.between(1.8, 4.2), 0.15, -14, s.between(0.6, 0.95));
		}
	}

	// Inside out, or not: a frame, not a fade. Never for those who asked for
	// a still screen.
	private inverted(): boolean {
		return this.flip > 0 && !this.calm?.matches;
	}

	// How much firelight reaches the underside of things, 0..1.
	private under(): number {
		return this.scene === 'battle' ? Math.min(1, this.heat + this.blaze * 0.3) : 0;
	}

	// --- Everything that is not a cell. ----------------------------------------

	private paint(view: FrameView | null, dt: number): void {
		const { layout, width, height, cell, time } = this;
		const back = this.back.ink;
		const fore = this.fore.ink;
		back.begin();
		fore.begin();
		const flip = this.inverted();
		const under = this.under();
		const look: WellLook = {
			time, under, flip, over: this.over, heat: Math.min(1, this.heat + this.blaze * 0.22),
			danger: Math.max(this.danger, this.over * 0.62), stack: this.stack, gauge: this.gauge,
			alarm: this.alarm, sealed: view?.int('sealed') ?? 0, cold: this.cold, heavy: this.heavy,
			dim: this.dim > 0.5, lampX: this.board.u.uLamp[0]!, lampY: this.board.u.uLamp[1]!,
		};
		this.background.quad.visible = this.scene === 'home' || this.scene === 'map';
		if (this.scene === 'plate') backdrop(back, width, height, time, 0.5 + 0.5 * Math.sin(time * 0.7), this.place);
		else if (this.scene === 'battle') {
			if (flip) {
				const b = layout?.board;
				burn(back, width, height, b ? b.x + b.w / 2 : width / 2, b ? b.y + b.h / 2 : height / 2, time);
			} else room(back, width, height, layout, cell, look, this.place, { trap: { left: this.trapLeft, since: this.trapSince }, fine: this.quality, still: !!this.calm?.matches });
		}
		if (view && layout) {
			const { hold, next, duel } = layout;
			well(back, layout.board, cell, look, true);
			if (hold) slot(back, hold, Math.min(hold.w, hold.h) / 3, look, 'br');
			if (next) slot(back, next, Math.min(next.w, next.h) / 3, look, 'tr');
			if (duel) {
				this.duelGauge = ease(this.duelGauge, Math.min(20, view.int('duelPending')), dt, 18);
				well(back, duel, duel.w / WIDTH, { ...look, danger: 0, alarm: 0, sealed: 0, cold: 0, heavy: 0, dim: false, gauge: this.duelGauge }, false);
			}
			if (hold && this.barred > 0.02) bars(fore, hold, Math.min(hold.w, hold.h) / 3, this.barred);
			if (next && this.fog > 0.02) {
				const size = Math.min(next.w, next.h) / 3;
				fog(fore, pastFirst(next, PREVIEWS, size), size, time, this.fog);
			}
		}
		this.effects.step(dt);
		// Splinters come out from behind the big shape, never in front of it.
		this.sparks.step(dt, fore);
		this.effects.draw(fore);
		this.sparks.throw(dt, fore);
		// Last of what is behind the cells: over the walls, and under every block.
		this.arms.throw(dt, back);
		this.back.send();
		this.fore.send();
	}

	// --- The board. -----------------------------------------------------------

	private readonly cellAt = (i: number) => this.view!.int('board', i);
	private readonly duelAt = (i: number) => this.view!.int('duelBoard', i);

	private drawBoard(view: FrameView | null, alpha: number, dt: number): void {
		const { layout, board } = this;
		const on = !!view && !!layout;
		board.quad.visible = on;
		this.duelBoard.quad.visible = on && !!layout.duel;
		if (!on) {
			this.piece.quad.visible = this.ghost.quad.visible = this.hold.quad.visible = false;
			for (const sheet of this.next) sheet.quad.visible = false;
			return;
		}
		const changed = this.model.sync(this.cellAt);
		if (this.model.step(dt) || changed) board.drawBoard(this.model);

		this.drawPiece(view, layout, alpha);

		const inverted = this.inverted() ? 1 : 0;
		const b = board.u;
		b.uDim = this.dim;
		b.uInvert = inverted;
		b.uDead = this.dead;
		b.uUnder = this.under();
		this.ghost.u.uInvert = this.piece.u.uInvert = inverted;

		this.drawSide(view, layout, inverted);
		if (layout.duel) {
			const moved = this.duelModel.sync(this.duelAt);
			if (this.duelModel.step(dt) || moved) this.duelBoard.drawBoard(this.duelModel);
			this.duelBoard.u.uInvert = inverted;
		}
	}

	private drawPiece(view: FrameView, layout: StageLayout, alpha: number): void {
		const { at, local, lastShape, cell, piece, ghost } = this;
		const form = view.int('form');
		const lamp = this.board.u.uLamp;
		if (form < 0 || view.int('phase') > 2) {
			piece.quad.visible = ghost.quad.visible = false;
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
		// Only a fall of its own is smoothed. Anything the player's thumb did is there at
		// once, or the controls feel like they are under water.
		const frame = view.int('frame');
		if (!same || top < this.nowY || view.int('soft')) this.wasY = this.nowY = top;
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

	private drawSide(view: FrameView, layout: StageLayout, inverted: number): void {
		this.hold.u.uInvert = inverted;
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
		for (let i = 0; i < PREVIEWS; i++) {
			const sheet = this.next[i]!;
			const form = view.int('next', i);
			sheet.quad.visible = !!next && form >= 0;
			if (!next || form < 0) continue;
			const down = next.h >= next.w;
			const w = down ? next.w : next.w / PREVIEWS;
			const h = down ? next.h / PREVIEWS : next.h;
			const cell = Math.min(w / 4.7, h / 2.8);
			sheet.drawShape(form, 0);
			sheet.put(next.x + (down ? 0 : i * w) + (w - shapeWidth(form) * cell) / 2, next.y + (down ? i * h : 0) + (h - shapeHeight(form) * cell) / 2, cell, px);
		}
	}

	// --- What happened. -------------------------------------------------------

	private kick(dx: number, dy: number, turn = 0): void {
		const k = this.strength() * Math.min(1, this.width / 900 + 0.35);
		if (k > 0) this.shake.kick(dx * k, dy * k, turn * k);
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
			case 'swept':
				this.model.sweep(event.rows);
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
					if (y - from > cell * 2) effects.spawn('trail', x, from, w, y - from, 0.24, seed, right - left + 1);
					effects.spawn('impact', x - cell * 3, y - cell * 1.6, w + cell * 6, cell * 3.2, 0.28, seed, 1.35);
					sparks.burst(LOOK_SPARK, 9, x, y - 3, Math.PI + 0.35, 0.4, 460, 0.32, 3.4, 1300);
					sparks.burst(LOOK_SPARK, 9, x + w, y - 3, -0.35, 0.4, 460, 0.32, 3.4, 1300);
					this.kick(0, 4.5);
				} else {
					effects.spawn('impact', x - cell, y - cell * 0.7, w + cell * 2, cell * 1.4, 0.2, seed, 0.6);
					sparks.burst(LOOK_SPARK, 6, x + w / 2, y - 2, UP, 1.5, 220, 0.3, 2.6, 1000);
					this.kick(0, 1.4);
				}
				return;
			}
			case 'clear':
				this.clearSpin = event.spin;
				this.clearCombo = event.combo;
				this.tear(event.rows, event.cells, board);
				if (event.spin > 0) {
					const r = cell * (event.spin === 2 ? 6.4 : 4.2);
					effects.spawn('spin', this.lockX - r, this.lockY - r, r * 2, r * 2, event.spin === 2 ? 0.62 : 0.42, seed);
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
					effects.spawn('pillar', midX - w / 2, -20, w, floor + 20, 0.62, seed, 0.5);
					this.blaze = Math.max(this.blaze, 1.5);
					sparks.burst(LOOK_SPARK, 90, midX, this.clearY, UP, 0.35, 1500, 0.8, 7, 700, 1.3);
					this.kick(0, 12);
				}
				if (event.perfect) {
					const r = Math.hypot(this.width, this.height) * 0.62;
					front.spawn('ring', midX, midY, r * 2, r * 2, 0.8, seed, 0.12);
					for (let i = 0; i < 3; i++) sparks.burst(LOOK_SPARK, 80, board.x + (board.w * (i + 0.5)) / 3, floor, UP, 0.9, 1500, 1.2, 6, 800, 1.1);
					this.blaze = Math.max(this.blaze, 1.6);
					this.kick(0, -10);
				}
				return;
			case 'damage':
				this.throwDamage(event, board);
				return;
			case 'cancel': {
				const rows = Math.max(1, Math.min(event.rows, 20));
				const mid = floor - Math.max(0, this.gauge - rows / 2) * cell;
				effects.spawn('hit', board.x - cell * 3.2, mid - cell * 3, cell * 6, cell * 6, 0.34, seed, 0, 1);
				for (let i = 0; i < rows; i++) {
					const y = floor - (Math.max(0, this.gauge - i) - 0.5) * cell;
					sparks.burst(LOOK_COOL, 9, board.x - cell * 0.2, y, Math.PI, 1.5, 420, 0.5, 4.6, 700);
					sparks.burst(LOOK_COAL, 3, board.x - cell * 0.2, y, Math.PI, 1.3, 260, 0.7, 8, 1300);
				}
				return;
			}
			case 'incoming': {
				const target = this.view?.int('target') ?? 0;
				const rect = this.foe(target);
				// Thrown back by a foe that is shut: they leave it as the blow gets there.
				const shut = (this.view?.int('foeCounter', target) ?? 0) > 0;
				this.sendRows(rect.x + rect.w / 2, rect.y + rect.h * 0.6, event.rows, board, shut ? 0.36 : 0);
				return;
			}
			case 'swept': {
				const side = cell * 3;
				effects.spawn('shear', board.x - side, floor - cell * 1.5, board.w + side * 2, cell * 2, 0.24, seed);
				for (let i = 0; i < 10; i++) {
					const x = board.x + (i / 9) * board.w;
					sparks.burst(LOOK_COAL, 3, x, floor - cell * 0.5, i < 5 ? Math.PI : 0, 0.7, 620, 0.5, 8, 1300);
				}
				this.kick(0, 5);
				return;
			}
			case 'rise': {
				const k = Math.min(1, 0.45 + event.rows * 0.12);
				const top = floor - event.rows * cell;
				effects.spawn('impact', board.x - cell, floor - cell * 1.6, board.w + cell * 2, cell * 3.2, 0.34, seed, 0.9 * k);
				for (let i = 0; i < 5; i++) {
					const x = board.x + (i + 0.5) * board.w * 0.2;
					sparks.burst(LOOK_COAL, 5 * k, x, top, UP, 0.7, 520, 0.6, 9, 1700);
					sparks.burst(LOOK_SOOT, 1, x, floor, UP, 0.6, 160, 0.8, 12, 600);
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
				front.behind('blast', x, y, big * 1.5, big * 1.5, 0.55, seed);
				front.behind('ring', x, y, big * 2.4, big * 2.4, 0.5, seed, 0.16);
				this.hidden(() => {
					sparks.burst(LOOK_CHIP, 54, x, y, UP, 1.7, 980, 1.4, big * 0.13, 1700, 1.1);
					sparks.burst(LOOK_SPARK, 150, x, y, 0, Math.PI, 1400, 0.8, 6.5, 700, 1.9);
					sparks.burst(LOOK_SOOT, 6, x, r.y + r.h, UP, 1.4, 300, 0.9, big * 0.12, 700);
				});
				this.blaze = Math.max(this.blaze, 2.4);
				this.kick(x > midX ? 14 : -9, y < midY ? -10 : 6, 0.016);
				return;
			}
			case 'phase': {
				if (event.foe === this.alarmFoe) this.alarmLeft = 0;
				const r = this.foe(event.foe);
				const x = r.x + r.w / 2;
				const y = r.y + r.h / 2;
				const big = Math.max(r.w, r.h);
				front.behind('ring', x, y, big * 2.2, big * 2.2, 0.55, seed, 0.24);
				front.behind('hit', x, y, big, big, 0.24, seed, 3);
				this.hidden(() => {
					sparks.burst(LOOK_CHIP, 70, x, y, UP, Math.PI, 1000, 1.5, big * 0.13, 1600, 1);
					sparks.burst(LOOK_SPARK, 150, x, y, 0, Math.PI, 1350, 0.9, 6.5, 500, 1.8);
					sparks.burst(LOOK_SOOT, 8, x, r.y + r.h, UP, 1.5, 360, 1.1, big * 0.14, 700);
				});
				this.blaze = Math.max(this.blaze, 2);
				this.kick(x > midX ? 13 : -9, y < midY ? -9 : 6, 0.014);
				return;
			}
			case 'shatter': {
				const r = this.foe(event.foe);
				const x = r.x + r.w / 2;
				const y = r.y + r.h / 2;
				const big = Math.max(r.w, r.h);
				front.behind('blast', x, y, big * 1.7, big * 1.7, 0.6, seed);
				this.hidden(() => {
					sparks.burst(LOOK_CHIP, 46, x, y, UP, Math.PI, 1100, 1.2, big * 0.11, 1600, 1.1);
					sparks.burst(LOOK_SPARK, 130, x, y, 0, Math.PI, 1450, 0.8, 6.5, 600, 1.9);
				});
				this.blaze = Math.max(this.blaze, 1.8);
				this.kick(x > midX ? 11 : -7, y < midY ? -8 : 5, 0.01);
				return;
			}
			case 'countered': {
				const r = this.foe(event.foe);
				const x = r.x + r.w / 2;
				const y = r.y + r.h * 0.55;
				const big = Math.max(r.w, r.h);
				front.behind('hit', x, y, big * 1.5, big * 1.5, 0.42, seed, 2, 1);
				front.behind('ring', x, y, big * 2, big * 2, 0.45, seed, 0.16, 1);
				this.hidden(() => sparks.burst(LOOK_COOL, 60, x, y, Math.atan2(midY - y, midX - x), 1.1, 1050, 0.6, 5.5, 500));
				// The blow, sent back as rows, unless the sim has told of them already.
				if (this.sent > SENT) this.sendRows(x, y, event.rows, board, 0);
				this.kick(x > midX ? -9 : 6, y < midY ? 7 : 0, -0.008);
				return;
			}
			case 'device':
				this.trapSince = 0;
				this.trap(event.id, event.foe, board);
				return;
			case 'next': {
				// It lands a moment after it is let in.
				const r = this.foe(event.foe);
				const x = r.x + r.w / 2;
				const y = r.y + r.h;
				this.due.push({
					left: LANDING,
					run: () => {
						front.behind('impact', x, y, r.w * 1.5, r.h * 0.5, 0.34, seed, 1.1);
						this.hidden(() => {
							for (const side of [-1, 1]) sparks.burst(LOOK_SOOT, 5, x + side * r.w * 0.3, y, side > 0 ? -0.4 : Math.PI + 0.4, 0.4, 420, 0.7, r.w * 0.1, 500);
							sparks.burst(LOOK_SPARK, 30, x, y, UP, 1.4, 620, 0.5, 5, 1100);
						});
						this.kick(0, 9);
					},
				});
				return;
			}
			case 'boom': {
				const r = this.foe(0);
				const x = r.x + r.w * 0.5;
				const y = r.y + r.h * 0.7;
				const big = Math.max(r.w, r.h);
				const far = Math.hypot(midX - x, midY - y);
				front.behind('blast', x, y, big * 1.9, big * 1.9, 0.62, seed);
				// Out to the far wall of the well, and through it.
				front.behind('ring', x, y, far * 2.5, far * 2.5, 0.5, seed, 0.14);
				this.hidden(() => {
					sparks.burst(LOOK_CHIP, 50, x, y, UP, Math.PI, 1200, 1.2, big * 0.09, 1500, 1);
					sparks.burst(LOOK_SPARK, 170, x, y, 0, Math.PI, 1600, 0.8, 7, 500, 1.7);
					sparks.burst(LOOK_SOOT, 14, x, y, UP, Math.PI, 520, 1.2, big * 0.15, 300);
				});
				this.blaze = Math.max(this.blaze, 2.6);
				this.kick(x > midX ? -18 : 12, y < board.y ? 17 : 6, -0.022);
				return;
			}
			case 'proc':
				if (event.what !== 'damage') return;
				if (event.card === 'heavy_hand') this.hammer(event.foe);
				else if (event.card === 'deep_bank') this.eruption();
				return;
			case 'down': {
				if (event.foe === this.alarmFoe) this.alarmLeft = 0;
				const r = this.foe(event.foe);
				const x = r.x + r.w / 2;
				const y = r.y + r.h / 2;
				const big = Math.max(r.w, r.h);
				const last = this.foesLeft === 0;
				// With others still to come the game goes on under it.
				front[last ? 'spawn' : 'behind']('blast', x, y, big * (last ? 2.9 : 2.1), big * (last ? 2.9 : 2.1), last ? 1.05 : 0.8, seed);
				sparks.shy = !last;
				sparks.burst(LOOK_CHIP, last ? 80 : 40, x, y, UP, Math.PI, 1100, 1.5, big * 0.12, 1500, 1);
				sparks.burst(LOOK_SPARK, last ? 220 : 90, x, y, 0, Math.PI, 1500, 0.95, 7, 600, 1.7);
				sparks.burst(LOOK_SOOT, 10, x, y, UP, Math.PI, 420, 1.3, big * 0.16, 900);
				sparks.shy = false;
				this.blaze = Math.max(this.blaze, last ? 2.6 : 1.8);
				this.kick(x > midX ? 14 : -9, y < midY ? -10 : 6, last ? 0.02 : 0.01);
				return;
			}
			case 'overdrive':
				if (event.on) {
					this.flip = FLIP_SECONDS;
					this.over = 1;
					this.heat = 1;
					this.blaze = Math.max(this.blaze, 0.8);
					for (const side of [-1, 1]) {
						sparks.burst(LOOK_SPARK, 80, midX + (side * board.w) / 2, floor, UP + side * 0.35, 0.5, 1700, 1, 7, 700, 1.2);
					}
					this.kick(0, -13);
				} else {
					sparks.burst(LOOK_SOOT, 8, midX, floor, UP, 1.4, 260, 1.4, 20, 500);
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
					for (let i = 0; i < 4; i++) sparks.burst(LOOK_SPARK, 40, board.x + (i / 3) * board.w, floor, UP, 0.5, 1500, 1.2, 6, 900, 1);
				} else {
					sparks.burst(LOOK_SOOT, 10, midX, midY, UP, 1.6, 240, 1.6, 22, 500);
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
			effects.spawn('tear', board.x - side, board.y + (sorted[i]! - HIDDEN) * cell, wide, n * cell, 0.5, sparks.random() * 9, board.w / wide, n);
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
		this.kick(0, [0, 1.5, 3.5, 6, 3][Math.min(4, sorted.length)]!);
	}

	private throwDamage(event: Extract<CoreEvent, { t: 'damage' }>, board: Rect): void {
		const { sparks, cell } = this;
		const tier = Math.max(0, Math.min(3, event.tier));
		const hit = HIT[tier]!;
		const rect = this.foe(event.foe);
		const tx = rect.x + rect.w / 2;
		const ty = rect.y + rect.h / 2;
		// Fire, cracks and cards do their work over there: nothing leaves the board.
		if (event.from === 'burn') {
			this.hidden(() => sparks.burst(LOOK_EMBER, 9, tx, ty, UP, 1.1, 190, 0.8, 3.4, -80, 1.5));
			return;
		}
		if (event.from === 'shatter' || event.from === 'card') return;
		// Thrown at the one before, and heard of only as it lands: up off the
		// floor and straight into whoever has stepped in.
		if (event.from === 'carry') {
			const foot = rect.y + rect.h;
			this.hidden(() => sparks.burst(LOOK_SPARK, hit.burst * 0.6, tx, foot, UP, 0.8, hit.speed * 1.2, 0.45, 4 + tier, 500));
			this.lands(tier, event.foe, UP, tx, ty);
			return;
		}
		const fresh = event.from === 'clear' && this.clearAge < 0.4;
		const eaten = event.guarded > 0 && event.amount <= event.guarded;
		if (this.arm && event.from === 'clear') {
			const spin = fresh ? this.clearSpin : 0;
			this.arms.swing({
				arm: this.arm, tier, foe: event.foe, weak: event.weak, eaten, spin, combo: fresh ? this.clearCombo : 0,
				x: board.x + board.w / 2, y: fresh ? this.clearY : board.y + board.h * 0.6,
				at: rect, cell, seed: Math.floor(sparks.random() * 900), spread: board.w,
			});
			return;
		}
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
				hit.span * (lead ? 1 : sparks.between(0.95, 1.35)), DRAWN + (lead ? 0 : sparks.random() * 0.1),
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
		if (land === LAND_GUARD) {
			const rect = this.foe(bolt.foe);
			const big = Math.max(rect.w, rect.h);
			front.spawn('hit', x, y, big * 1.6, big * 1.6, 0.4, seed, 1, 1);
			sparks.burst(LOOK_COOL, 30, x, y, angle + Math.PI, 0.9, 760, 0.5, 5, 700);
			return;
		}
		this.lands(land, bolt.foe, angle, x, y, weak);
	};

	private lands(land: number, foe: number, angle: number, x: number, y: number, weak = false): void {
		const { sparks, front } = this;
		const rect = this.foe(foe);
		const big = Math.max(rect.w, rect.h);
		const seed = sparks.random() * 9;
		const hit = HIT[land]!;
		// Never more than half the body: what the blow does to it is the show.
		const size = Math.min(rect.w, rect.h) * Math.min(0.5, hit.flash * (weak ? 1.25 : 1));
		front.spawn('hit', x, y, size, size, 0.24 + 0.08 * land, seed, land);
		// Most of it splashes back the way it came, some goes straight through.
		sparks.burst(LOOK_SPARK, hit.burst * 0.7, x, y, angle + Math.PI, 1.3, hit.speed, 0.6, 4 + land, 800);
		sparks.burst(LOOK_SPARK, hit.burst * 0.5, x, y, angle, 0.7, hit.speed * 1.3, 0.5, 4 + land, 500);
		if (land > 0) sparks.burst(LOOK_CHIP, land * 6, x, y, angle, 1.6, hit.speed * 0.7, 0.9, big * 0.05, 1500, 1);
		this.blaze = Math.max(this.blaze, 0.7 + 0.5 * land);
		this.kick(Math.cos(angle) * hit.kick, Math.sin(angle) * hit.kick);
	}

	// The same weight as a fireball of its tier, let out the weapon's own way.
	private readonly armLands = (blow: Blow, angle: number, x: number, y: number) => {
		const { sparks, front, layout } = this;
		if (!layout) return;
		const { arm, tier, at, seed, spin, combo, cell } = blow;
		const big = Math.max(at.w, at.h);
		const hit = HIT[tier]!;
		if (blow.eaten) {
			front.spawn('hit', x, y, big * 1.6, big * 1.6, 0.4, seed / 100, 1, 1);
			sparks.burst(LOOK_COOL, 30, x, y, angle + Math.PI, 0.9, 760, 0.5, 5, 700);
			return;
		}
		const size = Math.min(at.w, at.h) * Math.min(0.5, hit.flash * (blow.weak ? 1.25 : 1));
		const span = 0.24 + 0.08 * tier;
		const own = seed / 100;
		const long = Math.hypot(x - blow.x, y - blow.y);
		if (arm === 'awl') {
			front.behind('thrust', x, y, size, size, span, own, angle, tier, angle, at.w, at.h);
			// Neither this nor the fire below leaves the foe's own box, which on a
			// phone stands over the top of the well: it is not to be cut off there.
			front.spawn('stab', x, y, at.w, at.h, spin ? 0.6 : 0.42, own, angle, tier, spin, cell, long);
			// In at one side, out at the other, and nearly all of it out.
			const [ox, oy] = [x + Math.cos(angle) * big * 0.42, y + Math.sin(angle) * big * 0.42];
			sparks.burst(LOOK_SPARK, hit.burst * 0.35, x, y, angle + Math.PI, 0.5, hit.speed, 0.5, 4 + tier, 700);
			sparks.burst(LOOK_SPARK, hit.burst * 0.85, ox, oy, angle, spin ? 0.6 : 0.3, hit.speed * 1.5, 0.55, 4 + tier, 400);
			if (tier > 0) sparks.burst(LOOK_CHIP, tier * 6, ox, oy, angle, 0.7, hit.speed * 0.9, 0.9, big * 0.05, 1500, 1);
			// Clean through a shield that is still up.
			if (spin && (this.view?.int('foeGuard', blow.foe) ?? 0) > 0) sparks.burst(LOOK_COOL, 24, x, y, angle + Math.PI, 1.2, 640, 0.5, 5, 700);
			this.kick(Math.cos(angle) * hit.kick, Math.sin(angle) * hit.kick, spin ? 0.0012 * hit.kick : 0);
		} else if (arm === 'chain') {
			front.behind('coil', x, y, at.w, at.h, 0.4, own, angle, tier, 10 * Math.min(9, combo), cell, long);
			front.behind('lash', x, y, size, size, span, own, 0.35, tier, angle, at.w, at.h);
			// Dragged across it, so off along it both ways.
			for (const side of [0.35, 0.35 + Math.PI]) sparks.burst(LOOK_SPARK, hit.burst * 0.6, x, y, side, 0.5, hit.speed * 1.2, 0.55, 4 + tier, 800);
			if (tier > 0) sparks.burst(LOOK_CHIP, tier * 6, x, y, UP, 1.6, hit.speed * 0.7, 0.9, big * 0.05, 1500, 1);
			// It pulls: back towards the hand.
			this.kick(-Math.cos(angle) * hit.kick, -Math.sin(angle) * hit.kick);
		} else {
			front.spawn('scorch', x, y, at.w, at.h, 0.8 + 0.1 * tier, own, angle, tier, 0, cell, long);
			sparks.burst(LOOK_SPARK, hit.burst * 0.75, x, y, angle, 1.5, hit.speed, 0.6, 4 + tier, 300);
			sparks.burst(LOOK_EMBER, hit.burst * 0.45, x, y, UP, 1.4, hit.speed * 0.5, 1.1, 3 + 0.5 * tier, -120, 1.6);
			if (tier > 0) sparks.burst(LOOK_SOOT, tier * 2, x, y, UP, 0.9, 260, 0.9, big * 0.07, -60);
			this.kick(Math.cos(angle) * hit.kick, Math.sin(angle) * hit.kick);
		}
		this.blaze = Math.max(this.blaze, 0.7 + 0.5 * tier);
	};
	private readonly lashes = (blow: Blow, strand: number, angle: number, x: number, y: number) => {
		const { sparks, front, layout } = this;
		if (!layout) return;
		const { at, tier, seed, combo, cell } = blow;
		const lean = strand & 1 ? -0.4 : 0.4;
		front.behind('coil', x, y, at.w, at.h, 0.4, seed / 100 + strand, angle, tier, strand + 10 * Math.min(9, combo), cell, Math.hypot(x - blow.x, y - blow.y));
		for (const side of [lean, lean + Math.PI]) sparks.burst(LOOK_SPARK, 5 + 2 * tier, x, y + (strand - 2) * at.h * 0.08, side, 0.4, 560 + 90 * strand, 0.4, 3.5 + 0.5 * tier, 800);
		this.kick(strand & 1 ? 1.5 : -1.5, 0);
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
			front.spawn('gather', x, y, big * 1.9, big * 1.9, 0.8, seed, intent === 'guard' ? 1 : 0);
			return;
		}
		if (intent === 'counter') {
			front.behind('gather', x, y, big * 1.7, big * 1.7, 0.6, seed, 0);
			this.hidden(() => sparks.burst(LOOK_COOL, 34, x, y, 0, Math.PI, 560, 0.5, 4.5, 500));
			this.kick(0, 4);
			return;
		}
		if (intent === 'rage') {
			front.behind('ring', x, y, big * 2.2, big * 2.2, 0.5, seed, 0.2);
			this.hidden(() => {
				sparks.burst(LOOK_SPARK, 70, x, y, UP, Math.PI, 900, 0.7, 5.5, 400);
				sparks.burst(LOOK_SOOT, 8, x, y, UP, 1.3, 420, 1.1, big * 0.1, -60);
			});
			this.blaze = Math.max(this.blaze, 1.6);
			this.kick(x > board.x + board.w / 2 ? 7 : 5, 6, 0.01);
			return;
		}
		if (intent === 'smash') {
			this.alarmLeft = 0;
			this.alarm = 2;
			this.blaze = Math.max(this.blaze, 1.6);
			this.effects.spawn('claw', board.x - cell, board.y - cell, board.w + cell * 2, board.h + cell * 2, 0.5, seed);
			sparks.burst(LOOK_ALARM, 90, board.x + board.w / 2, board.y + board.h * 0.45, DOWN, 1.3, 1100, 0.7, 7, 900);
			sparks.burst(LOOK_COAL, 24, board.x + board.w / 2, board.y + board.h * 0.45, DOWN, 1.5, 700, 0.9, cell * 0.35, 1500, 1);
			// Out of the frame of the well, not across what is in it.
			this.hidden(() => {
				for (const side of [-1, 1]) sparks.burst(LOOK_SPARK, 50, board.x + board.w / 2 + side * (board.w / 2 + 8), board.y + board.h, UP + side * 0.7, 0.6, 1300, 0.8, 6, 900, 1.4);
			});
			this.kick(x > board.x + board.w / 2 ? -20 : -13, y < board.y ? 18 : 11, -0.026);
			return;
		}
		sparks.burst(LOOK_ALARM, 16, x, y + big * 0.2, DOWN, 1.4, 420, 0.4, 4.5, 500);
		if (intent === 'strike' || intent === 'barrage') return;
		const land = LAND_ACT + INTENTS.indexOf(intent);
		if (intent === 'steal') {
			for (let i = 0; i < 9; i++) sparks.bolt(LOOK_SPARK, board.x + sparks.random() * board.w, board.y + board.h - 4, x, y, sparks.between(-0.5, 0.5), 0.5, i * 0.03, 6, i === 8 ? land : -1, foe);
			return;
		}
		const to = intent === 'fog' ? layout?.next && pastFirst(layout.next, PREVIEWS, 0) : intent === 'bar' ? layout?.hold : null;
		const tx = to ? to.x + to.w / 2 : board.x + board.w / 2;
		const ty = to ? to.y + to.h / 2 : intent === 'heavy' || intent === 'seal' ? board.y : board.y + board.h * 0.4;
		sparks.bolt(LOOK_ALARM, x, y, tx, ty, 0.24, 0.3, 0, 10, land, foe);
	}

	// Thrown now, and lost to sight where the well and its columns are.
	private hidden(toss: () => void): void {
		this.sparks.shy = true;
		toss();
		this.sparks.shy = false;
	}
	private sendRows(x: number, y: number, rows: number, board: Rect, wait: number): void {
		const { cell, sparks } = this;
		const floor = board.y + board.h;
		const n = Math.min(8, Math.max(1, rows));
		for (let i = 0; i < n; i++) {
			sparks.bolt(LOOK_ALARM, x, y, board.x - cell * 0.18, floor - (this.gauge + i + 0.5) * cell, -0.25 - 0.05 * i, 0.34, wait + i * 0.045, 11, LAND_GAUGE, 0);
		}
		this.gaugeHold = wait + 0.34;
		this.sent = 0;
	}

	// --- What the place does. ---------------------------------------------------

	private trap(id: DeviceId, index: number, board: Rect): void {
		const { front, sparks, layout, cell } = this;
		const r = this.foe(index);
		const x = r.x + r.w / 2;
		const y = r.y + r.h / 2;
		const big = Math.min(r.w, r.h);
		const seed = sparks.random() * 9;
		const { mast, ladle, heart } = survey(this.width, this.height, layout, cell);
		const bolt = (x0: number, y0: number, x1: number, y1: number, span: number, wait: number) => front.behind('bolt', (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, span, seed, wait);
		if (id === 'lightning') {
			// Out of the cloud, down the mast, and across.
			bolt(mast.x - big * 0.1, -20, mast.x, mast.y, 0.3, 0);
			bolt(mast.x, mast.y, x, r.y + r.h * 0.4, 0.42, 0.1);
			front.behind('hit', x, r.y + r.h * 0.4, big * 0.66, big * 0.66, 0.34, seed, 2, 1);
			this.hidden(() => {
				sparks.burst(LOOK_COOL, 90, x, r.y + r.h * 0.4, UP, Math.PI, 1250, 0.7, 6, 700, 1.7);
				sparks.burst(LOOK_CHIP, 16, x, y, UP, 1.7, 760, 1, big * 0.07, 1600, 1);
				sparks.burst(LOOK_COOL, 24, mast.x, mast.y, UP, Math.PI, 620, 0.5, 4.5, 900);
			});
			this.kick(x > board.x + board.w / 2 ? 8 : 5, 12, 0.01);
		} else if (id === 'crucible') {
			front.behind('ladle', x, y, r.w, r.h, POUR, seed, ladle.x, ladle.y, ladle.size);
			this.due.push({
				left: 0.13,
				run: () => {
					this.hidden(() => {
						sparks.burst(LOOK_SPARK, 110, x, r.y + r.h * 0.4, UP, 1.7, 900, 0.9, 6.5, 1100, 1.4);
						sparks.burst(LOOK_EMBER, 34, x, r.y + r.h * 0.6, UP, 1.6, 300, 1.4, 4, -30, 1.4);
						sparks.burst(LOOK_SOOT, 7, x, r.y + r.h, UP, 1.4, 320, 1, big * 0.12, 300);
					});
					this.blaze = Math.max(this.blaze, 2.2);
					this.kick(0, 11);
				},
			});
		} else {
			// The wave goes to where the gauge is: beside the well, or under it.
			const beside = !!layout?.hold && layout.hold.x < board.x;
			const gx = beside ? layout!.hold!.x + layout!.hold!.w / 2 : board.x + board.w * 0.4;
			const gy = beside ? board.y + board.h - cell : Math.min(this.height - 12, board.y + board.h + cell * 2.2);
			const far = Math.hypot(gx - heart.x, gy - heart.y) * 2.1;
			front.behind('ring', heart.x, heart.y, far, far, 0.5, seed, 0.07);
			this.hidden(() => sparks.burst(LOOK_SPARK, 80, heart.x, heart.y, Math.atan2(gy - heart.y, gx - heart.x), 0.8, 1500, 0.8, 6.5, 200, 1.1));
			this.kick(x > board.x + board.w / 2 ? -9 : 0, 8);
			this.due.push({
				left: 0.3,
				run: () => {
					front.behind('hit', gx, gy, cell * 5, cell * 5, 0.36, seed, 1);
					this.hidden(() => sparks.burst(LOOK_SPARK, 46, gx, gy, UP, 1.5, 620, 0.7, 5, 700));
				},
			});
		}
	}

	// --- Two cards that can be seen from here. ---------------------------------

	private hammer(foe: number): void {
		const r = this.foe(foe);
		const big = Math.min(r.w, r.h);
		const x = r.x + r.w / 2;
		const y = r.y + r.h * 0.3;
		const size = big * 0.62;
		this.front.behind('hammer', x + size / 2, y - size * 0.47, size, size, 0.62, 0, 0.2);
		this.strikes.push({ left: 0.124, x, y, big });
	}
	private struck(x: number, y: number, big: number): void {
		const { front, sparks } = this;
		front.behind('hit', x, y, big * 0.7, big * 0.5, 0.32, sparks.random() * 9, 2);
		this.hidden(() => {
			sparks.burst(LOOK_SPARK, 80, x, y, UP, 1.6, 1100, 0.7, 6, 1000);
			sparks.burst(LOOK_CHIP, 12, x, y, UP, 1.5, 620, 0.9, big * 0.06, 1600, 1);
		});
		this.blaze = Math.max(this.blaze, 1.5);
		this.kick(0, 10);
	}
	// Under every foe still standing.
	private eruption(): void {
		const { front, sparks, layout } = this;
		layout?.foes.forEach((r, i) => {
			if (this.view?.int('foeDown', i)) return;
			const x = r.x + r.w / 2;
			const floor = r.y + r.h;
			front.behind('geyser', x, r.y + r.h * 0.56, r.w * 0.96, r.h * 0.88, 0.62, sparks.random() * 9);
			this.hidden(() => {
				sparks.burst(LOOK_SPARK, 70, x, floor, UP, 0.6, 1300, 0.9, 6, 800, 1.3);
				sparks.burst(LOOK_SOOT, 5, x, floor, UP, 1.4, 340, 0.9, r.w * 0.1, 500);
			});
		});
		this.blaze = Math.max(this.blaze, 1.9);
		this.kick(0, -9);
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
					effects.spawn('trail', cx - cell / 2, board.y, cell, board.h, 0.3, seed + c, 1);
					sparks.burst(LOOK_SPARK, 18, cx, board.y + board.h, UP, 1.2, 520, 0.4, 4, 1200);
				}
				this.kick(0, 6);
				return;
			}
			case 'heavy':
				effects.spawn('impact', board.x - cell, board.y - cell, board.w + cell * 2, cell * 3, 0.35, seed, 1);
				this.kick(0, 11);
				return;
			case 'chill':
				for (let i = 0; i < 5; i++) sparks.burst(LOOK_COOL, 14, board.x + ((i + 0.5) * board.w) / 5, board.y + board.h, UP, 0.8, 520, 0.9, 4.5, 500);
				this.kick(0, 3);
				return;
			case 'dark':
				for (let i = 0; i < 9; i++) sparks.burst(LOOK_SOOT, 1, board.x + sparks.random() * board.w, board.y + sparks.random() * board.h, UP, Math.PI, 90, 1.1, cell * 1.3, 0);
				return;
			case 'fog':
				sparks.burst(LOOK_SOOT, 9, x, y, UP, Math.PI, 260, 1, cell * 0.8, 300);
				return;
			case 'bar':
				sparks.burst(LOOK_SPARK, 26, x, y, UP, Math.PI, 460, 0.4, 4.5, 1100);
				this.kick(-4, 2);
				return;
			case 'steal':
				this.front.spawn('gather', x, y, 220, 220, 0.5, seed);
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
			effects.spawn('tear', board.x - side, floor - cell, wide, cell, 0.45, seed, board.w / wide, 1);
			effects.spawn('shear', board.x - side, floor - cell * 1.5, wide, cell * 2, 0.3, seed);
			// One pass of a blade, left to right.
			for (let i = 0; i < 20; i++) sparks.burst(LOOK_SPARK, 4, board.x + (i / 19) * board.w, floor - cell, -0.45, 0.35, 700 + i * 30, 0.5, 5, 900);
			this.kick(8, 0);
		} else if (id.endsWith('cull')) {
			for (let i = 0; i < 4; i++) {
				const y = floor - (i + 0.5) * cell;
				sparks.burst(LOOK_COOL, 22, board.x - cell * 0.2, y, Math.PI, 1.2, 760, 0.6, 6, 600);
				sparks.burst(LOOK_COAL, 6, board.x - cell * 0.2, y, Math.PI, 1, 420, 0.8, 9, 1400);
			}
			effects.spawn('ring', board.x - cell * 5, floor - cell * 7, cell * 10, cell * 10, 0.4, seed, 0.2, 1);
			this.kick(-7, 0);
		} else {
			effects.spawn('pillar', board.x - cell, floor - board.h * 0.7, board.w + cell * 2, board.h * 0.7 + cell, 0.6, seed, 0.55);
			for (let i = 0; i < 5; i++) sparks.burst(LOOK_SPARK, 18, board.x + ((i + 0.5) * board.w) / 5, floor, UP, 0.4, 1200, 0.9, 6, 300, 1.4);
			this.kick(0, -7);
		}
	}
}
