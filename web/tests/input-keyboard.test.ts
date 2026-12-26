import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_KEYS } from '../src/app/settings';
import { codeOf } from '../src/input/codes';
import { Keyboard } from '../src/input/keyboard';

let said: string[];
let board: Keyboard;
beforeEach(() => {
	said = [];
	board = new Keyboard(() => DEFAULT_KEYS, {
		press: (action) => said.push(`+${action}`),
		release: (action) => said.push(`-${action}`),
	});
});
afterEach(() => board.destroy());

function key(type: 'keydown' | 'keyup', code: string, more: KeyboardEventInit = {}) {
	const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...more });
	document.body.dispatchEvent(event);
	return event;
}

describe('the keyboard', () => {
	it('says each press once, however long it is held', () => {
		key('keydown', 'ArrowLeft');
		key('keydown', 'ArrowLeft', { repeat: true });
		key('keydown', 'ArrowLeft');
		key('keyup', 'ArrowLeft');
		expect(said).toEqual(['+left', '-left']);
	});
	it('lets everything go with the window', () => {
		key('keydown', 'ArrowLeft');
		key('keydown', 'ArrowDown');
		window.dispatchEvent(new Event('blur'));
		expect(said.slice(2).sort()).toEqual(['-left', '-soft']);
		key('keyup', 'ArrowLeft'); // Comes late, and changes nothing.
		expect(said).toHaveLength(4);
	});
	it('says whether one key was lifted or all of them went', () => {
		const all: boolean[] = [];
		const other = new Keyboard(() => DEFAULT_KEYS, { press: () => {}, release: (_, every) => all.push(every) });
		key('keydown', 'ArrowLeft');
		key('keydown', 'ArrowRight');
		key('keyup', 'ArrowRight');
		window.dispatchEvent(new Event('blur'));
		expect(all).toEqual([false, true]);
		other.destroy();
	});
	it('lets go when it is put away', () => {
		key('keydown', 'ArrowRight');
		board.destroy();
		key('keydown', 'ArrowLeft');
		expect(said).toEqual(['+right', '-right']);
	});
	it('ends an action with the last of its keys', () => {
		key('keydown', 'ArrowUp');
		key('keydown', 'KeyX');
		key('keyup', 'ArrowUp');
		expect(said).toEqual(['+cw', '+cw']);
		key('keyup', 'KeyX');
		expect(said.at(-1)).toBe('-cw');
	});
	it('keeps the browser off the game keys and no others', () => {
		for (const code of ['Space', 'Tab', 'ArrowDown']) expect(key('keydown', code).defaultPrevented, code).toBe(true);
		expect(key('keydown', 'F5').defaultPrevented).toBe(false);
	});
	it('leaves a browser shortcut alone, and nothing stuck behind it', () => {
		key('keydown', 'ArrowLeft');
		expect(key('keydown', 'KeyR', { metaKey: true }).defaultPrevented).toBe(false);
		expect(said).toEqual(['+left', '-left']);
	});
});

describe('a keyboard that does not say which key it was', () => {
	const read = (init: KeyboardEventInit) => codeOf(new KeyboardEvent('keydown', init));
	it('is believed where it does', () => {
		expect(read({ code: 'KeyZ', key: 'a', keyCode: 65 })).toBe('KeyZ');
	});
	it('is read by the old number, or by what the key would write', () => {
		for (const [init, code] of [
			[{ keyCode: 32, key: ' ' }, 'Space'], [{ keyCode: 37 }, 'ArrowLeft'], [{ keyCode: 90 }, 'KeyZ'], [{ keyCode: 49 }, 'Digit1'],
			[{ keyCode: 16, location: 1 }, 'ShiftLeft'], [{ keyCode: 16, location: 2 }, 'ShiftRight'], [{ keyCode: 27 }, 'Escape'],
			[{ code: 'Unidentified', key: 'ArrowUp' }, 'ArrowUp'], [{ key: 'Shift' }, 'ShiftLeft'], [{ key: 'X' }, 'KeyX'], [{ key: ' ' }, 'Space'],
			[{ key: 'ㅋ', keyCode: 229 }, 'KeyZ'], [{ key: 'ㅊ', keyCode: 229 }, 'KeyC'], [{ key: 'ㅁ' }, 'KeyA'], [{ key: 'ㄲ' }, 'KeyR'],
			[{ key: 'Unidentified', keyCode: 229 }, ''], [{ key: 'Process', keyCode: 229 }, ''], [{}, ''],
		] as [KeyboardEventInit, string][]) expect(read(init), JSON.stringify(init)).toBe(code);
	});
	it('knows every key the game starts with', () => {
		const old: Record<string, KeyboardEventInit> = { Space: { key: ' ' }, ShiftLeft: { key: 'Shift' }, ControlLeft: { key: 'Control' } };
		for (const code of Object.values(DEFAULT_KEYS).flat()) expect(read(old[code] ?? { key: code.replace(/^Key/, '') })).toBe(code);
	});
	it('presses and lets go all the same', () => {
		key('keydown', '', { key: 'ArrowLeft', keyCode: 37 });
		key('keydown', '', { key: ' ', keyCode: 32 });
		key('keyup', '', { key: 'ArrowLeft', keyCode: 37 });
		expect(said).toEqual(['+left', '+hard', '-left']);
	});
});
