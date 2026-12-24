import { TRAVEL } from '../battle/fight';
import type { CoreEvent, RoomInfo } from '../core/types';
import { FakeGame, ROOM } from '../labs/stage/fake';
import type { Stage } from '../stage/types';

export const CAST = ['c1s1', 'c1s8', 'c2k1', 'c1s5'] as const;
export const NAMES: Record<string, string> = { c1s1: '불티 꼬마', c1s8: '문지기', c2k1: '재 사냥개', c1s5: '녹 진드기' };
export const EVENTS: [string, string][] = [
	['double', '더블'], ['quad', '쿼드'], ['windup', '적 준비'], ['break', '파쇄'], ['attack', '적 공격'],
	['rise', '잔해'], ['overdrive', '오버드라이브'], ['kill', '처치'],
];
const STEP = 1 / 50;
const LIFE = 330;

export interface Pop {
	text: string;
	tier: number;
	age: number; // Below zero it is still on its way over.
	x: number;
}
type Hit = Extract<CoreEvent, { t: 'damage' }>;

// A made-up fight for the real stage: the fake game plays by itself, and
// this keeps the foe's side of it.
export class Demo {
	readonly pops: Pop[] = [];
	hp = LIFE; // As the page shows it, once the blow has landed.
	windup = -1; // 0..1 while it is getting ready.
	private life = LIFE; // As the sim has it.
	private game = new FakeGame(9);
	private owed = 0;
	private clock = 0;
	private next = 5;
	private gone = -1; // Seconds since it fell.
	private landing: { left: number; hp: number }[] = [];

	constructor(private readonly stage: Stage, public cast = 0) {
		stage.setScene('battle');
		this.choose(cast);
	}

	choose(cast: number): void {
		this.cast = cast;
		this.hp = this.life = LIFE;
		this.gone = -1;
		this.landing = [];
		this.next = this.clock + 4;
		const { view } = this.game;
		for (const name of ['foeStun', 'foeLeft', 'foeDown', 'overdrive'] as const) view.set(name, 0);
		view.set('foeSpan', 130);
		view.set('foeMaxHp', LIFE);
		view.set('foeHp', LIFE);
		const key = CAST[cast]!;
		const room: RoomInfo = { ...ROOM, stage: key, foes: [{ ...ROOM.foes[0]!, key, maxHp: LIFE }] };
		this.stage.openRoom(room);
	}

	play(name: string): void {
		const { game } = this;
		const { view } = game;
		if (this.life <= 0) this.choose(this.cast);
		if (name === 'double') this.hear([...game.clearSome(2, 0), this.blow(58, 1)]);
		else if (name === 'quad') {
			this.hear(game.quad().map((e) => (e.t === 'damage' ? this.blow(146, 3) : e)));
			if (view.int('foeLeft') > 0) this.play('break');
		} else if (name === 'windup') view.set('foeLeft', 130);
		else if (name === 'break') {
			view.set('foeLeft', 0);
			view.set('foeStun', 160);
			this.hear([{ t: 'broken', foe: 0, frames: 160 }]);
		} else if (name === 'attack') {
			view.set('foeLeft', 0);
			this.hear([{ t: 'act', foe: 0, intent: 'smash', power: 4, frames: 0 }, { t: 'incoming', rows: 3 }]);
			view.set('pending', 3);
		} else if (name === 'rise') this.hear(game.rise(3));
		else if (name === 'overdrive') {
			view.set('overdrive', 260);
			this.hear([{ t: 'overdrive', on: true }]);
		} else if (name === 'kill') this.hear([this.blow(LIFE, 3)]);
		this.next = this.clock + 3.5;
	}

	private blow(amount: number, tier: 0 | 1 | 2 | 3): Hit {
		return { t: 'damage', foe: 0, amount, tier, from: 'clear', guarded: 0, weak: false, hp: 0 };
	}

	private hear(events: CoreEvent[]): void {
		const { stage, game } = this;
		for (const event of events) {
			if (event.t !== 'damage') {
				stage.event(event);
				continue;
			}
			if (this.life <= 0) continue;
			this.life = Math.max(0, this.life - event.amount);
			game.view.set('foeHp', this.life);
			stage.event({ ...event, hp: this.life });
			const left = TRAVEL[event.tier] / 1000;
			this.landing.push({ left, hp: this.life });
			this.pops.push({ text: String(event.amount), tier: event.tier, age: -left, x: (this.pops.length % 3) - 1 });
			if (this.pops.length > 5) this.pops.shift();
		}
	}

	// Seconds of real time; the fake sim runs its own fifty a second.
	step(dt: number): void {
		this.clock += dt;
		const { view } = this.game;
		for (this.owed += dt; this.owed >= STEP; this.owed -= STEP) {
			const was = view.int('overdrive');
			this.game.tick();
			if (was === 1) this.hear([{ t: 'overdrive', on: false }]);
			const left = view.int('foeLeft');
			if (left > 0) view.set('foeLeft', left - 1);
			if (left === 1) this.play('attack');
			if (view.int('foeStun') > 0) view.set('foeStun', view.int('foeStun') - 1);
			this.hear(this.game.take());
		}
		const left = view.int('foeLeft');
		this.windup = left > 0 ? 1 - left / view.int('foeSpan') : -1;
		for (const one of this.landing) one.left -= dt;
		while (this.landing.length && this.landing[0]!.left <= 0) {
			this.hp = this.landing.shift()!.hp;
			if (this.hp > 0 || this.gone >= 0) continue;
			this.gone = 0;
			view.set('foeDown', 1);
			this.stage.event({ t: 'down', foe: 0, overkill: 0 });
		}
		for (const pop of this.pops) pop.age += dt;
		if (this.gone >= 0 && (this.gone += dt) > 2.6) this.choose((this.cast + 1) % CAST.length);
		if (this.gone < 0 && this.clock > this.next) this.play((['windup', 'quad', 'double', 'overdrive', 'quad'] as const)[Math.floor(this.clock) % 5]!);
	}

	paint(alphaless: number): void {
		this.stage.render(this.game.view, Math.min(1, this.owed / STEP), alphaless);
	}
}
