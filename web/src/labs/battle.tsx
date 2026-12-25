import { useEffect, useRef, useState } from 'react';
import { Fight } from '../battle/fight';
import { chooseStage } from '../battle/stagecraft';
import type { Core } from '../core/api';
import { type CoreEvent, type CoreState, type DeviceId, INTENTS, type Place, type RoomInfo, type RuleId, type WeaponId } from '../core/types';
import { useLang } from '../i18n';
import { Battle } from '../screens/Battle';
import type { Stage } from '../stage/types';
import { base } from './fixtures';
import { damageEvent, FakeGame, ROOM } from './stage/fake';

// The battle page over a made-up game, stood in whatever moment is asked
// for: ?lab=battle&case=smash, &stage=3d, &room=c1s8, and &fire=broken&t=0.3 to set
// something off and stop the picture that many seconds after. &phase=1&phases=3,
// &burn=12, &crack=3, &counter and &rage say what state the foe is in. &place=1..3 is
// whose walls it is in, &rule=glass what the room does, &device=60 how soon the place
// strikes, &weapon=awl what the hits are thrown with.
const query = new URLSearchParams(location.search);
const number = (name: string, or: number) => (query.has(name) ? Number(query.get(name)) : or);
const intent = (name: string) => INTENTS.indexOf(name as (typeof INTENTS)[number]);

type Case = { room?: Partial<RoomInfo>; set?(game: FakeGame): void; foes?: string[] };

const quiet = (goal: RoomInfo['goal'], mode: RoomInfo['mode'], stage = ''): Case['room'] => ({ goal, mode, stage, foes: [], par: 0 });

const BUILD = ['four_hammer', 'spark_rain', 'heavy_hand', 'deep_bank', 'riposte'];

const CASES: Record<string, Case> = {
	idle: {},
	late: { set: ({ view }) => (view.set('foeLeft', 14), view.set('foeSpan', 200)) },
	windup: { set: ({ view }) => (view.set('foeLeft', 90), view.set('foeSpan', 200)) },
	close: { set: ({ view }) => (view.set('foeLeft', 40), view.set('foeSpan', 200)) },
	smashSoon: { set: ({ view }) => (view.set('foeIntent', intent('smash')), view.set('foePower', 8)) },
	smash: {
		set: ({ view }) => {
			view.set('foeIntent', intent('smash'));
			view.set('foePower', 8);
			view.set('foeLeft', 170);
			view.set('foeSpan', 300);
			view.set('foeBreak', 620);
		},
	},
	stunned: { set: ({ view }) => (view.set('foeStun', 180), view.set('foeLeft', 700), view.set('foeSpan', 200)) },
	guard: { set: ({ view }) => view.set('foeGuard', 60) },
	boss: {
		room: { stage: 'c1s8', role: 'boss', foes: [{ key: 'c1s8', maxHp: 2400, phases: 3, turns: [2 / 3, 1 / 3], traits: [], rank: -1 }], tool: 'tool_shear' },
		set: ({ view }) => (view.set('foeMaxHp', 2400), view.set('foeHp', 1350), view.set('foePhase', 1), view.set('tool', 1)),
	},
	pack: {
		foes: ['c2r1', 'c2r1', 'c2r1'],
		room: { stage: 'c2r1' },
		set: ({ view }) => {
			view.set('foeCount', 3);
			for (let i = 0; i < 3; i++) {
				view.set('foeMaxHp', 380, i);
				view.set('foeHp', [380, 210, 90][i]!, i);
				view.set('foeIntent', intent(['strike', 'smash', 'seal'][i]!), i);
				view.set('foePower', [3, 6, 1][i]!, i);
				view.set('foeLeft', [400, 120, 60][i]!, i);
				view.set('foeSpan', 200, i);
				view.set('foeBreak', i === 1 ? 400 : -1, i);
			}
			view.set('target', 1);
		},
	},
	duel: {
		room: { goal: 'duel', mode: 'duel', stage: '', par: 0, foes: [{ key: 'duel', maxHp: 0, phases: 1, turns: [], traits: [], rank: 6 }] },
		set: (game) => {
			const { view } = game;
			view.slice('duelBoard').set(view.slice('board'));
			view.set('duelTo', 2);
			view.set('duelWins', 1, 1);
			view.set('duelPending', 4);
		},
	},
	dig: { room: quiet('dig', 'road', 'c1s3'), set: ({ view }) => (view.set('goalTotal', 14), view.set('goalNow', 5)) },
	survive: {
		room: quiet('survive', 'road', 'c1s11'),
		set: ({ view }) => (view.set('goalTotal', 75), view.set('goalNow', 28), view.set('clock', 46800)),
	},
	sprint: { room: quiet('score', 'sprint'), set: ({ view }) => (view.set('clock', 8400), view.set('score', 184250), view.set('lines', 61)) },
	over: { set: ({ view }) => (view.set('overdrive', 300), view.set('overdriveTotal', 500), view.set('combo', 7)) },
	hints: { room: { hints: true } },
	fuse: { set: ({ view }) => view.set('fuse', 460) },
	marks: { room: { tempers: BUILD }, set: ({ view }) => (view.set('foeBurn', 12), view.set('foeCrack', 3), view.set('foeCrackAt', 5)) },
	counter: {
		room: { tempers: BUILD },
		set: ({ view }) => (view.set('foeBurn', 12), view.set('foeCrack', 4), view.set('foeCrackAt', 5), view.set('foeCounter', 130)),
	},
	rage: {
		room: { tempers: BUILD },
		set: ({ view }) => (view.set('foeBurn', 7), view.set('foeCrack', 2), view.set('foeCrackAt', 5), view.set('foeRage', 220), view.set('foeGuard', 60)),
	},
	bossAll: {
		room: {
			stage: 'c2s8', role: 'boss', foes: [{ key: 'c2s8', maxHp: 5200, phases: 3, turns: [2 / 3, 1 / 3], traits: [], rank: -1 }], tool: 'tool_shear', tempers: BUILD, blaze: 11,
		},
		set: ({ view }) => {
			view.set('foeMaxHp', 5200);
			view.set('foeHp', 4350);
			view.set('foePhase', 1);
			view.set('tool', 1);
			view.set('foeBurn', 18);
			view.set('foeCrack', 3);
			view.set('foeCrackAt', 5);
			view.set('foeCounter', 160);
			view.set('foeRage', 220);
		},
	},
	packAll: {
		foes: ['c2r1', 'c2r1', 'c2r1'],
		room: { stage: 'c2r1', tempers: BUILD },
		set: (game) => {
			CASES.pack!.set!(game);
			const { view } = game;
			for (let i = 0; i < 3; i++) {
				view.set('foeBurn', [20, 4, 0][i]!, i);
				view.set('foeCrack', [4, 1, 3][i]!, i);
				view.set('foeCrackAt', 5, i);
			}
			view.set('foeCounter', 90, 0);
			view.set('foeRage', 150, 2);
			view.set('foeGuard', 40, 2);
		},
	},
	tool: { room: { tool: 'tool_flare' }, set: ({ view }) => view.set('tool', 1) },
	elite: { room: { kind: 'elite', rule: 'glass', foes: [{ ...ROOM.foes[0]!, key: 'c1s7', traits: ['crowned'] }] } },
	rush: {
		room: {
			kind: 'rush', rule: 'combo', foes: [{ ...ROOM.foes[0]!, maxHp: 210 }],
			queue: ['c1s2', 'c1k1', 'c1s4', 'c1s6'].map((key) => ({ ...ROOM.foes[0]!, key, maxHp: 210 })),
		},
		set: ({ view }) => (view.set('foeMaxHp', 210), view.set('foeHp', 90)),
	},
	bomb: {
		room: { kind: 'bomb', foes: [{ ...ROOM.foes[0]!, key: 'c1s6' }] },
		set: ({ view }) => (view.set('timerTotal', 2400), view.set('timer', number('timer', 1130))),
	},
	vault: {
		room: { stage: 'vault', kind: 'vault', par: 0, foes: [{ key: 'vault', maxHp: 600, phases: 3, turns: [0.89, 0.58], traits: [], rank: -1 }] },
		set: ({ view }) => {
			view.set('foeIntent', -1);
			view.set('foePower', 0);
			view.set('foeLeft', 0);
			view.set('foeSpan', 0);
			view.set('foePhase', 1);
			view.set('foeHp', 330);
			view.set('timerTotal', 1500);
			view.set('timer', number('timer', 870));
		},
	},
};

const DEVICES: DeviceId[] = ['lightning', 'crucible', 'heart'];

const FIRES: Record<string, (game: FakeGame) => CoreEvent[]> = {
	quad: (game) => game.quad(),
	double: (game) => [...game.clearSome(2, 0), damageEvent(40, 1)],
	tspin: (game) => [...game.clearSome(2, 2), damageEvent(100, 2)],
	clear1: (game) => game.clearSome(1, 0),
	rise: ({ view }) => (view.set('stack', 11), [{ t: 'rise', rows: 3 }]),
	hit0: () => [damageEvent(10, 0)],
	hit1: () => [damageEvent(70, 1)],
	hit2: () => [damageEvent(160, 2)],
	hit3: () => [damageEvent(1240, 3)],
	procs: () => [
		{ t: 'proc', card: 'four_hammer', foe: 0, what: 'crack', amount: 3 },
		{ t: 'proc', card: 'spark_rain', foe: 0, what: 'burn', amount: 4 },
		{ t: 'proc', card: 'heavy_hand', foe: 0, what: 'damage', amount: 120 },
		{ t: 'proc', card: 'dig_toll', foe: 0, what: 'rows', amount: 2 },
		{ t: 'proc', card: 'breaker', foe: 0, what: 'rule', amount: 0 },
	],
	shatter: ({ view }) => (view.set('foeCrack', 0), [
		damageEvent(120, 2),
		{ t: 'shatter', foe: 0, amount: 140 },
		damageEvent(140, 2, { from: 'shatter' }),
		damageEvent(60, 1, { from: 'card' }),
		damageEvent(24, 0, { from: 'burn' }),
	]),
	weak: () => [damageEvent(180, 2, { weak: true })],
	guarded: () => [damageEvent(0, 1, { guarded: 40 })],
	broken: ({ view }) => (view.set('foeStun', 250), [damageEvent(120, 2), { t: 'broken', foe: 0, frames: 250 }]),
	down: () => [damageEvent(120, 2), { t: 'down', foe: 0, overkill: 9 }, { t: 'end', won: true }],
	perfect: (game) => [...game.clearSome(2, 0, true), damageEvent(240, 2)],
	overdrive: ({ view }) => (view.set('overdrive', 500), view.set('overdriveTotal', 500), [{ t: 'overdrive', on: true }]),
	swept: () => [{ t: 'swept', rows: 1 }],
	phase: ({ view }) => (view.set('foePhase', number('phase', 0) + 1), [damageEvent(160, 2), { t: 'phase', foe: 0, phase: number('phase', 0) + 1 }]),
	burn: () => [damageEvent(18, 0, { from: 'burn' })],
	countered: () => [damageEvent(90, 1), { t: 'countered', foe: 0, rows: 3 }],
	counter: ({ view }) => (view.set('foeCounter', 200), [{ t: 'act', foe: 0, intent: 'counter', power: 0, frames: 200 }]),
	rage: ({ view }) => (view.set('foeRage', 200), [{ t: 'act', foe: 0, intent: 'rage', power: 0, frames: 200 }]),
	hammer: () => [{ t: 'proc', card: 'heavy_hand', foe: 0, what: 'damage', amount: 60 }, damageEvent(60, 1, { from: 'card' })],
	bank: () => [{ t: 'proc', card: 'deep_bank', foe: 0, what: 'damage', amount: 60 }, damageEvent(60, 1, { from: 'card' })],
	next: ({ view }) => (view.set('foeDown', 0), view.set('foeHp', 210), view.set('foeMaxHp', 210), view.set('wave', 1), [{ t: 'next', foe: 0, at: 1 }]),
	boom: ({ view }) => (view.set('timer', 1440), view.set('timerTotal', 1440), [{ t: 'boom', rows: 8 }, { t: 'incoming', rows: 8 }]),
	device: ({ view }) => (view.set('device', 1250), [{ t: 'device', id: DEVICES[number('place', 2) - 1]!, foe: 0 }]),
	act: () => [{ t: 'act', foe: 0, intent: 'strike', power: 4, frames: 0 }],
	smashed: () => [{ t: 'act', foe: 0, intent: 'smash', power: 8, frames: 0 }],
};

class FakeCore implements Core {
	fired: CoreEvent[] = [];
	constructor(
		readonly game: FakeGame,
		private readonly state: CoreState,
	) {}
	call: Core['call'] = (command) => {
		if (command.cmd === 'aim') this.game.view.set('target', command.foe);
		return { ok: true, state: this.state };
	};
	key() {}
	carry() {}
	private part = 0;
	run(ms: number) {
		const ran = Math.min(ms, 20 - this.part);
		this.part = (this.part + ran) % 20;
		if (!this.part && query.has('live')) this.game.tick();
		return ran;
	}
	frame() {
		return this.game.view;
	}
	events() {
		const out = [...this.game.take(), ...this.fired];
		this.fired = [];
		return out;
	}
	flush = () => Promise.resolve();
	look = () => Promise.resolve();
}

function setUp() {
	const chosen = CASES[query.get('case') ?? 'idle'] ?? {};
	const game = new FakeGame(number('stack', 7));
	const { view } = game;
	view.set('foeIntent', intent('strike'));
	view.set('foePower', 4);
	view.set('foeLeft', 380);
	view.set('foeSpan', 200);
	view.set('clock', 23400);
	view.set('flow', number('flow', 640));
	view.set('combo', number('combo', 3));
	view.set('pending', number('pending', 3));
	view.set('fuse', -1);
	if (query.has('hp')) view.set('foeHp', number('hp', 100) * 6);
	chosen.set?.(game);
	const key = query.get('room');
	const foes = chosen.foes?.map((one) => ({ ...ROOM.foes[0]!, key: one }));
	const room: RoomInfo = { ...ROOM, ...(foes && { foes }), ...chosen.room };
	if (query.has('place')) room.place = number('place', 2) as Place;
	if (query.has('rule')) room.rule = query.get('rule') as RuleId;
	if (query.has('weapon')) room.weapon = query.get('weapon') as WeaponId;
	if (query.has('device')) view.set('device', number('device', 60));
	if (key) Object.assign(room, { stage: key, foes: [{ ...ROOM.foes[0]!, key, phases: number('phases', 1) }] });
	for (let i = 0; i < room.foes.length; i++) {
		view.set('foePhase', number('phase', view.int('foePhase', i)), i);
		view.set('foeBurn', number('burn', 0), i);
		view.set('foeCrack', number('crack', 0), i);
		view.set('foeCrackAt', 5, i);
		if (query.has('counter')) view.set('foeCounter', 200, i);
		if (query.has('rage')) view.set('foeRage', 200, i);
	}
	game.hang(number('hang', 6));
	if (query.has('form')) view.set('form', number('form', 0));
	if (query.has('intro')) view.set('phase', 1);
	const state: CoreState = { ...base, phase: 'room', room };
	return { game, state, room };
}

export default function BattleLab() {
	const host = useRef<HTMLDivElement>(null);
	const [made] = useState(setUp);
	const [ready, setReady] = useState<{ fight: Fight; stage: Stage } | null>(null);

	useEffect(() => {
		const lang = query.get('lang');
		if (lang === 'ko' || lang === 'en') useLang.getState().setLang(lang);
		let raf = 0;
		let off = false;
		const still = query.has('t');
		void chooseStage(query.get('stage') === '3d' ? '3d' : '2d').open(host.current!, { shake: 1, particles: 1, ghost: true }, { steady: still, ratio: number('ratio', 0) || undefined }).then((stage) => {
			if (off) return stage.destroy();
			const core = new FakeCore(made.game, made.state);
			const fight = new Fight(made.room, { core, stage, heard: () => {}, paused: () => {}, done: () => {} });
			stage.setScene('battle');
			fight.enter();
			setReady({ fight, stage });
			Object.assign(window, { fight, core, FIRES });
			const fire = FIRES[query.get('fire') ?? ''];
			// A still is walked to in even steps, however slow the machine: the
			// room's clock and every animation on the page go by the same count.
			const WARM = 1500;
			const stop = WARM + number('t', 0) * 1000;
			const born = new Map<Animation, number>();
			let gone = 0;
			let fired = false;
			const loop = (real: number) => {
				if (still) gone += 1000 / 60;
				else gone = real;
				if (still && fire && !fired && gone >= WARM) {
					fired = true;
					core.fired = fire(made.game);
				}
				fight.frame(gone);
				if (still) {
					for (const one of document.getAnimations()) {
						if (!born.has(one)) born.set(one, gone);
						one.pause();
						one.currentTime = gone - born.get(one)!;
					}
					if (gone >= stop) {
						document.body.dataset.ready = '1';
						return;
					}
				}
				raf = requestAnimationFrame(loop);
			};
			raf = requestAnimationFrame(loop);
			if (query.has('paused')) fight.pause();
		});
		return () => {
			off = true;
			cancelAnimationFrame(raf);
		};
	}, [made]);

	return (
		<>
			<div ref={host} style={{ position: 'fixed', inset: 0 }} />
			{ready && <Battle state={made.state} send={() => {}} go={() => {}} fight={ready.fight} stage={ready.stage} />}
		</>
	);
}
