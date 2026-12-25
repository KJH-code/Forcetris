import { Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { clean, defaults } from '../src/app/settings';
import { arrange, stageLayout } from '../src/battle/layout';
import { chooseStage, pickStage } from '../src/battle/stagecraft';
import { drawn } from '../src/foes/cast';
import { ko } from '../src/i18n';
import { anatomy } from '../src/stage3d/foe';
import { seat } from '../src/stage3d/crown';
import { Dice, Spring } from '../src/stage3d/math';
import { MOODS } from '../src/stage3d/place';
import { rod, sweep } from '../src/stage3d/solid';
import { LOWEST, Pace } from '../src/stage3d/pace';

const EDGES = { t: 0, r: 0, b: 0, l: 0 };
afterEach(() => void chooseStage('2d'));

describe('which stage', () => {
	it('opens the deep one unless the machine has failed at it', () => {
		expect(pickStage('auto', false)).toBe('3d');
		expect(pickStage('auto', true)).toBe('2d');
	});
	it('is never overruled once it has been asked for by name', () => {
		expect(pickStage('3d', true)).toBe('3d');
		expect(pickStage('2d', false)).toBe('2d');
	});
	it('keeps the choice, and drops nonsense', () => {
		expect(clean({ view: '3d' }).view).toBe('3d');
		expect(clean({ view: '4d' }).view).toBe(defaults().view);
		expect(defaults().view).toBe('auto');
	});
	it('hands the other board of a duel to the stage that draws it', () => {
		for (const [w, h] of [[390, 844], [1440, 900]] as const) {
			chooseStage('2d');
			expect(stageLayout(arrange(w, h, EDGES, 'duel')).duel).toBeNull();
			chooseStage('3d');
			const at = arrange(w, h, EDGES, 'duel');
			expect(stageLayout(at).duel).toEqual(at.rival);
		}
	});
});

describe('when to draw less', () => {
	const run = (pace: Pace, ms: number, seconds: number, work = 0) => {
		const said: string[] = [];
		for (let t = 0; t < seconds * 1000; t += ms) said.push(pace.feel(ms, work) ?? '');
		return said.filter(Boolean);
	};
	it('leaves a machine that keeps up alone', () => {
		for (const ms of [1000 / 60, 1000 / 120, 1000 / 144]) expect(run(new Pace(), ms, 30)).toEqual([]);
	});
	it('takes about as long to notice at five a second as at forty', () => {
		const first = (ms: number) => {
			const pace = new Pace();
			let t = 0;
			while (!pace.feel(ms)) t += ms;
			return t;
		};
		expect(first(200)).toBeLessThanOrEqual(1000);
		expect(first(25)).toBeLessThanOrEqual(1000);
	});
	it('gives up only with nothing left to give', () => {
		const pace = new Pace();
		const said = run(pace, 50, 12);
		expect(said.slice(0, LOWEST)).toEqual(Array(LOWEST).fill('changed'));
		expect(said[LOWEST]).toBe('worn');
		expect(pace.tier).toBe(LOWEST);
	});
	// Pictures as a screen of that rate shows them, each a little early or late.
	const shaky = (hz: number, by: number, late = 0) => {
		const dice = new Dice(7);
		let owed = 0;
		return () => {
			const off = (dice.next() - 0.5) * 2 * by + (dice.next() < late ? 1000 / hz : 0);
			const ms = 1000 / hz + off - owed;
			owed = off;
			return ms;
		};
	};
	const play = (pace: Pace, next: () => number, seconds: number) => {
		const said: string[] = [];
		for (let t = 0; t < seconds * 1000; ) {
			const ms = next();
			t += ms;
			said.push(pace.feel(ms) ?? '');
		}
		return said.filter(Boolean);
	};
	it('does not call a screen slow that shows thirty, forty or fifty a second', () => {
		for (const hz of [30, 40, 45, 48, 50, 60, 90, 120]) {
			for (const by of [0, 2, 4]) {
				const pace = new Pace();
				const next = shaky(hz, by, 0.02);
				for (let i = 0; i < 40; i++) pace.rest(next());
				expect(play(pace, next, 60), `${hz} a second, ${by} ms off`).toEqual([]);
			}
		}
	});
	it('finds that out for itself when it starts in the middle of a fight', () => {
		for (const hz of [30, 40, 45]) {
			for (const by of [0, 1.5, 3]) {
				const pace = new Pace();
				expect(play(pace, shaky(hz, by), 60), `${hz} a second, ${by} ms off`).not.toContain('worn');
				expect(pace.tier).toBeLessThanOrEqual(1);
			}
		}
	});
	it('still gives up on a machine that is slow at sixty', () => {
		for (const [ms, work] of [[33.3, 25], [45, 0], [90, 0], [700, 0]] as const) {
			const pace = new Pace();
			for (let i = 0; i < 40; i++) pace.rest(1000 / 60);
			expect(run(pace, ms, 12, work), `${ms} ms`).toContain('worn');
		}
	});
	it('lets a phone begin to save its battery in the middle of a fight', () => {
		for (const hz of [30, 40]) {
			const pace = new Pace();
			for (let i = 0; i < 40; i++) pace.rest(1000 / 60);
			expect(run(pace, 1000 / hz, 60, 6), `${hz} a second`).not.toContain('worn');
			expect(pace.tier).toBeLessThanOrEqual(1);
		}
	});
	it('finds out by the next menu that it was the machine after all', () => {
		const pace = new Pace();
		const menu = (ms: number) => {
			for (let i = 0; i < 40; i++) pace.rest(ms);
		};
		menu(1000 / 60);
		expect(run(pace, 33.3, 30, 10)).not.toContain('worn');
		menu(1000 / 60);
		expect(run(pace, 33.3, 30, 10)).toContain('worn');
		// Still saving its battery there, it was the screen.
		const phone = new Pace();
		for (let i = 0; i < 40; i++) phone.rest(1000 / 60);
		for (let fight = 0; fight < 4; fight++) {
			expect(run(phone, 33.3, 30, 10)).not.toContain('worn');
			for (let i = 0; i < 40; i++) phone.rest(33.3);
		}
	});
	it('does not take a menu that crawls for the rate of the screen', () => {
		const pace = new Pace();
		for (let i = 0; i < 40; i++) pace.rest(50);
		expect(run(pace, 60, 12)).toContain('worn');
	});
	it('is not fooled by one long picture, or by a tab coming back', () => {
		const pace = new Pace();
		for (let i = 0; i < 40; i++) {
			expect(pace.feel(i % 10 ? 16.7 : 90)).toBeNull();
			expect(pace.feel(4000)).toBeNull();
			expect(pace.feel(0)).toBeNull();
		}
	});
});

describe('springs', () => {
	it('come to rest however long a picture takes', () => {
		for (const dt of [1 / 144, 1 / 60, 1 / 20, 1 / 10]) {
			const spring = new Spring(27, 0.24);
			spring.v = 30;
			let most = 0;
			for (let t = 0; t < 3; t += dt) most = Math.max(most, Math.abs(spring.step(dt)));
			expect(most).toBeLessThan(2);
			expect(Math.abs(spring.x)).toBeLessThan(0.01);
		}
		const still = new Spring(10, 0.5, 3);
		expect(still.step(0)).toBe(3);
	});
});

describe('bodies', () => {
	it('has one for every foe there is, whole numbers all through', () => {
		for (const id of Object.keys(ko).flatMap((key) => /^stage\.(\w+)\.name$/.exec(key)?.[1] ?? []).filter(drawn)) {
			const body = anatomy(id);
			expect(body.width, id).toBeGreaterThan(0.1);
			expect(body.height, id).toBeGreaterThan(0.1);
			const at = body.geometry.attributes.position!.array;
			expect(at.length, id).toBeGreaterThan(300);
			expect(at.every(Number.isFinite), id).toBe(true);
			expect(body.bones.filter((bone) => bone.role === 'chunk').length, id).toBeGreaterThan(2);
		}
	}, 60000);
	it('gives a boss another body under its shell', () => {
		const [a, b] = [anatomy('c1s8', 0, 0), anatomy('c1s8', 0, 1)];
		expect(a).not.toBe(b);
		expect(anatomy('c1s8', 0, 1)).toBe(b);
	});
});

describe('the places and what is in them', () => {
	it('has a mood for all four', () => {
		expect(Object.keys(MOODS)).toEqual(['0', '1', '2', '3']);
	});

	it('casts bars and pipes with their outside out', () => {
		const line = [new Vector3(1, 2, 3), new Vector3(4, 9, 1)];
		for (const one of [rod([1, 2, 3], [4, 9, 1], 0.5), sweep(line, 6, () => 0.5, () => 0.5)]) {
			const { position, normal } = one.attributes;
			const middle = line[0]!.clone().add(line[1]!).multiplyScalar(0.5);
			for (let i = 0; i < position!.count; i++) {
				const out = new Vector3().fromBufferAttribute(position!, i).sub(middle);
				expect(out.dot(new Vector3().fromBufferAttribute(normal!, i))).toBeGreaterThan(0);
			}
		}
	});

	it('finds a seat for a crown on every head, over the eyes', () => {
		for (const id of ['c1s1', 'c1s5', 'c1s6', 'c1k1', 'c2s6', 'c2s1', 'c3s2', 'c3s4', 'c3k1'].filter(drawn)) {
			const body = anatomy(id);
			const { at, wide, deep, bone } = seat(body);
			expect([at.x, at.y, at.z].every(Number.isFinite), id).toBe(true);
			expect(at.y, id).toBeLessThanOrEqual(body.top + 1);
			const eyes = body.bones.filter(({ role, parent }) => role === 'eye' && parent === bone);
			if (eyes.length) expect(at.y, id).toBeGreaterThan(Math.min(...eyes.map(({ centre }) => centre.y)));
			expect(wide, id).toBeGreaterThan(1);
			expect(deep, id).toBeGreaterThan(1);
		}
	});
});
