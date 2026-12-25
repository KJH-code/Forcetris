import { beforeEach, describe, expect, it, vi } from 'vitest';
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
