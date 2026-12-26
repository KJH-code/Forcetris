import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clean, DEFAULT_KEYS, defaults, PRESETS, presetOf, rebind } from '../src/app/settings';

describe('settings', () => {
	beforeEach(() => {
		localStorage.clear();
		vi.resetModules();
	});

	it('makes a playable set out of anything', () => {
		for (const junk of [null, undefined, 7, 'x', [], {}, { handling: null, keys: 3 }, { keys: { left: 'KeyA' } }])
			expect(clean(junk)).toEqual(defaults());
	});
	it('judges each value alone and holds it to its limits', () => {
		const got = clean({ handling: { das: 9999, arr: -5, sdf: NaN, dcd: '4' }, sound: -1, music: 33.4, ghost: 'no', shake: 0 });
		expect(got.handling).toEqual({ das: 500, arr: 0, dcd: 0, sdf: 20, are: 0 });
		expect([got.sound, got.music, got.ghost, got.shake]).toEqual([0, 33, true, 0]);
	});
	it('refuses bindings that clash or leave an action without a key', () => {
		expect(clean({ keys: { ...DEFAULT_KEYS, left: ['Space'] } }).keys).toEqual(DEFAULT_KEYS);
		expect(clean({ keys: { ...DEFAULT_KEYS, left: [] } }).keys).toEqual(DEFAULT_KEYS);
		expect(clean({ keys: { ...DEFAULT_KEYS, left: ['KeyJ'] } }).keys.left).toEqual(['KeyJ']);
	});
	it('loads past broken storage', async () => {
		localStorage.setItem('forcetris.settings', '{"sound": 1');
		const { useSettings } = await import('../src/app/settings');
		expect(useSettings.getState().sound).toBe(80);
	});
	it('keeps a change for next time', async () => {
		const first = await import('../src/app/settings');
		first.useSettings.getState().set({ sound: 15, handling: PRESETS.fast });
		vi.resetModules();
		const { useSettings } = await import('../src/app/settings');
		expect(useSettings.getState().sound).toBe(15);
		expect(presetOf(useSettings.getState().handling)).toBe('fast');
	});
	it('moves an old preset to its new numbers, once', async () => {
		const read = async (raw: object) => {
			vi.resetModules();
			localStorage.setItem('forcetris.settings', JSON.stringify(raw));
			return (await import('../src/app/settings')).useSettings.getState();
		};
		const old = { das: 90, arr: 0, dcd: 0, sdf: 40, are: 0 };
		const settings = await read({ handling: old });
		expect(settings.handling).toEqual(PRESETS.instant);
		// The same numbers typed in since are somebody's own.
		settings.set({ handling: old });
		const kept = JSON.parse(localStorage.getItem('forcetris.settings')!);
		expect((await read(kept)).handling).toEqual(old);
		expect((await read({ handling: { ...old, das: 95 } })).handling.das).toBe(95);
	});
	it('names a hand only when it is exactly a preset', () => {
		expect(presetOf({ ...PRESETS.normal, das: 141 })).toBeNull();
	});
	it('swaps a key that was taken, and never strands an action', () => {
		const swapped = rebind(DEFAULT_KEYS, 'left', 0, 'ArrowRight')!;
		expect([swapped.left, swapped.right]).toEqual([['ArrowRight'], ['ArrowLeft']]);
		expect(rebind(DEFAULT_KEYS, 'left', 1, 'Space')).toBeNull();
		expect(rebind(DEFAULT_KEYS, 'left', 1, 'KeyC')).toMatchObject({ left: ['ArrowLeft', 'KeyC'], hold: ['ShiftLeft'] });
		expect(rebind(DEFAULT_KEYS, 'cw', 0, 'KeyX')!.cw).toEqual(['KeyX', 'ArrowUp']);
		expect(DEFAULT_KEYS.left).toEqual(['ArrowLeft']);
	});
});

describe('the keys to bind', () => {
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	let away = () => {};
	afterEach(() => {
		away();
		vi.unstubAllGlobals();
	});
	// A device of its own each time: once a key has been pressed, it has been.
	async function open(likely: boolean) {
		localStorage.clear();
		vi.resetModules();
		vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-height') && likely, addEventListener() {}, removeEventListener() {} }));
		const [{ act }, { createRoot }, { Settings }, { cases }, { useSettings }] = await Promise.all([
			import('react'), import('react-dom/client'), import('../src/screens'), import('../src/labs/fixtures'), import('../src/app/settings'),
		]);
		const page = document.body.appendChild(document.createElement('div'));
		const root = createRoot(page);
		away = () => (act(() => root.unmount()), page.remove(), void (away = () => {}));
		act(() => root.render(<Settings state={cases.settings!.all!} send={() => {}} go={() => {}} />));
		const cap = (name: RegExp) => [...page.querySelectorAll<HTMLElement>('button')].find((one) => name.test(one.getAttribute('aria-label') ?? ''));
		const press = (init: KeyboardEventInit, on: EventTarget = document.body) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));
		return { act, page, cap, press, useSettings };
	}
	const HOLD = /^(\uD640\uB4DC|Hold) 2/;

	it('are there on a tablet from the start', async () => {
		expect((await open(true)).cap(HOLD)).toBeDefined();
	});
	it('turn up on a phone with the first key, and not for what is typed on the glass', async () => {
		const { page, cap, press } = await open(false);
		expect(cap(HOLD)).toBeUndefined();
		press({ key: 'Unidentified', keyCode: 229 });
		const field = page.appendChild(document.createElement('input'));
		press({ key: 'a', code: 'KeyA' }, field);
		expect(cap(HOLD)).toBeUndefined();
		press({ key: 'q', code: 'KeyQ' });
		expect(cap(HOLD)).toBeDefined();
	});
	it('take a key from a keyboard that says little', async () => {
		const { act, cap, press, useSettings } = await open(true);
		act(() => cap(HOLD)!.click());
		press({ key: '\u3142', keyCode: 229 });
		expect(useSettings.getState().keys.hold).toEqual(['ShiftLeft', 'KeyQ']);
	});
});
