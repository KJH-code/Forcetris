import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handOn, linkTo, ownName, readDare, tidy, useDare } from '../src/app/dare';
import { settle } from '../src/app/route';
import { Pause } from '../src/battle/Pause';
import type { Fight } from '../src/battle/fight';
import type { Command, CoreState } from '../src/core/types';
import { en, ko } from '../src/i18n';
import { cases } from '../src/labs/fixtures';
import { ROOM } from '../src/labs/stage/fake';
import { Dare, Home, Result, type ScreenName } from '../src/screens';
import { stamp } from '../src/ui/format';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLElement;
const send = vi.fn<(command: Command) => void>();
const go = vi.fn<(screen: ScreenName) => void>();
beforeEach(() => {
	send.mockReset();
	go.mockReset();
	localStorage.clear();
	useDare.setState({ from: '민지', refused: '' });
	page = document.body.appendChild(document.createElement('div'));
	root = createRoot(page);
});
afterEach(() => {
	act(() => root.unmount());
	page.remove();
	bring({});
});

// What this browser can do with a line of text.
function bring({ share, copy }: { share?: unknown; copy?: unknown }) {
	Object.defineProperty(navigator, 'share', { configurable: true, value: share });
	Object.defineProperty(navigator, 'clipboard', { configurable: true, value: copy && { writeText: copy } });
}
const says = (key: string) => [ko[key], en[key]].some((word) => page.textContent!.includes(word!));
const button = (key: string) => {
	const found = [...page.querySelectorAll('button')].find((one) =>
		[ko[key], en[key]].some((word) => one.textContent!.includes(word!) || one.ariaLabel === word));
	if (!found) throw new Error(`no button "${key}"`);
	return found;
};
const press = (one: HTMLElement) => act(async () => one.click());
const draw = (Part: typeof Dare, state: CoreState) => act(() => root.render(<Part state={state} send={send} go={go} />));
const type = (words: string) =>
	act(() => {
		const field = page.querySelector('input')!;
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, words);
		field.dispatchEvent(new Event('input', { bubbles: true }));
	});

describe('a link', () => {
	it('is read as it was written, in any language', () => {
		for (const name of ['민지', 'Ann B', 'a.b!)', '100%', 'علي', '\u{1F525}\u{1F525}', '']) {
			const link = linkTo('A1-_z', name);
			expect(link).toMatch(/^[\w:/.#=%-]*[\w-]$/); // Nothing a chat program would cut the address at.
			expect(readDare(new URL(link).hash), name).toEqual({ code: 'A1-_z', from: name });
		}
	});
	it('is no challenge without its mark, and a bad one with a code that cannot be', () => {
		for (const hash of ['', '#', '#d', '#x=abc', 'd=abc']) expect(readDare(hash), hash).toBeNull();
		for (const hash of ['#d=', '#d=.민지', '#d=a b.x', '#d=<b>.x', '#d=가', `#d=${'a'.repeat(301)}.x`, `#d=${'a'.repeat(1e6)}`])
			expect(readDare(hash)!.code, hash.slice(0, 20)).toBe('');
		expect(readDare(`#d=${'a'.repeat(300)}`)).toEqual({ code: 'a'.repeat(300), from: '' });
	});
	it('outlives a name cut in the middle of a letter', () => {
		for (const name of ['%EB%AF%BC%EC', '%', '%zz', '%ED%A0%80']) expect(readDare(`#d=abc.${name}`), name).toEqual({ code: 'abc', from: '' });
	});
	it('keeps eight letters of a name, and none that are not letters', () => {
		expect(tidy('가나다라마바사아자차')).toBe('가나다라마바사아');
		expect(tidy('\u{1F525}'.repeat(12))).toBe('\u{1F525}'.repeat(8));
		expect(tidy('김'.normalize('NFD').repeat(8))).toBe('김'.repeat(8));
		expect(tidy('\u202Eevil\u202C\u2066\u200F\u200B\u0000\u0007')).toBe('evil');
		expect(tidy(' a\n\tb ')).toBe('a b');
		expect(tidy('\u0301\u0301x')).toBe('x');
		for (const nothing of ['', '   ', '\u3164', '\u2800', '\u200D', '\uD800']) expect(tidy(nothing)).toBe('');
	});
	it('tells two times apart to the hundredth', () => {
		expect([0, 58.42, 59.999, 60, 61.6199999, 3600.5, -1].map(stamp)).toEqual(['0:00.00', '0:58.42', '1:00.00', '1:00.00', '1:01.62', '60:00.50', '0:00.00']);
	});
});

describe('handing one on', () => {
	const no = (name: string) => () => Promise.reject(new DOMException('no', name));
	it('shares, or copies, or shows, and never throws', async () => {
		const copy = vi.fn(() => Promise.resolve());
		bring({ share: () => Promise.resolve(), copy });
		expect(await handOn('x')).toBe('sent');
		bring({ share: no('AbortError'), copy });
		expect(await handOn('x')).toBe('cancelled');
		expect(copy).not.toHaveBeenCalled();
		bring({ share: no('NotAllowedError'), copy });
		expect(await handOn('x')).toBe('copied');
		bring({ share: () => { throw new TypeError('no'); }, copy });
		expect(await handOn('x')).toBe('copied');
		bring({ copy });
		expect(await handOn('x')).toBe('copied');
		bring({ copy: no('NotAllowedError') });
		expect(await handOn('x')).toBe('stuck');
		bring({});
		expect(await handOn('x')).toBe('stuck');
	});
	it('asks a name once, and says what was done in one line', async () => {
		const share = vi.fn((_: ShareData) => Promise.resolve());
		bring({ share });
		draw(Result, cases.result!.won!);
		await press(button('ui.dare'));
		expect(share).not.toHaveBeenCalled();
		type('가나다라마바사아자차');
		expect(page.querySelector('input')!.value).toBe('가나다라마바사아');
		await press(button('ui.dare.send'));
		expect(says('ui.dare.sent')).toBe(true);
		const { text } = share.mock.calls[0]![0] as { text: string };
		expect(text).not.toContain('\n');
		expect(text).toContain('0:58.00');
		expect(readDare(new URL(text.split(' ').at(-1)!).hash)).toEqual({ code: cases.result!.won!.result!.code, from: '가나다라마바사아' });
		expect(ownName()).toBe('가나다라마바사아');
		act(() => root.render(null));
		draw(Result, cases.result!.sprint!);
		await press(button('ui.dare'));
		expect(page.querySelector<HTMLInputElement>('form:has([type=submit]) input[value="가나다라마바사아"]')).toBeTruthy();
		expect(send).not.toHaveBeenCalled();
	});
	it('takes a change of mind for no trouble at all', async () => {
		bring({ share: no('AbortError') });
		draw(Result, cases.result!.won!);
		await press(button('ui.dare'));
		await press(button('ui.dare.send'));
		expect(['sent', 'copied', 'link'].some((how) => says(`ui.dare.${how}`))).toBe(false);
		act(() => void page.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
		expect(page.querySelector('input')).toBeNull();
	});
	it('puts the address up to be copied where nothing else works, storage shut and all', async () => {
		const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!;
		Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('no', 'SecurityError'); } });
		try {
			draw(Result, cases.result!.conquered!);
			await press(button('ui.dare'));
			await press(button('ui.dare.send'));
			const field = page.querySelector('input')!;
			expect(readDare(new URL(field.value).hash)!.code).toBe(cases.result!.won!.result!.code);
			expect([field.readOnly, field.selectionStart, field.selectionEnd]).toEqual([true, 0, field.value.length]);
		} finally {
			Object.defineProperty(globalThis, 'localStorage', real);
		}
	});
	it('is not offered for what cannot be sent', () => {
		for (const name of ['lost', 'vault', 'duel', 'over']) {
			draw(Result, cases.result![name]!);
			expect(says('ui.dare'), name).toBe(false);
		}
	});
});

describe('a challenge received', () => {
	it('says whose, what, and how well, and goes straight in', async () => {
		draw(Dare, cases.dare!.boss!);
		expect(page.querySelector('h1')!.textContent).toMatch(/^민지의 도전장$|^민지 dares you$/);
		expect(page.textContent).toContain('0:58.42');
		expect(says('foe.c1s8.name') && says('ui.dare.time')).toBe(true);
		await press(button('ui.dare.take'));
		expect(send.mock.calls).toEqual([[{ cmd: 'dare_go' }]]);
		expect(go).toHaveBeenLastCalledWith('battle');
	});
	it('names a piece of the kit when it is pressed', async () => {
		draw(Dare, cases.dare!.ruled!);
		expect(says('weapon.chain.text') && !says('rule.glass.text')).toBe(true);
		await press(button('rule.glass.name'));
		expect(says('rule.glass.text') && !says('weapon.chain.text')).toBe(true);
		await press(button('card.downstacker.name'));
		expect(says('card.downstacker.text')).toBe(true);
		expect(page.textContent).toContain('×2');
	});
	it('counts points in a quick game, with no fire and nothing in hand', () => {
		draw(Dare, cases.dare!.score!);
		expect(page.textContent).toContain('1,284,500');
		expect(says('ui.mode.sprint') && says('ui.dare.score') && !says('ui.dare.kit')).toBe(true);
	});
	it('is from somebody when nobody signed it, and a name is only ever letters', () => {
		useDare.setState({ from: '' });
		draw(Dare, cases.dare!.boss!);
		expect(says('ui.dare.nobody')).toBe(true);
		act(() => useDare.setState({ from: '<b>{who}' }));
		expect(page.querySelector('h1 bdi')!.innerHTML).toBe('&lt;b&gt;{who}');
	});
	it('is put away on the way back', async () => {
		draw(Dare, cases.dare!.boss!);
		await press(button('ui.back'));
		expect(send.mock.calls).toEqual([[{ cmd: 'dare_drop' }]]);
		expect(go).toHaveBeenLastCalledWith('home');
	});
	it('says at the door why one was turned away', () => {
		draw(Home, cases.home!.first!);
		expect(page.querySelector('[role=alert]')).toBeNull();
		for (const refused of ['bad_code', 'old_code'] as const) {
			act(() => useDare.setState({ refused }));
			expect(says(`ui.dare.${refused}`)).toBe(true);
		}
	});
	it('costs nothing to walk out of, whatever the climb at home', async () => {
		const room = { ...ROOM, dare: true };
		const state = { ...cases.dare!.ruled!, phase: 'room', room, run: { ...cases.dare!.ruled!.run!, difficulty: 2, lives: 0 } } as CoreState;
		const fight = { room, resume() {} } as unknown as Fight;
		act(() => root.render(<Pause fight={fight} state={state} send={send} go={go} />));
		expect(['battle.retryLife', 'battle.giveUpLife', 'battle.lastLife'].some(says)).toBe(false);
		expect(page.textContent).toContain('2:14.06');
		await press(button('battle.giveUp'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'leave_room' });
		expect(go).toHaveBeenLastCalledWith('dare');
	});
});

describe('a challenge answered', () => {
	it('beaten, goes back with the new mark', async () => {
		const share = vi.fn((_: ShareData) => Promise.resolve());
		bring({ share });
		draw(Result, cases.result!.dareWon!);
		expect(says('ui.dare.won')).toBe(true);
		for (const figure of ['0:51.30', '0:58.42', '−7.12', '민지']) expect(page.textContent).toContain(figure);
		expect(page.querySelector<HTMLElement>('[data-main]')).toBe(button('ui.dare.back'));
		await press(button('ui.dare.back'));
		await press(button('ui.dare.send'));
		expect(share.mock.calls[0]![0].text).toContain('0:51.30');
	});
	it('beaten, can still be beaten by more', async () => {
		draw(Result, cases.result!.dareWon!);
		await press(button('ui.retry'));
		expect(send).toHaveBeenLastCalledWith({ cmd: 'retry', from: 'result' });
		expect(go).toHaveBeenLastCalledWith('battle');
	});
	it('leaves a hand waiting in the climb at home alone', () => {
		const { draft } = cases.draft!.hand!;
		const waiting = { ...cases.result!.dareWon!, draft, run: { ...cases.map!.climb!.run!, owed: true } };
		draw(Result, waiting);
		expect(says('ui.takeCard')).toBe(false);
		expect(settle('battle', waiting)).toBe('result');
		expect(settle('dare', { ...waiting, phase: 'idle', result: null })).toBe('dare');
	});
	it('missed, is tried again', async () => {
		draw(Result, cases.result!.dareLost!);
		expect(says('ui.dare.lost')).toBe(true);
		expect(page.textContent).toContain('+3.20');
		await press(page.querySelector<HTMLElement>('[data-main]')!);
		expect(send.mock.calls).toEqual([[{ cmd: 'retry', from: 'result' }]]);
		expect(go).toHaveBeenLastCalledWith('battle');
	});
	it('has no time to show for a fight lost, and calls a tie one', () => {
		draw(Result, cases.result!.dareFell!);
		expect(says('ui.dare.fell') && !page.textContent!.includes('0:33')).toBe(true);
		draw(Result, cases.result!.dareEven!);
		expect(says('ui.dare.even') && !says('ui.dare.lost')).toBe(true);
	});
	it('says points the other way round', () => {
		draw(Result, cases.result!.dareScore!);
		expect(page.textContent).toContain('+18,380');
		draw(Result, cases.result!.dareScoreLost!);
		expect(page.textContent).toContain('−324,100');
	});
	it('shows nothing of stars or spoils, and leads home with the link put away', async () => {
		draw(Result, cases.result!.dareWon!);
		expect(says('ui.star.won') || !!page.querySelector('[role=img][aria-label*="→"]')).toBe(false);
		await press(button('ui.home'));
		expect(send.mock.calls).toEqual([[{ cmd: 'leave_room', from: 'result' }], [{ cmd: 'dare_drop' }]]);
		expect(go).toHaveBeenLastCalledWith('home');
	});
});
