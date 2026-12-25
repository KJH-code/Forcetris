import { PRESETS } from '../src/app/settings';
import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command, CoreState } from '../src/core/types';
import { en, ko } from '../src/i18n';
import { cases } from '../src/labs/fixtures';
import * as screens from '../src/screens';
import type { ScreenName, ScreenProps } from '../src/screens';
import { reach } from '../src/ui/move';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const parts: Partial<Record<ScreenName, ComponentType<ScreenProps>>> = {
	home: screens.Home, map: screens.Map, draft: screens.Draft, forge: screens.Forge, event: screens.Event,
	result: screens.Result, anvil: screens.Anvil, quick: screens.Quick, settings: screens.Settings,
	records: screens.Records, dare: screens.Dare,
};

let root: Root;
let page: HTMLElement;
const send = vi.fn<(command: Command) => void>();
const go = vi.fn<(screen: ScreenName) => void>();

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('matchMedia', undefined); // A phone, as far as the screens can tell.
	send.mockReset();
	go.mockReset();
	page = document.body.appendChild(document.createElement('div'));
	root = createRoot(page);
});
afterEach(() => {
	act(() => root.unmount());
	page.remove();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function show(screen: ScreenName, state: CoreState | string) {
	const Part = parts[screen]!;
	const given = typeof state === 'string' ? cases[screen]![state]! : state;
	act(() => root.render(<Part state={given} send={send} go={go} />));
}
describe('with storage shut off', () => {
	afterEach(() => vi.resetModules());
	it('still opens the front door, and changes language', async () => {
		const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!;
		Object.defineProperty(globalThis, 'localStorage', {
			configurable: true,
			get() {
				throw new DOMException('no', 'SecurityError');
			},
		});
		try {
			vi.resetModules();
			// React has to be the one these screens were loaded with.
			const [react, dom, fresh, words] = await Promise.all([
				import('react'), import('react-dom/client'), import('../src/screens'), import('../src/i18n'),
			]);
			const door = dom.createRoot(page);
			const home = react.createElement(fresh.Home, { state: Object.values(cases.home!)[0]!, send, go });
			react.act(() => door.render(home));
			expect(page.querySelector('[data-main]')).not.toBeNull();
			react.act(() => words.useLang.getState().setLang('ko'));
			expect(page.textContent).toContain(ko['ui.home.settings'] ?? ko['ui.settings']);
			react.act(() => door.unmount());
		} finally {
			Object.defineProperty(globalThis, 'localStorage', real);
		}
	});
});

const text = (key: string) => [ko[key], en[key]];
const buttons = () => [...page.querySelectorAll('button')];
function button(key: string): HTMLButtonElement {
	const found = buttons().find((one) =>
		text(key).some((word) => word && (one.textContent!.includes(word) || one.ariaLabel === word)),
	);
	if (!found) throw new Error(`no button "${key}"`);
	return found;
}
const press = (one: HTMLElement) => act(() => one.click());
const type = (key: string) =>
	act(() => {
		(document.activeElement ?? document.body).dispatchEvent(
			new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
		);
	});
const later = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const node = (at: number) => page.querySelector<HTMLButtonElement>(`[data-at="${at}"]`)!;

describe('every screen', () => {
	for (const [screen, states] of Object.entries(cases))
		for (const name of Object.keys(states))
			it(`draws ${screen}/${name} and has a word for everything`, () => {
				show(screen as ScreenName, name);
				expect(page.querySelector('main')).toBeTruthy();
				expect(page.textContent).not.toMatch(/\bui\.[a-z]/);
			});

	it('asks i18n only for menu words that exist', () => {
		const files = import.meta.glob('../src/{screens,ui}/*.tsx', {
			query: '?raw', import: 'default', eager: true,
		}) as Record<string, string>;
		const used = Object.values(files).flatMap((file) => [...file.matchAll(/'(ui\.[\w.]+)'/g)]);
		expect(used.length).toBeGreaterThan(50);
		for (const [, key] of used) expect(ko, key).toHaveProperty([key!]);
	});
});

describe('home', () => {
	it('starts the first run at once', () => {
		show('home', 'first');
		press(button('ui.start'));
		expect(send).toHaveBeenCalledWith({ cmd: 'first_run' });
		expect(go).toHaveBeenCalledWith('battle');
	});
	it('goes back to a climb, and to the hand that was waiting in it', () => {
		show('home', 'resume');
		press(button('ui.resume'));
		expect(go).toHaveBeenLastCalledWith('map');
		show('home', { ...cases.home!.resume!, draft: cases.draft!.hand!.draft });
		press(button('ui.resume'));
		expect(go).toHaveBeenLastCalledWith('draft');
		expect(send).not.toHaveBeenCalled();
	});
	it('does the main thing on Enter with nothing in hand', () => {
		show('home', 'back');
		type('Enter');
		expect(go).toHaveBeenCalledWith('map');
	});
});

describe('map', () => {
	it('sets out on the chosen road and fire, and not on a locked one', () => {
		show('map', 'depart');
		const roads = [...page.querySelectorAll<HTMLButtonElement>('[role=radio]')];
		expect(roads[2]!.disabled).toBe(true);
		press(roads[0]!);
		press(roads[5]!);
		press(button('ui.depart'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'new_run', chapter: 0, difficulty: 1, endless: false, weapon: 'hammer' });
		press(button('weapon.chain.name'));
		press(roads[3]!);
		expect(roads[4]!.disabled && roads[5]!.disabled).toBe(true);
		press(button('ui.depart'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'new_run', chapter: 0, difficulty: 2, endless: true, weapon: 'chain' });
	});
	it('opens on the weapon last carried, and explains only the one in hand', () => {
		show('map', { ...cases.map!.depart!, weapon: 'awl' });
		const says = (key: string) => text(key).some((word) => page.textContent!.includes(word!));
		expect(button('weapon.awl.name').getAttribute('aria-checked')).toBe('true');
		expect(says('weapon.awl.text') && !says('weapon.hammer.text')).toBe(true);
		press(button('weapon.torch.name'));
		expect(says('weapon.torch.text') && !says('weapon.awl.text')).toBe(true);
		expect([...page.querySelectorAll('[role=radiogroup]')].at(-1)!.querySelectorAll('[aria-checked=true]')).toHaveLength(1);
		press(button('ui.depart'));
		expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ cmd: 'new_run', weapon: 'torch' }));
	});
	it('enters a door only on the second press', () => {
		show('map', 'climb');
		press(node(7));
		expect(send).not.toHaveBeenCalled();
		press(button('ui.enter'));
		expect(send).toHaveBeenCalledWith({ cmd: 'enter_node', node: 7 });
		expect(go).toHaveBeenCalledWith('battle');
	});
	it('shows a far door but does not open it', () => {
		show('map', 'climb');
		press(node(17));
		expect(button('ui.later').disabled).toBe(true);
		expect(node(1).disabled).toBe(true);
	});
	it('goes to the stop a stop is', () => {
		show('map', 'climb');
		press(node(8));
		press(button('ui.enter'));
		expect(go).toHaveBeenCalledWith('forge');
	});
	it('gives the run up only when asked twice', () => {
		show('map', 'climb');
		press(button('ui.cards'));
		press(button('ui.abandon'));
		expect(send).not.toHaveBeenCalled();
		later(400);
		press(button('ui.abandonSure'));
		expect(send).toHaveBeenCalledWith({ cmd: 'abandon_run' });
	});
	it('takes the question back when nobody answers', () => {
		show('map', 'climb');
		press(button('ui.cards'));
		press(button('ui.abandon'));
		act(() => vi.advanceTimersByTime(5000));
		expect(() => button('ui.abandonSure')).toThrow();
	});
	it('sells oil at the price of the row, and not to the broke', () => {
		const run = cases.map!.climb!.run!;
		show('map', 'climb');
		press(button('ui.cards'));
		// The core's own price, not one worked out here.
		expect(button('oil.hot.name').textContent).toContain(String(run.oilCosts.hot));
		expect(button('oil.frost.name').textContent).toContain(String(run.oilCosts.frost));
		press(button('oil.hot.name'));
		expect(send).toHaveBeenCalledWith({ cmd: 'forge_oil', oil: 'hot' });
		show('map', 'crowns');
		expect(button('oil.hot.name').disabled).toBe(true);
	});
	it('lays out ten rows with a pass and a clearing, and the old six with neither', () => {
		show('map', 'road');
		const top = (one: Element) => Number.parseFloat((one as HTMLElement).style.top);
		const { map } = cases.map!.road!.run!;
		expect(page.querySelectorAll('[data-at]')).toHaveLength(map.length);
		// Every row over the one before it, the boss over all.
		for (const one of map) for (const up of one.next) expect(top(node(up)), `${one.at}-${up}`).toBeLessThan(top(node(one.at)));
		expect([...page.querySelectorAll('[data-band]')].map((one) => one.getAttribute('data-band'))).toEqual(['gate', 'rest']);
		expect([...page.querySelectorAll<HTMLElement>('[data-crown]')].map((one) => one.dataset.kind)).toEqual(['boss', 'boss', 'boss']);
		expect(page.querySelector('main')!.dataset.place).toBe('1');
		for (const name of ['climb', 'crowns', 'endless']) {
			show('map', name);
			expect(page.querySelectorAll('[data-band]')).toHaveLength(0);
			expect(page.querySelectorAll('[data-crown]')).toHaveLength(name === 'crowns' ? 3 : 1);
		}
	});
	it('says what a room does and what it pays before it is entered', () => {
		show('map', 'road');
		const { map } = cases.map!.road!.run!;
		press(node(map.find((one) => one.kind === 'vault')!.at));
		expect(page.querySelectorAll('[aria-label$="/3"]')).toHaveLength(0); // No stars in one.
		press(node(map.find((one) => one.kind === 'bomb' && one.pickable)!.at));
		for (const key of ['rule.tide.name', 'rule.tide.text', 'node.bomb', 'node.bomb.tip'])
			expect(text(key).some((word) => page.textContent!.includes(word!)), key).toBe(true);
		expect(page.textContent).toContain('×2');
		press(button('ui.enter'));
		expect(go).toHaveBeenCalledWith('battle');
	});
	it('backs out one step at a time', () => {
		show('map', 'climb');
		press(node(7));
		type('Escape');
		expect(go).not.toHaveBeenCalled();
		type('Escape');
		expect(go).toHaveBeenCalledWith('home');
	});
});

describe('draft', () => {
	it('strikes the chosen card once, after it heats', () => {
		show('draft', 'hand');
		press(buttons()[1]!);
		press(buttons()[2]!);
		expect(send).not.toHaveBeenCalled();
		act(() => vi.advanceTimersByTime(1000));
		expect(send.mock.calls).toEqual([[{ cmd: 'draft_take', at: 1 }]]);
	});
	it('asks for two after an elite, and leaves the rest of the hand on the table', () => {
		const says = (key: string) => text(key).some((word) => page.textContent!.includes(word!));
		const state = cases.draft!.elite!;
		// A third bought on top of them is a third to take.
		show('draft', { ...state, draft: { ...state.draft!, picks: 3 } });
		expect(page.textContent).toMatch(/Take 3|3장 고르기/);
		show('draft', 'elite');
		expect(page.textContent).toMatch(/Take 2|2장 고르기/);
		press(button('card.thick_wick.name'));
		later(1000);
		expect(send.mock.calls).toEqual([[{ cmd: 'draft_take', at: 1 }]]);
		const left = button('card.riposte.name');
		show('draft', { ...state, draft: { ...state.draft!, picks: 1, offers: ['four_hammer', 'riposte'] } });
		expect(says('ui.pickMore')).toBe(true);
		expect(page.querySelector('[role=img][aria-label="1/2"]')).toBeTruthy();
		expect(button('card.riposte.name')).toBe(left); // Not dealt again.
		expect(() => button('card.thick_wick.name')).toThrow();
		press(left);
		later(1000);
		expect(send).toHaveBeenCalledTimes(2);
		expect(send).toHaveBeenLastCalledWith({ cmd: 'draft_take', at: 1 });
	});
	it('rerolls, buys and skips, and greys what cannot be paid', () => {
		show('draft', 'hand');
		for (const key of ['reroll', 'extra', 'skip']) press(button(`ui.${key}`));
		expect(send.mock.calls.map(([command]) => command.cmd)).toEqual(['draft_reroll', 'draft_extra', 'draft_skip']);
		show('draft', 'poor');
		expect(button('ui.reroll').disabled && button('ui.extra').disabled).toBe(true);
	});
	it('takes a double click on the reroll for one, until the hand is down', () => {
		show('draft', 'hand');
		press(button('ui.reroll'));
		show('draft', 'hand');
		later(150);
		press(button('ui.reroll'));
		expect(send).toHaveBeenCalledTimes(1);
		later(350);
		press(button('ui.reroll'));
		expect(send).toHaveBeenCalledTimes(2);
	});
	it('moves on when the hand leaves the table', () => {
		show('draft', 'hand');
		show('draft', { ...cases.forge!.rich! });
		expect(go).toHaveBeenCalledWith('forge');
	});
});

describe('the fire', () => {
	const label = (word: string) => page.querySelector(`[role=img][aria-label^="${word}"]`);
	it('is on the map with what it pays, and only where there is one', () => {
		show('map', 'climb');
		expect(page.textContent).toContain('+10%');
		show('map', 'endless');
		expect(page.textContent).toContain('17');
		expect(page.textContent).not.toContain('%');
		show('map', 'unlit');
		expect(label('Blaze') ?? label('불꽃')).toBeNull();
		const run = cases.map!.climb!.run!;
		show('map', { ...cases.map!.climb!, run: { ...run, blaze: 0, blazeStart: 4 } });
		expect(page.textContent).not.toContain('%');
		expect((label('Blaze') ?? label('불꽃'))!.textContent).toBe('0');
	});
	it('says how the room moved it, and nothing when nothing did', () => {
		const words = ['ui.blaze.up', 'ui.blaze.leap', 'ui.blaze.down'];
		const said = () => words.filter((key) => text(key).some((word) => page.textContent!.includes(word!)));
		for (const [name, want] of [['won', words[0]], ['leapt', words[1]], ['lost', words[2]], ['still', ''], ['unlit', ''], ['sprint', '']] as const) {
			show('result', name);
			expect(said(), name).toEqual(want ? [want] : []);
			expect(!!page.querySelector('[role=img][aria-label*="→"]'), name).toBe(name !== 'unlit' && name !== 'sprint');
		}
	});
	it('starts at one, four or seven', () => {
		show('map', 'depart');
		const fires = () => [...page.querySelectorAll('[role=radio]')].slice(4, 7).map((one) => one.textContent!.replace(/\D/g, ''));
		expect(fires()).toEqual(['1', '4', '7']);
		press([...page.querySelectorAll<HTMLElement>('[role=radio]')][3]!);
		expect(fires()).toEqual(['', '', '']);
	});
});

describe('tags in a hand', () => {
	it('lights one mark for every card that shares it, and says what the stacks do', () => {
		show('draft', 'build');
		const held = [...page.querySelectorAll<HTMLElement>('[data-tag]')].map((one) => [one.dataset.tag, one.dataset.held]);
		expect(held).toEqual([['crack', '3'], ['break', '0'], ['burn', '6'], ['drive', '1'], ['burn', '6']]);
		for (const key of ['tag.burn.text', 'tag.crack.text']) expect(text(key).some((word) => page.textContent!.includes(word!))).toBe(true);
	});
});

describe('forge and event', () => {
	it('melts what was picked, at the bench', () => {
		show('forge', 'rich');
		press(button('ui.melt'));
		expect(button('ui.melt').disabled).toBe(true);
		press(button('card.bellows.name'));
		press(button('ui.melt'));
		expect(send).toHaveBeenCalledWith({ cmd: 'forge_melt', temper: 'bellows' });
	});
	it('only copies what still stacks', () => {
		show('forge', 'rich');
		press(button('ui.copy'));
		expect(() => button('card.bellows.name')).toThrow();
	});
	it('sells nothing to an empty purse', () => {
		show('forge', 'poor');
		expect(buttons().filter((one) => !one.disabled)).toEqual([button('ui.leave')]);
		press(button('ui.leave'));
		expect(send).toHaveBeenCalledWith({ cmd: 'leave_visit' });
	});
	it('asks more to burn off a curse', () => {
		const rich = cases.forge!.rich!;
		show('forge', {
			...rich,
			run: { ...rich.run!, tempers: ['ring_walls'] },
			visit: { ...rich.visit!, meltable: ['ring_walls'] } as CoreState['visit'],
		});
		expect(button('ui.melt').disabled).toBe(true); // 69 asked, 46 held.
	});
	it('takes the offer or walks on', () => {
		show('event', 'dealer');
		press(button('event.scrap_dealer.deed'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'event_accept' });
		show('event', 'tithe');
		expect(button('event.tithe.deed').disabled).toBe(true);
		press(button('ui.pass'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'leave_visit' });
		expect(go).toHaveBeenLastCalledWith('map');
	});
});

describe('result', () => {
	it('leads to the card, the map, or another try', () => {
		show('result', 'won');
		press(button('ui.takeCard'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'leave_room', from: 'result' });
		expect(go).toHaveBeenLastCalledWith('draft');
		show('result', 'lost');
		press(button('ui.retry'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'retry', from: 'result' });
		expect(go).toHaveBeenLastCalledWith('battle');
	});
	it('counts what came off a vault, and calls nothing off it no loss', () => {
		const says = (key: string) => text(key).some((word) => page.textContent!.includes(word!));
		for (const [name, layers, next] of [['vault', 3, 'ui.takeCard'], ['vaultOne', 1, 'ui.toMap'], ['vaultNone', 0, 'ui.toMap']] as const) {
			show('result', name);
			expect(page.querySelectorAll('[data-open=true]'), name).toHaveLength(layers);
			expect(says(`ui.vault.${layers}`), name).toBe(true);
			expect(says('ui.star.won'), name).toBe(false);
			expect(button(next)).toBeTruthy();
		}
		// With both oils on, the last layer paid in embers and the page says so.
		const full = cases.result!.vault!;
		show('result', { ...full, result: { ...full.result!, vault: { layers: 3, oil: '' } } });
		expect(says('ui.vault.twice') && !says('ui.pays.oil')).toBe(true);
		// Whatever the core calls it, there is no second try at one.
		const shut = cases.result!.vaultNone!;
		show('result', { ...shut, result: { ...shut.result!, won: false, canRetry: true } });
		expect(says('ui.retry') || says('ui.lost')).toBe(false);
	});
	it('signs a score with eight plain letters, once', () => {
		show('result', 'sprint');
		const field = page.querySelector('input')!;
		expect(button('ui.sign').disabled).toBe(true);
		act(() => {
			const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
			set.call(field, '김abcdefghijk');
			field.dispatchEvent(new Event('input', { bubbles: true }));
		});
		expect(field.value).toBe('ABCDEFGH');
		press(button('ui.sign'));
		press(button('ui.sign'));
		expect(send.mock.calls).toEqual([[{ cmd: 'name_score', name: 'ABCDEFGH' }]]);
	});
	it('stamps the grade when the climb is over', () => {
		show('result', 'over');
		expect(page.querySelector('[role=img][aria-label$=" C"]')).toBeTruthy();
		press(button('ui.home'));
		expect(go).toHaveBeenLastCalledWith('home');
	});
});

describe('anvil and quick', () => {
	it('buys what it can and carries one tool', () => {
		show('anvil', 'some');
		press(button('anvil.wick.name'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'anvil_buy', id: 'wick' });
		expect(button('anvil.sense.name').disabled && button('anvil.preheat.name').disabled).toBe(true);
		press(button('anvil.tool_shear.name'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'tool_equip', id: '' });
		press(button('anvil.tool_cull.name'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'anvil_buy', id: 'tool_cull' });
	});
	it('plays the mode the toggle asks for', () => {
		show('quick', 'today');
		press(button('ui.mode.sprint'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'quick', mode: 'sprint' });
		press(page.querySelectorAll<HTMLElement>('[role=switch]')[1]!);
		press(button('ui.mode.bunker'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'quick', mode: 'bunker' });
	});
	it('spends the daily once', () => {
		show('quick', 'today');
		press(button('ui.mode.daily'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'quick', mode: 'daily' });
		show('quick', 'done');
		expect(button('ui.mode.daily').disabled).toBe(true);
		show('result', { ...cases.result!.sprint!, result: { ...cases.result!.sprint!.result!, mode: 'daily', canRetry: false } });
		expect(() => button('ui.retry')).toThrow();
		press(button('ui.quick'));
		expect(go).toHaveBeenLastCalledWith('quick');
	});
	it('names a rival by rank and rounds', () => {
		show('quick', 'today');
		press(button('ui.mode.duel'));
		const radios = page.querySelectorAll<HTMLElement>('[role=radio]');
		press(radios[9]!);
		press(radios[12]!);
		press(button('ui.fight'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'quick', mode: 'duel', rank: 9, firstTo: 3 });
	});
});

describe('settings and records', () => {
	it('tells the core about a new hand', () => {
		show('settings', 'all');
		press(button('ui.preset.instant'));
		expect(send).toHaveBeenCalledWith({
			cmd: 'handling',
			handling: PRESETS.instant,
		});
	});
	it('erases the save on the third press only', () => {
		show('settings', 'all');
		press(button('ui.wipe'));
		later(900);
		press(button('ui.wipeSure'));
		later(900);
		expect(send).not.toHaveBeenCalled();
		press(button('ui.wipeLast'));
		expect(send).toHaveBeenCalledWith({ cmd: 'wipe_save' });
	});
	it('is not talked into it by a burst of clicks', () => {
		show('settings', 'all');
		for (let i = 0; i < 12; i++) {
			press(buttons().at(-1)!);
			later(300);
		}
		expect(send).not.toHaveBeenCalled();
		expect(() => button('ui.wipeLast')).toThrow();
	});
	it('asks for the records and survives not having them', () => {
		show('records', 'empty');
		expect(send).toHaveBeenCalledWith({ cmd: 'records' });
	});
});

describe('a key', () => {
	const down = (more: KeyboardEventInit) => {
		const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...more });
		act(() => void (document.activeElement ?? document.body).dispatchEvent(event));
		return event;
	};
	it('does nothing on a screen that is coming or going', () => {
		show('home', 'back');
		for (const mark of ['inert', 'data-moving']) {
			page.setAttribute(mark, '');
			for (const key of ['Enter', 'Escape', 'ArrowDown']) down({ key });
			page.removeAttribute(mark);
		}
		expect(go).not.toHaveBeenCalled();
		expect(document.activeElement).toBe(document.body);
		down({});
		expect(go).toHaveBeenCalledTimes(1);
	});
	it('held down is one press, on the main act and on a button in hand', () => {
		show('home', 'back');
		expect(down({ repeat: true }).defaultPrevented).toBe(true);
		button('ui.settings').focus();
		expect(down({ repeat: true }).defaultPrevented).toBe(true);
		expect(go).not.toHaveBeenCalled();
		// The first press is the browser's to turn into a click.
		expect(down({}).defaultPrevented).toBe(false);
	});
});

describe('walking with the arrows', () => {
	const box = (left: number, top: number, size = 50) => ({ left, top, right: left + size, bottom: top + size });
	it('only looks the way it is told, and prefers straight ahead', () => {
		const here = box(100, 100);
		expect(reach(here, box(0, 100), 1, 0)).toBe(Infinity);
		expect(reach(here, box(100, 300), 0, 1)).toBeLessThan(reach(here, box(260, 200), 0, 1));
	});
});
