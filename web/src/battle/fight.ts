import { Stepper } from '../app/loop';
import type { Action } from '../app/settings';
import { type Core, type FrameView, Key, type KeyCode } from '../core/api';
import { type CoreEvent, type FoeInfo, INTENTS, type RoomInfo } from '../core/types';
import type { Stage, StageLayout } from '../stage/types';

type Damage = Extract<CoreEvent, { t: 'damage' }>;
export type Deed = 'move' | 'turn' | 'drop' | 'hold';

export interface FightHost {
	core: Core;
	stage: Stage | null;
	// Every event, as the player sees it happen.
	heard(event: CoreEvent, fight: Fight): void;
	paused(on: boolean): void;
	// The last blow has been seen; the room is over.
	done(): void;
}

const KEYS: Partial<Record<Action, KeyCode>> = {
	left: Key.left, right: Key.right, soft: Key.soft, hard: Key.hard,
	hold: Key.hold, ccw: Key.ccw, cw: Key.cw, flip: Key.flip,
};
const DEEDS: Partial<Record<Action, Deed>> = {
	left: 'move', right: 'move', cw: 'turn', ccw: 'turn', flip: 'turn', hard: 'drop', hold: 'hold',
};
const LASTING: Action[] = ['left', 'right', 'soft'];

// How long the sparks of a hit are in the air before the foe feels it, by
// tier: what the stage throws and what the page prints have to meet.
export const TRAVEL = [430, 400, 370, 340] as const;
// What was left over from the last of a rush does not fly: the next one steps
// into it, a breath after it is there to be seen.
const CARRIED = 220;
const LAST_LOOK = 900; // ms between the last blow and the result.
const BREATH = 450; // ms of stillness when a pause is lifted.

export const PLAYING = 2;
const COUNTDOWN = 1;

// When the finger did it, and not when a busy page got round to hearing of it:
// a direction let go behind a slow picture has not gone on in the meantime.
const moment = () => {
	const now = performance.now();
	const at = (globalThis.event as Event | undefined)?.timeStamp || now;
	return Math.min(at, now);
};

// One room being played. It is not a component: the clock, the keys and the
// order things are seen in must not depend on when React gets round to it.
export class Fight {
	readonly stepper = new Stepper((ms) => this.go(ms));
	readonly deeds: Record<Deed, number> = { move: 0, turn: 0, drop: 0, hold: 0 };
	view: FrameView;
	paused = false;
	over = false;
	introduced = false;
	// Damage in the air, by foe: struck in the core, not yet seen.
	readonly flying = [0, 0, 0];
	readonly down = [false, false, false];
	// Which of a rush is standing there, as far as anyone has seen.
	wave = 0;
	booms = 0; // Times the bomb has gone off.
	layers = 0; // Broken off a vault.
	private readonly lands = [0, 0, 0]; // When the last hit in the air comes down.
	private readonly cracking = [false, false, false]; // Broken by a hit still in the air.

	private readonly watchers = new Set<(dt: number) => void>();
	private readonly listeners = new Set<(event: CoreEvent) => void>();
	private readonly states = new Set<() => void>();
	private late: { at: number; event: CoreEvent }[] = [];
	private now = 0;
	private last = -1; // How far the room has been brought.
	private drawn = -1; // When the last picture was.
	private phase = 0;
	private leaving = -1;
	private shock = 0; // Until when a blow has the picture standing still.
	private gone = false;
	private readonly held = new Set<Action>(); // In the order they went down.
	private way: Action | null = null; // Which direction the core is going.

	constructor(
		readonly room: RoomInfo,
		private readonly host: FightHost,
	) {
		this.view = host.core.frame();
		this.phase = this.view.int('phase');
		this.wave = this.view.int('wave');
		if (room.kind === 'vault') this.layers = this.view.int('foePhase');
	}

	// --- Watching. -------------------------------------------------------------

	// Called for every picture, after the room has moved.
	onFrame(watch: (dt: number) => void): () => void {
		this.watchers.add(watch);
		return () => void this.watchers.delete(watch);
	}
	onEvent(listen: (event: CoreEvent) => void): () => void {
		this.listeners.add(listen);
		return () => void this.listeners.delete(listen);
	}
	onState = (changed: () => void): (() => void) => {
		this.states.add(changed);
		return () => void this.states.delete(changed);
	};

	// Who is standing in that place. Of a rush, the one that has been seen to
	// step in: the sim may be a breath ahead.
	foe(at: number): FoeInfo | undefined {
		return (at === 0 && this.wave > 0 && this.room.queue[this.wave - 1]) || this.room.foes[at];
	}
	most(at: number): number {
		return this.foe(at)?.maxHp || this.view.int('foeMaxHp', at);
	}
	// What a foe has left as far as anyone has seen.
	life(foe: number): number {
		if (foe === 0 && this.view.int('wave') !== this.wave) return 0;
		return Math.min(this.view.int('foeMaxHp', foe), this.view.int('foeHp', foe) + this.flying[foe]!);
	}
	// Down from a break and open to double, once the hit that did it has landed.
	// A turn of phase is not this: it only holds the next move back.
	stunned(foe: number): boolean {
		return this.view.int('foeStun', foe) > 0 && !this.cracking[foe];
	}
	// Winding up, as against catching its breath.
	winding(foe: number): boolean {
		const left = this.view.int('foeLeft', foe);
		return left > 0 && left <= this.view.int('foeSpan', foe) && this.view.int('foeStun', foe) <= 0;
	}

	// --- The clock. ------------------------------------------------------------

	enter(layout?: StageLayout): void {
		const { stage } = this.host;
		stage?.openRoom(this.room);
		if (layout) stage?.setLayout(layout);
		this.last = this.drawn = -1;
	}

	// The room is no longer in the core, and asking there would show an empty
	// one. The page keeps the last it saw until the metal has covered it.
	leave(): void {
		this.gone = this.over = true;
	}

	frame(now: number): void {
		// From picture to picture. A key in between has moved the room on, and
		// nothing else may jump for it.
		const dt = this.drawn < 0 ? 0 : Math.max(0, now - this.drawn);
		this.drawn = now;
		// The room may stand still. The page it is on never does.
		const page = Math.min(dt, 100) / 1000;
		this.catchUp(now);
		if (this.gone) return this.host.stage?.render(this.view, this.stepper.alpha, 0, page);
		this.view = this.host.core.frame();
		this.host.stage?.render(this.view, this.stepper.alpha, this.paused ? 0 : page, page);
		for (const watch of [...this.watchers]) watch(this.paused ? 0 : Math.min(dt, 100));
		if (this.leaving >= 0 && this.now >= this.leaving) {
			this.leaving = -1;
			this.host.done();
		}
	}

	private catchUp(now: number): void {
		const dt = this.last < 0 ? 0 : Math.max(0, now - this.last);
		this.last = this.last < 0 ? now : Math.max(this.last, now);
		this.advance(dt);
	}

	advance(dt: number): void {
		if (this.paused || this.gone) return;
		this.now += Math.min(dt, 100);
		while (this.late.length && this.late[0]!.at <= this.now) this.show(this.late.shift()!.event);
		this.stepper.run(dt);
	}

	private go(ms: number): number {
		const ran = this.host.core.run(ms);
		if (ran > 0) this.hear();
		return ran;
	}

	// What the room has to say since it was last asked.
	private hear(): void {
		const { core } = this.host;
		const events = core.events();
		let landing = 0;
		const strike = Math.max(0, ...events.map((event) => (event.t === 'damage' && event.from !== 'burn' && event.from !== 'carry' ? TRAVEL[event.tier] : 0)));
		for (const event of events) {
			if (event.t === 'next') {
				// Not before the last one has been seen to fall.
				const wait = Math.max(0, this.lastWord(event.foe) - this.now);
				this.lands[event.foe] = this.now + wait + CARRIED;
				if (wait) this.defer(event, wait);
				else this.show(event);
			} else if (event.t === 'damage' && event.from === 'carry') {
				const wait = Math.max(0, this.lands[event.foe]! - this.now);
				landing = Math.max(landing, wait);
				this.flying[event.foe]! += event.amount;
				if (wait) this.defer(event, wait);
				else this.show(event);
			} else if (event.t === 'damage' && event.from === 'burn') {
				// Nothing flies: it is on the foe already. But it does not go
				// past a hit that does.
				const { foe } = event;
				const wait = Math.max(0, this.lands[foe]! - this.now);
				landing = Math.max(landing, wait);
				this.flying[foe]! += event.amount;
				this.host.stage?.event(event);
				if (wait) this.defer(event, wait);
				else this.show(event);
			} else if (event.t === 'damage') {
				// The stage throws it now; the page feels it when it lands.
				const { foe } = event;
				landing = Math.max(landing, TRAVEL[event.tier]);
				this.lands[foe] = Math.max(this.lands[foe]!, this.now + TRAVEL[event.tier]);
				this.flying[foe]! += event.amount;
				this.felt(this.host.stage?.event(event));
				this.defer(event, TRAVEL[event.tier]);
			} else if (event.t === 'end' && this.late.length) {
				// A burn may finish it while the last blow is still on its way.
				this.defer(event, Math.max(landing, this.late.at(-1)!.at - this.now));
			} else if (landing && (event.t === 'broken' || event.t === 'phase' || event.t === 'down' || event.t === 'end')) {
				// What a hit did cannot be seen before the hit.
				if (event.t === 'broken') this.cracking[event.foe] = true;
				this.defer(event, landing);
			} else if (strike && (event.t === 'shatter' || event.t === 'countered')) {
				// Told in the same breath as its hit, on either side of it.
				this.defer(event, strike);
			} else this.show(event);
		}
		const phase = (this.view = core.frame()).int('phase');
		if (phase !== this.phase) {
			this.phase = phase;
			// The core listens from the first step on. A direction already held
			// down by then starts there, charged by nothing.
			if (phase === PLAYING && this.held.size) {
				for (const action of this.held) this.start(action);
				this.hear();
			}
		}
	}

	// When the last thing still to be seen of a foe is due.
	private lastWord(foe: number): number {
		return Math.max(0, ...this.late.map(({ at, event }) => ('foe' in event && event.foe === foe ? at : 0)));
	}

	private defer(event: CoreEvent, ms: number): void {
		const at = this.now + ms;
		let i = this.late.length;
		while (i > 0 && this.late[i - 1]!.at > at) i--;
		this.late.splice(i, 0, { at, event });
	}

	private show(event: CoreEvent): void {
		if (event.t === 'damage') {
			this.land(event);
			// Thrown by nobody, so the stage hears of it only now.
			if (event.from === 'carry') this.felt(this.host.stage?.event(event));
		} else this.felt(this.host.stage?.event(event));
		if (event.t === 'boom') this.booms++;
		if (this.room.kind === 'vault') {
			if (event.t === 'phase') this.layers = Math.max(this.layers, event.phase);
			if (event.t === 'down') this.layers = this.room.foes[0]?.phases ?? 0;
		}
		if (event.t === 'down') this.down[event.foe] = true;
		if (event.t === 'next') {
			this.wave = event.at;
			this.down[event.foe] = this.cracking[event.foe] = false;
		}
		if (event.t === 'broken') this.cracking[event.foe] = false;
		if (event.t === 'end') {
			this.over = true;
			this.held.clear();
			this.leaving = Math.max(this.now, this.shock) + LAST_LOOK;
			this.changed();
		}
		this.host.heard(event, this);
		for (const listen of [...this.listeners]) listen(event);
	}

	// A blow stops what it hit and the room around it. The board is in the
	// player's hands and goes on.
	private felt(stop = 0): void {
		this.shock = Math.max(this.shock, this.now + stop);
	}
	get still(): boolean {
		return this.stepper.still || this.now < this.shock;
	}

	private land(event: Damage): void {
		this.flying[event.foe] = Math.max(0, this.flying[event.foe]! - event.amount);
	}

	// --- The hands. ------------------------------------------------------------

	press(action: Action): void {
		const key = KEYS[action];
		if (key === undefined || this.paused || this.over) return;
		this.catchUp(moment());
		if (LASTING.includes(action)) {
			this.held.delete(action);
			this.held.add(action);
		}
		if (this.phase === COUNTDOWN) return;
		this.did(action);
		this.start(action);
		this.hear();
	}

	private start(action: Action): void {
		if (action === 'left' || action === 'right') this.way = action;
		this.host.core.key(KEYS[action]!, true);
	}

	// `all`: every key is going, and none of them is to take over from another.
	release(action: Action, all = false): void {
		const key = KEYS[action];
		if (key === undefined) return;
		this.catchUp(moment());
		this.held.delete(action);
		if (this.phase === COUNTDOWN) return;
		this.host.core.key(key, false);
		if (action !== this.way) return;
		// The core knows one direction at a time and stops with it. The hand
		// does not: the key still down under the other goes on, charging anew.
		// It is carried and not pressed, or it would step once on its own.
		this.way = null;
		const other = action === 'left' ? 'right' : 'left';
		if (all || this.paused || this.over || !this.held.has(other)) return;
		this.way = other;
		this.host.core.carry(KEYS[other]!);
	}

	// Down and up at once.
	tap(action: Action): void {
		const key = KEYS[action];
		if (key === undefined || this.paused || this.over) return;
		this.catchUp(moment());
		if (this.phase === COUNTDOWN) return;
		this.did(action);
		this.host.core.key(key, true);
		this.host.core.key(key, false);
		this.hear();
	}

	private did(action: Action): void {
		const deed = DEEDS[action];
		if (deed) this.deeds[deed]++;
	}

	aim(foe: number): void {
		if (!this.over && !this.paused) this.host.core.call({ cmd: 'aim', foe });
	}
	aimNext(): void {
		const count = this.view.int('foeCount');
		const from = this.view.int('target');
		for (let i = 1; i < count; i++) {
			const foe = (from + i) % count;
			if (!this.view.int('foeDown', foe)) return this.aim(foe);
		}
	}

	useTool(): void {
		if (!this.over && !this.paused) this.host.core.call({ cmd: 'use_tool' });
	}

	pause(): void {
		// Nothing to stop once the core has called it, even if the last hit is
		// still in the air.
		if (this.paused || this.over || this.phase > PLAYING) return;
		this.paused = true;
		this.held.clear();
		this.way = null;
		this.host.core.call({ cmd: 'pause', on: true });
		this.host.paused(true);
		this.changed();
	}

	resume(): void {
		if (!this.paused) return;
		this.paused = false;
		this.host.core.call({ cmd: 'pause', on: false });
		this.stepper.hold(BREATH);
		this.last = this.drawn = -1;
		this.host.paused(false);
		this.changed();
	}

	private changed(): void {
		for (const tell of [...this.states]) tell();
	}
}

export const intentAt = (view: FrameView, foe: number) => INTENTS[view.int('foeIntent', foe)] ?? null;
