import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Fight } from '../src/battle/fight';
import { Foe } from '../src/battle/Foe';
import { HoldCurse } from '../src/battle/HoldCurse';
import { arrange } from '../src/battle/layout';
import { Numbers } from '../src/battle/Loud';
import { Procs } from '../src/battle/Procs';
import { Goal, Status } from '../src/battle/Side';
import type { Core } from '../src/core/api';
import type { CoreEvent, DareInfo, RoomInfo } from '../src/core/types';
import { base, cases } from '../src/labs/fixtures';
import { damageEvent, FakeView, ROOM } from '../src/labs/stage/fake';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Every number is made by hand and animated; jsdom knows no animations.
Element.prototype.animate = () => ({ cancel() {} }) as Animation;

let root: Root;
let page: HTMLElement;
beforeEach(() => {
	page = document.body.appendChild(document.createElement('div'));
	root = createRoot(page);
});
afterEach(() => {
	act(() => root.unmount());
	page.remove();
});

function stand(more: Partial<RoomInfo> = {}, dare: DareInfo | null = null) {
	const view = new FakeView();
	view.set('phase', 2);
	view.set('foeHp', 300);
	view.set('foeMaxHp', 600);
	view.set('foeCount', 1);
	let queued: CoreEvent[] = [];
	const core: Core = {
		call: () => ({ ok: true, state: base }), key() {}, carry() {}, run: (ms) => ms, frame: () => view,
		events: () => queued.splice(0), flush: () => Promise.resolve(), look: () => Promise.resolve(),
	};
	const fight = new Fight({ ...ROOM, tempers: ['spark_rain'], ...more }, { core, stage: null, heard() {}, paused() {}, done() {} });
	const at = arrange(390, 844, { t: 0, r: 0, b: 0, l: 0 }, 'one', 1, true, true, !!more.queue?.length);
	let now = 0;
	act(() =>
		root.render(
			<>
				<Foe fight={fight} at={0} spot={at.foes[0]!} pack={false} wide={false} />
				<Status fight={fight} at={at} dare={dare} />
				<Goal fight={fight} at={{ ...at, goal: at.goal ?? at.status }} dare={dare} />
				<HoldCurse fight={fight} at={at} />
				<Procs fight={fight} at={at} />
				<Numbers fight={fight} at={at} />
			</>,
		),
	);
	const run = (ms: number, ...events: CoreEvent[]) =>
		act(() => {
			queued = events;
			for (let t = 0; t <= ms; t += 20) fight.frame((now += 20));
		});
	const seen = (...words: string[]) => words.some((word) => page.querySelector(`[aria-label="${word}"]`));
	return { view, run, seen };
}

it('shows nothing of what is not there', () => {
	const { run, seen } = stand({ blaze: -1 });
	run(40);
	expect(seen('Burn 0', '화상 0') || seen('Rage', '격노') || seen("Don't hit", '때리지 마') || seen('Blaze -1', '불꽃 -1')).toBe(false);
});
it('owns up to a curse that got at the hold box, and to no other card there', () => {
	const { run } = stand({ tempers: ['spark_rain', 'turning_rack', 'sticky_tongs'] });
	const box = (card: string) => page.querySelector(`[data-curse="${card}"]`);
	run(40);
	expect(box('turning_rack') && box('sticky_tongs')).toBeTruthy();
	expect(box('spark_rain') || page.querySelector('[data-hit]')).toBeNull();
	run(40, { t: 'proc', card: 'turning_rack', foe: 0, what: 'rule', amount: 0 } as CoreEvent);
	run(40, { t: 'proc', card: 'turning_rack', foe: 0, what: 'rule', amount: 0 } as CoreEvent);
	expect(box('turning_rack')?.getAttribute('data-hit')).toBe('2');
	expect(box('sticky_tongs')?.getAttribute('data-hit')).toBeNull();
});
it('shows burn, cracks, rage, the stance and the fire', () => {
	const { view, run, seen } = stand({ blaze: 0 });
	view.set('foeBurn', 20);
	view.set('foeCrack', 2);
	view.set('foeCrackAt', 3);
	view.set('foeRage', 60);
	view.set('foeCounter', 60);
	run(40);
	expect(seen('Burn 20', '화상 20') && seen('Cracks 2/3', '금 2/3') && seen('Rage', '격노') && seen("Don't hit", '때리지 마')).toBe(true);
	expect(seen('Blaze 0', '불꽃 0')).toBe(true);
	view.set('foeCounter', 0);
	view.set('foeStun', 100);
	run(40, { t: 'broken', foe: 0, frames: 250 });
	expect(seen("Don't hit", '때리지 마')).toBe(false);
	expect(page.textContent).toContain('×2');
});
it('strikes off a plate for every card, and adds the burn up in one figure', () => {
	const { run } = stand();
	run(
		20,
		{ t: 'proc', card: 'spark_rain', foe: 0, what: 'burn', amount: 2 },
		{ t: 'proc', card: 'breaker', foe: 0, what: 'rule', amount: 0 },
		damageEvent(8, 0, { from: 'burn' }),
	);
	expect([...page.querySelectorAll('[data-proc]')].map((one) => one.textContent)).toEqual(['+2', 'Breaker']);
	run(20, damageEvent(6, 0, { from: 'burn' }));
	const numbers = [...document.body.querySelectorAll('body > div[aria-hidden] > div')].map((one) => one.textContent);
	expect(numbers).toEqual(['14']);
});
it('counts a bomb down, hurries at ten, and starts over when it goes off', () => {
	const { view, run, seen } = stand({ kind: 'bomb' });
	view.set('timerTotal', 2400);
	const at = (frames: number) => {
		view.set('timer', frames);
		run(20);
	};
	at(2400);
	expect(seen('Bomb 48s', '폭탄 48초')).toBe(true);
	expect(page.textContent).not.toContain('0:'); // No other clock beside it.
	at(501);
	expect(seen('Bomb 11s', '폭탄 11초')).toBe(true);
	at(0);
	expect(seen('Bomb 0s', '폭탄 0초')).toBe(true);
	view.set('timerTotal', 1440);
	view.set('timer', 1440);
	run(20, { t: 'boom', rows: 8 });
	expect(seen('Bomb 29s', '폭탄 29초')).toBe(true);
	expect(document.body.textContent).toMatch(/Boom! 8 rows|펑! 8줄/);
});
it('shows a vault its time and its layers instead of a blow', () => {
	const { view, run, seen } = stand({ kind: 'vault', foes: [{ key: 'vault', maxHp: 600, phases: 3, turns: [0.89, 0.58], traits: [], rank: -1 }] });
	view.set('foeIntent', -1);
	view.set('timer', 870);
	view.set('timerTotal', 1500);
	run(40);
	expect(seen('18s left', '남은 시간 18초') && seen('Layer 0 of 3', '0/3겹')).toBe(true);
	run(40, { t: 'phase', foe: 0, phase: 1 });
	expect(seen('Layer 1 of 3', '1/3겹')).toBe(true);
	run(40, { t: 'down', foe: 0, overkill: 0 });
	expect(seen('Layer 3 of 3', '3/3겹')).toBe(true);
	expect(document.body.textContent).not.toMatch(/Act|막/);
});
it('names whoever of a rush has stepped in, under the rule of the room', () => {
	const { view, run, seen } = stand({
		kind: 'rush', rule: 'glass', foes: [{ ...ROOM.foes[0]!, maxHp: 210 }], queue: [{ ...ROOM.foes[0]!, key: 'c1s4', maxHp: 90 }],
	});
	run(40);
	expect(page.textContent).toMatch(/Cinder Imp|불티 꼬마/);
	expect(seen('1 of 2', '1/2번째') && seen('Glass', '유리')).toBe(true);
	view.set('wave', 1);
	view.set('foeHp', 90);
	view.set('foeMaxHp', 90);
	run(40, { t: 'next', foe: 0, at: 1 });
	expect(page.textContent).not.toMatch(/Cinder Imp|불티 꼬마/);
	expect(seen('2 of 2', '2/2번째')).toBe(true);
	expect(page.textContent).toContain('90');
});
it('brings the next of a rush in as one new body, once', () => {
	const { view, run } = stand({ kind: 'rush', queue: [{ ...ROOM.foes[0]!, key: 'c1s4' }, { ...ROOM.foes[0]!, key: 'c1s4' }] });
	const body = () => page.querySelector('[data-pose]')?.closest('div');
	run(400, { t: 'down', foe: 0, overkill: 0 });
	const bodies = new Set([body()]);
	for (const at of [1, 2]) {
		view.set('wave', at);
		for (const event of [{ t: 'next', foe: 0, at } as const, null]) {
			for (let i = 0; i < 6; i++) {
				run(0, ...(event && !i ? [event] : []));
				bodies.add(body());
			}
		}
		expect(page.querySelector('[data-pose]')!.getAttribute('data-pose')).not.toBe('down');
		// The same foe twice over is still somebody else.
		expect(bodies.size).toBe(at + 1);
		run(400, { t: 'down', foe: 0, overkill: 0 });
	}
});
it('says what the place did once, whoever else tells of it, and prints a blow worth nothing', () => {
	const { run } = stand();
	run(20, { t: 'device', id: 'crucible', foe: 0 }, { t: 'proc', card: 'crucible', foe: 0, what: 'burn', amount: 3 }, { t: 'proc', card: '', foe: 0, what: 'burn', amount: 3 });
	expect([...page.querySelectorAll('[data-proc]')].map((one) => one.textContent)).toEqual(['+3']);
	run(20, damageEvent(0, 0));
	run(500);
	expect([...document.body.querySelectorAll('body > div[aria-hidden] > div')].map((one) => one.textContent)).toEqual(['0']);
});
it('counts down to their time in a challenge, and past it', () => {
	const { view, run } = stand({ dare: true, par: 60 }, { ...cases.dare!.boss!.dare!, mark: 58.42 });
	view.set('clock', 23420);
	run(20);
	expect(page.textContent).toContain('0:35');
	view.set('clock', 58420);
	run(20);
	expect(page.textContent).toContain('+0:00'); // As good is not better.
	view.set('clock', 61420);
	run(20);
	expect(page.textContent).toContain('+0:03');
});
it('puts their time under the bomb, and no star or spoils', () => {
	const { view, run } = stand({ dare: true, kind: 'bomb' }, { ...cases.dare!.boss!.dare!, mark: 30 });
	view.set('timer', 1000);
	view.set('timerTotal', 1000);
	view.set('clock', 10000);
	run(20);
	expect(page.textContent).toContain('0:20');
	expect(page.textContent).not.toContain('×2');
});
it('sets their score beside mine, and says when it is passed', () => {
	for (const mode of ['sprint', 'dig'] as const) {
		const { view, run, seen } = stand({ dare: true, mode, goal: mode === 'dig' ? 'dig' : 'score' }, { ...cases.dare!.score!.dare!, mode, mark: 5000 });
		view.set('score', 5000);
		view.set('goalTotal', 14);
		view.set('goalNow', 5);
		run(20);
		expect(seen('Challenge 5,000', '도전장 5,000')).toBe(true);
		expect(page.querySelector('[class*=passed]'), mode).toBeNull();
		expect(/9(rows left|줄 남음)/.test(page.textContent!)).toBe(mode === 'dig');
		view.set('score', 5001);
		run(20);
		expect(page.querySelector('[class*=passed]'), mode).not.toBeNull();
	}
});
