import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lend, useGame } from '../src/app/game';
import { cases } from '../src/labs/fixtures';
import * as screens from '../src/screens';
import type { Exhibit, Sitter, Stage } from '../src/stage/types';
import { bakeNoise } from '../src/stage3d/glsl';
import { Prop } from '../src/stage3d/props';
import { relief, scale } from '../src/stage3d/skin';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('what a menu is made of beside the 3D stage', () => {
	const { data, width } = bakeNoise(64).image;
	const grain = { data: data as Uint8Array, size: width };

	it('is grey, so that a plate keeps its own colour', () => {
		for (const paint of [relief, scale]) {
			const tile = paint(grain, 64);
			let sum = 0;
			for (let i = 0; i < tile.length; i += 4) {
				expect(tile[i]).toBe(tile[i + 1]);
				expect(tile[i]).toBe(tile[i + 2]);
				expect(tile[i + 3]).toBe(255);
				sum += tile[i]!;
			}
			// Laid on with `overlay`: 128 would change nothing.
			expect(sum / 64 ** 2).toBeGreaterThan(96);
			expect(sum / 64 ** 2).toBeLessThan(160);
		}
	});
	it('goes on where it begins again', () => {
		const n = 128;
		for (const paint of [relief, scale]) {
			const tile = paint(grain, n);
			const step = (a: (i: number) => number, b: (i: number) => number) => Array.from({ length: n }, (_, i) => Math.abs(tile[a(i) * 4]! - tile[b(i) * 4]!)).reduce((x, y) => x + y) / n;
			const inside = step((i) => i * n + 40, (i) => i * n + 41);
			expect(step((i) => i * n + n - 1, (i) => i * n)).toBeLessThan(inside * 2.5 + 2);
			expect(step((i) => (n - 1) * n + i, (i) => i)).toBeLessThan(inside * 2.5 + 2);
		}
	});
});

describe('what stands in a room with nobody in it', () => {
	const ids = ['scrap_dealer', 'tithe', 'stray_spark', 'quench_trough'] as const;
	const hottest = (prop: Prop) => {
		let most = 0;
		prop.group.traverse((o) => {
			const glow = o instanceof THREE.Mesh && o.geometry.attributes.aSurf;
			if (glow) for (let i = 0; i < glow.count; i++) most = Math.max(most, glow.getZ(i));
		});
		return most;
	};
	beforeEach(() => {
		const pen = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never);
	});
	afterEach(() => void vi.restoreAllMocks());

	it.each(ids)('%s stands on the ground, inside the picture', (id) => {
		const prop = new Prop(id, false);
		for (let i = 0; i < 40; i++) prop.step(0.1);
		const solid = new THREE.Group();
		for (const o of [...prop.group.children]) if (o instanceof THREE.Mesh) solid.add(o);
		solid.position.copy(prop.group.position);
		const { min, max } = new THREE.Box3().setFromObject(solid);
		for (const v of [...min.toArray(), ...max.toArray()]) expect(Number.isFinite(v)).toBe(true);
		expect(min.y).toBeGreaterThan(-0.4);
		expect(max.y).toBeLessThan(11.6);
		expect(max.x - min.x).toBeLessThan(prop.wide + 2.6);
		prop.dispose();
	});
	it.each(ids)('%s goes out once it is spent', (id) => {
		const [lit, spent] = [new Prop(id, false), new Prop(id, true)];
		expect(hottest(lit)).toBeGreaterThan(0.5);
		expect(hottest(spent)).toBe(0);
		expect(lit.lamp(new THREE.Vector3())).toBeGreaterThan(0);
		expect(spent.lamp(new THREE.Vector3())).toBe(0);
		lit.dispose();
		spent.dispose();
	});
});

describe('who paints the pictures on a menu', () => {
	let root: Root;
	let page: HTMLElement;
	const nothing = () => {};
	const leave = vi.fn();
	const portrait = vi.fn((_canvas: HTMLCanvasElement, _who: Sitter | Exhibit) => leave);
	const down = vi.fn();
	const sign = vi.fn(() => down);
	const deep = { portrait, sign } as unknown as Stage;
	const flat = {} as Stage;

	beforeEach(() => {
		vi.stubGlobal('matchMedia', undefined);
		for (const mock of [leave, portrait, down, sign]) mock.mockClear();
		page = document.body.appendChild(document.createElement('div'));
		root = createRoot(page);
	});
	afterEach(() => {
		act(() => root.unmount());
		page.remove();
		act(() => lend(flat, '2d'));
		vi.unstubAllGlobals();
	});
	const show = (Part: typeof screens.Result, screen: 'result' | 'event' | 'home' | 'map', name: string) =>
		act(() => root.render(<Part state={cases[screen]![name]!} send={nothing} go={nothing} />));

	it('is the page itself beside the flat stage', () => {
		act(() => lend(flat, '2d'));
		show(screens.Result, 'result', 'lost');
		expect(page.querySelector('canvas')).toBeNull();
		expect(page.querySelector('svg')).not.toBeNull();
		show(screens.Event, 'event', 'dealer');
		expect(page.querySelector('canvas')).toBeNull();
		expect(portrait).not.toHaveBeenCalled();
		expect(document.documentElement.dataset.view).toBe('2d');
	});
	it('is the 3D stage where there is one, until the picture is gone', () => {
		act(() => lend(deep, '3d'));
		expect(document.documentElement.dataset.view).toBe('3d');
		show(screens.Result, 'result', 'lost');
		expect(portrait).toHaveBeenCalledTimes(1);
		expect(portrait.mock.calls[0]![0]).toBe(page.querySelector('canvas'));
		expect(portrait.mock.calls[0]![1]).toMatchObject({ gloat: true });
		// Nothing about whoever sits there has changed.
		show(screens.Result, 'result', 'lost');
		expect(portrait).toHaveBeenCalledTimes(1);
		show(screens.Event, 'event', 'done');
		expect(leave).toHaveBeenCalledTimes(1);
		expect(portrait.mock.lastCall![1]).toEqual({ prop: 'scrap_dealer', spent: true });
	});
	it('is asked again when one stage takes the place of another', () => {
		act(() => lend(deep, '3d'));
		show(screens.Event, 'event', 'spark');
		act(() => lend({ ...deep } as Stage, '3d'));
		expect(leave).toHaveBeenCalledTimes(1);
		expect(portrait).toHaveBeenCalledTimes(2);
		act(() => lend(flat, '2d'));
		expect(leave).toHaveBeenCalledTimes(2);
		expect(page.querySelector('canvas')).toBeNull();
		expect(useGame.getState().deep).toBe(false);
	});
	it('hangs the name over the door, and keeps it there to be read out', () => {
		act(() => lend(deep, '3d'));
		show(screens.Home, 'home', Object.keys(cases.home!)[0]!);
		const name = page.querySelector('h1')!;
		expect(sign).toHaveBeenCalledTimes(1);
		expect((sign.mock.calls as unknown as [Element][])[0]![0]).toBe(name);
		expect(name.getAttribute('aria-label')).toBe('FORCETRIS');
		act(() => root.render(null));
		expect(down).toHaveBeenCalledTimes(1);
	});
});
