import { Vector3 } from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { clean, defaults } from '../src/app/settings';
import { arrange, stageLayout } from '../src/battle/layout';
import { chooseStage, pickStage } from '../src/battle/stagecraft';
import type { CoreEvent, Place, RoomInfo, WeaponId } from '../src/core/types';
import { drawn } from '../src/foes/cast';
import { ko } from '../src/i18n';
import { ROOM } from '../src/labs/stage/fake';
import { anatomy } from '../src/stage3d/foe';
import { Forge } from '../src/stage3d/forge';
import { seat } from '../src/stage3d/crown';
import { Dice, Spring } from '../src/stage3d/math';
import { MOODS } from '../src/stage3d/place';
import type { Sign } from '../src/stage3d/sign';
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
	it('draws fewer pixels for a card that is behind, however smooth it looks', () => {
		const played = (own: number, ms: number, owed: number, seconds: number) => {
			const pace = new Pace();
			for (let i = 0; i < 40; i++) pace.rest(own);
			let said = 0;
			for (let t = 0; t < seconds * 1000; t += ms) {
				expect(pace.feel(ms)).toBeNull();
				said += Number(pace.drag(ms, owed));
			}
			return { said, lean: pace.lean, tier: pace.tier };
		};
		const quick = 1000 / 144;
		// One on its way is what any card has.
		for (const own of [quick, 1000 / 60, 1000 / 30]) expect(played(own, own, 1, 30)).toEqual({ said: 0, lean: false, tier: 0 });
		// As many pictures as ever, and every one of them late.
		expect(played(1000 / 60, 1000 / 60, 2, 30)).toEqual({ said: 1, lean: true, tier: 0 });
		// Half of what the screen could show.
		expect(played(quick, quick * 2, 1, 30)).toEqual({ said: 3, lean: true, tier: 2 });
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

// A card that takes whatever it is given and draws nothing. Three itself is the
// real one, and so is its count of what is still up there.
function blankCard(): unknown {
	const known: Record<string, unknown> = {
		getExtension: () => null,
		getContextAttributes: () => ({ alpha: true, antialias: false }),
		getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
		getParameter: (what: number) => (what === 1 ? 'WebGL 2.0' : what === 2 ? 'WebGL GLSL ES 3.00' : what === 3 || what === 4 ? new Int32Array(4) : 16),
		getProgramInfoLog: () => '', getShaderInfoLog: () => '', getError: () => 0,
		getProgramParameter: (_: unknown, what: number) => (what === 5 || what === 6 ? 0 : true),
		getShaderParameter: () => true, checkFramebufferStatus: () => 7,
		getUniformBlockIndex: () => 0, getAttribLocation: () => 0, isContextLost: () => false,
		VERSION: 1, SHADING_LANGUAGE_VERSION: 2, SCISSOR_BOX: 3, VIEWPORT: 4, ACTIVE_UNIFORMS: 5, ACTIVE_ATTRIBUTES: 6, FRAMEBUFFER_COMPLETE: 7,
	};
	let n = 100;
	return new Proxy(known, {
		get: (all, name: string) => (all[name] ??= /^[A-Z0-9_]+$/.test(name) ? n++ : name.startsWith('create') ? () => ({}) : () => null),
	});
}

describe('what a room leaves behind', () => {
	let forge: Forge;
	beforeAll(() => {
		const blind = class { observe() {} unobserve() {} disconnect() {} };
		vi.stubGlobal('ResizeObserver', blind);
		vi.stubGlobal('IntersectionObserver', blind);
		const flat = new Proxy({}, { get: (all: Record<string, unknown>, name: string) => all[name] ?? (() => ({ addColorStop() {} })) });
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => (kind === '2d' ? flat : blankCard())) as never);
		const host = document.createElement('div');
		Object.defineProperties(host, { clientWidth: { value: 1280 }, clientHeight: { value: 800 } });
		forge = new Forge(host, { shake: 1, particles: 1, ghost: true }, { steady: true });
	}, 60000);
	afterAll(() => {
		forge.destroy();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	const up = () => ({ ...forge.renderer.info.memory, programs: forge.renderer.info.programs!.length });
	const play = (seconds: number) => {
		for (let t = 0; t < seconds; t += 1 / 30) forge.render(null, 1, 1 / 30);
	};
	const clear = (combo: number, spin: 0 | 2): CoreEvent => ({ t: 'clear', rows: [38, 39], cells: Array(20).fill(1), lines: 2, form: 2, spin, b2b: 0, combo, perfect: false, attack: 2, cascade: false });
	const damage = (foe = 0): Extract<CoreEvent, { t: 'damage' }> => ({ t: 'damage', foe, amount: 60, tier: 2, from: 'clear', guarded: 0, weak: false, hp: 300 });
	const open = (weapon: WeaponId | '', more: Partial<RoomInfo> = {}) => {
		forge.setScene('battle');
		forge.setLayout(stageLayout(arrange(1280, 800, EDGES, 'one')));
		forge.openRoom({ ...ROOM, weapon, ...more });
	};
	const weapon = () => (forge as unknown as { weapon: { group: { visible: boolean; parent: unknown }; flights: { landed: boolean; age: number; eta: number }[] } | null }).weapon;

	it('is nothing, after twenty rooms with each weapon', () => {
		for (const id of ['hammer', 'awl', 'chain', 'torch'] as const) {
			const round = () => {
				open(id);
				play(0.2);
				forge.event(clear(9, 2));
				forge.event(damage());
				play(0.6);
				forge.closeRoom();
				play(0.1);
			};
			round();
			round();
			const before = up();
			expect(before.programs).toBeGreaterThan(5);
			for (let i = 0; i < 20; i++) round();
			expect(up(), id).toEqual(before);
		}
	}, 120000);

	it('is nothing, after menus with somebody on them', () => {
		const canvas = () => {
			const one = document.createElement('canvas');
			Object.defineProperties(one, { clientWidth: { value: 300 }, clientHeight: { value: 300 } });
			return one;
		};
		const round = () => {
			forge.setScene('map', 0);
			const gone = [
				forge.portrait(canvas(), { foe: 'c1s8' }),
				forge.portrait(canvas(), { foe: 'c1s1', crowned: true, drop: true, hurt: 0.4 }),
				...(['scrap_dealer', 'tithe', 'stray_spark', 'quench_trough'] as const).flatMap((prop) => [false, true].map((spent) => forge.portrait(canvas(), { prop, spent }))),
			];
			play(0.5);
			for (const leave of gone) leave();
			// Said twice, as a page that is taken down twice would.
			gone[0]!();
			play(0.2);
		};
		round();
		round();
		const before = up();
		const there = forge.scene.children.length;
		for (let i = 0; i < 4; i++) round();
		expect(up()).toEqual(before);
		expect(forge.scene.children.length).toBe(there);
	}, 60000);

	it('puts the lamps back where they were for the hall', () => {
		const lamps = () => {
			const out: unknown[] = [];
			forge.scene.traverse((o) => void ('isLight' in o && out.push([(o as unknown as { intensity: number }).intensity, ...o.position.toArray()])));
			return out;
		};
		const { gallery } = forge as unknown as { gallery: { draw(dt: number, most: number): void } };
		const canvas = document.createElement('canvas');
		Object.defineProperties(canvas, { clientWidth: { value: 300 }, clientHeight: { value: 300 } });
		forge.setScene('plate');
		play(0.2);
		const leave = forge.portrait(canvas, { foe: 'c1s8' });
		const before = lamps();
		gallery.draw(1 / 30, 6);
		expect(lamps()).toEqual(before);
		leave();
	});

	it('hangs the letters over the door, one after another, and takes them down', () => {
		forge.setScene('home');
		play(0.2);
		const before = up();
		const box = document.createElement('h1');
		vi.spyOn(box, 'getBoundingClientRect').mockReturnValue({ left: 32, top: 28, width: 1216, height: 570 } as DOMRect);
		const { letters, melt } = forge as unknown as { letters: Sign; melt: { drop: () => void } };
		const land = vi.spyOn(melt, 'drop');
		const down = forge.sign(box, [
			{ view: [300, 300], paths: ['M0 0H80V97H0Z'] },
			{ view: [500, 200], paths: ['M0 0H76L88 12V97H0Z', 'M110 0H180L196 16V97H94V16ZM137 28V69H153V28Z', 'M202 0H286V97H202Z'] },
		]);
		play(0.1);
		expect(land.mock.calls.length).toBeLessThan(3);
		play(2);
		// Each once, and inside the frame the page keeps for it.
		expect(land).toHaveBeenCalledTimes(3);
		for (const [x, y] of land.mock.calls as unknown as [number, number][]) {
			expect(x).toBeGreaterThan(32);
			expect(x).toBeLessThan(1248);
			expect(y).toBeGreaterThan(28);
			expect(y).toBeLessThan(599);
		}
		expect(letters.pane()).not.toBeNull();
		down();
		expect(letters.pane()).toBeNull();
		forge.setScene('map', 0);
		play(0.1);
		// A mesh keeps the last thing it was cut to; nothing else stays.
		expect(up().textures).toBeLessThanOrEqual(before.textures);
		land.mockRestore();
	});

	it('makes a weapon only for a room that is fought with one', () => {
		for (const [id, more] of [['hammer', {}], ['', {}], ['awl', { goal: 'dig', foes: [] }], ['chain', { goal: 'duel' }]] as const) {
			open(id, more as Partial<RoomInfo>);
			expect(weapon(), id).toBeNull();
		}
		open('torch');
		const { group } = weapon()!;
		expect(group.parent).toBe(forge.scene);
		forge.closeRoom();
		expect(weapon()).toBeNull();
		expect(group.parent).toBeNull();
	});

	it('has every program of a weapon before the first hit', () => {
		for (const id of ['awl', 'chain', 'torch'] as const) {
			open(id);
			play(0.2);
			const ready = up().programs;
			forge.event(clear(9, 2));
			forge.event(damage());
			play(0.6);
			expect(up().programs, id).toBe(ready);
		}
	});

	it('gets there when the page says so, and hangs in the air for nobody', () => {
		for (const id of ['awl', 'chain', 'torch'] as const) {
			for (const place of [0, 1, 2, 3] as Place[]) {
				open(id, { place, kind: 'rush', queue: [ROOM.foes[0]!] });
				play(0.5);
				forge.event(clear(9, 2));
				forge.event(damage());
				play(0.2);
				expect(weapon()!.flights[0]!.landed, id).toBe(false);
				// It falls to this one, and the next steps in.
				forge.event({ t: 'down', foe: 0, overkill: 1 });
				expect(weapon()!.flights.every((one) => one.landed), id).toBe(true);
				play(0.9);
				forge.event({ t: 'next', foe: 0, at: 1 });
				play(0.6);
				expect(weapon()!.flights, id).toEqual([]);
				expect(weapon()!.group.visible, id).toBe(false);
			}
		}
	}, 60000);
});
