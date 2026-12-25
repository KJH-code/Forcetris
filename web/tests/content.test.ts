import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type DeviceId, INTENTS, type NodeKind, type RuleId, type WeaponId } from '../src/core/types';
import { casting, drawn } from '../src/foes/cast';
import { FoeArt, type FoePose } from '../src/foes/FoeArt';
import { en } from '../src/i18n/content.en';
import { ko } from '../src/i18n/content.ko';
import { Icon, iconNames } from '../src/icons/Icon';
import { en as every, ko as everyKo } from '../src/i18n';
import { tagged, TAGS, tagsOf, tally } from '../src/ui/tags';

// The ids live in the C++ tables and nowhere else, so read them there: a card
// added to the core without a name here has to fail, not ship nameless.
const cpp = (file: string) => readFileSync(`../cpp/src/${file}`, 'utf8');
const between = (text: string, from: string, to: string) => {
	const start = text.indexOf(from);
	expect(start, from).toBeGreaterThan(-1);
	return text.slice(start, text.indexOf(to, start));
};
const ids = (text: string) => [...text.matchAll(/^\t\t\{"(\w+)",/gm)].map((found) => found[1]!);

const temper = cpp('temper.cpp');
const cards = ids(between(temper, '& pool ()', 'return all;'));
const curses = ids(between(temper, '& curses ()', 'return laid;'));
const HUNT = [
	'first_blood', 'executioner', 'riposte', 'breaker', 'long_stun',
	'overkill', 'spark_rain', 'heat_drain', 'last_stand', 'four_hammer',
];
const held = [...new Set([...cards, ...HUNT, ...curses])];
const anvil = ids(between(cpp('campaign.cpp'), '& anvil ()', 'return forge;'));
const stages = cpp('stages.cpp').split('s = Stage{};').slice(1).map((recipe) => ({
	id: /s\.id = "(\w+)"/.exec(recipe)![1]!,
	mode: Number(/s\.mode = (\d)/.exec(recipe)![1]),
	watch: /s\.survive_seconds/.test(recipe),
}));
const fights = stages.filter(({ mode, watch }) => mode !== 3 && !watch).map(({ id }) => id);

const KINDS: NodeKind[] = ['battle', 'boss', 'forge', 'event', 'miniboss', 'elite', 'rush', 'bomb', 'vault'];
const RULES: RuleId[] = ['spin', 'quad', 'combo', 'tide', 'glass', 'brittle', 'bellows', 'nohold', 'dark', 'heavy'];
const WEAPONS: WeaponId[] = ['hammer', 'awl', 'chain', 'torch'];
const DEVICES: DeviceId[] = ['lightning', 'crucible', 'heart'];

const says = (keys: string[]) => {
	for (const key of keys) {
		expect(ko[key], `ko ${key}`).toBeTruthy();
		expect(en[key], `en ${key}`).toBeTruthy();
	}
};

afterEach(() => vi.restoreAllMocks());

describe('content', () => {
	it('reads the tables it is checking against', () => {
		expect([cards.length, curses.length, stages.length, anvil.length]).toEqual([40, 6, 51, 10]);
	});
	it('has the same keys in both languages', () => {
		expect(Object.keys(ko).sort()).toEqual(Object.keys(en).sort());
	});
	it('names and explains every card, curse and upgrade', () => {
		says(held.flatMap((id) => [`card.${id}.name`, `card.${id}.text`]));
		says(anvil.flatMap((id) => [`anvil.${id}.name`, `anvil.${id}.text`]));
	});
	it('names every room, its foe and its trick', () => {
		says(stages.flatMap(({ id }) => [`stage.${id}.name`, `foe.${id}.name`, `foe.${id}.tip`]));
	});
	it('names everything the contract can hand over', () => {
		says(INTENTS.flatMap((id) => [`intent.${id}.name`, `intent.${id}.text`]));
		says(KINDS.map((id) => `node.${id}`));
		says(RULES.flatMap((id) => [`rule.${id}.name`, `rule.${id}.text`]));
		says(WEAPONS.flatMap((id) => [`weapon.${id}.name`, `weapon.${id}.text`]));
		says(DEVICES.map((id) => `device.${id}`));
		says(['node.rush.tip', 'node.bomb.tip', 'stage.vault.name', 'foe.vault.name', 'foe.vault.tip']);
		says(['fight', 'dig', 'survive', 'score', 'duel', 'endless', 'lines'].map((id) => `goal.${id}`));
		says(['fuel', 'flow', 'risk', 'rule', 'chaos', 'ward', 'style', 'hunt'].map((id) => `family.${id}`));
		says(['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'U', 'X'].map((id) => `rank.${id}`));
		says(['scrap_dealer', 'tithe', 'stray_spark', 'quench_trough'].flatMap((id) =>
			['name', 'text', 'deed'].map((part) => `event.${id}.${part}`)));
		says(['trait.proud', 'oil.hot', 'oil.frost', 'difficulty.0', 'difficulty.1', 'difficulty.2'].flatMap((id) =>
			[`${id}.name`, `${id}.text`]));
		says(['c1', 'c2', 'c3'].map((id) => `chapter.${id}.name`));
	});
	it('keeps every card to one short line', () => {
		for (const id of held) {
			expect(ko[`card.${id}.text`]!.length, `ko ${id}`).toBeLessThanOrEqual(24);
			expect(en[`card.${id}.text`]!.length, `en ${id}`).toBeLessThanOrEqual(40);
		}
	});
	it('keeps every rule and weapon to one short line', () => {
		for (const id of [...RULES.map((one) => `rule.${one}`), ...WEAPONS.map((one) => `weapon.${one}`)]) {
			expect(ko[`${id}.text`]!.length, `ko ${id}`).toBeLessThanOrEqual(26);
			expect(en[`${id}.text`]!.length, `en ${id}`).toBeLessThanOrEqual(40);
		}
	});
	it('calls no two cards by one name', () => {
		for (const words of [ko, en]) expect(new Set(held.map((id) => words[`card.${id}.name`])).size).toBe(held.length);
	});
	it('has no word for the gauge but its own', () => {
		for (const [key, text] of Object.entries(everyKo)) expect(text, key).not.toContain('열기');
		for (const [key, text] of Object.entries(every)) expect(text, key).not.toMatch(/\bFlow\b/);
	});
	it('tags every card there is, no curse, and nothing else', () => {
		expect(Object.keys(tagged).sort()).toEqual(held.filter((id) => !curses.includes(id)).sort());
		for (const id of Object.keys(tagged)) {
			expect(tagsOf(id).length, id).toBeGreaterThan(0);
			expect(TAGS, id).toEqual(expect.arrayContaining(tagsOf(id)));
			expect(new Set(tagsOf(id)).size, id).toBe(tagsOf(id).length);
		}
		expect([...curses, 'no_such', 'constructor', ''].flatMap(tagsOf)).toEqual([]);
		says([...TAGS.map((tag) => `tag.${tag}.name`), 'tag.burn.text', 'tag.crack.text']);
	});
	it('counts a build by tag, copies and all', () => {
		expect(tally([])).toEqual({ burn: 0, crack: 0, drive: 0, break: 0, guard: 0, hit: 0, rule: 0 });
		expect(tally(['white_heat', 'downstacker', 'downstacker', 'breaker', 'ring_walls'])).toMatchObject({ burn: 3, drive: 1, crack: 1, break: 1, rule: 0 });
	});
});

describe('icons', () => {
	const names = [
		...held, ...anvil, ...INTENTS, ...TAGS, 'blaze',
		...KINDS, ...RULES.map((id) => `rule.${id}`), ...DEVICES, ...WEAPONS, 'dare', 'card', 'oil', 'fight', 'dig', 'survive',
		'ember', 'slag', 'life', 'star', 'hot', 'frost',
		'sprint', 'endless', 'rising', 'dig', 'bunker', 'duel', 'daily',
		'scrap_dealer', 'tithe', 'stray_spark', 'quench_trough',
		'back', 'close', 'settings', 'records', 'play', 'pause', 'retry', 'home', 'sound', 'music',
		'touch', 'keyboard', 'lock', 'check', 'plus', 'minus', 'arrow-right', 'arrow-left', 'arrow-up',
		'arrow-down', 'rotate-cw', 'rotate-ccw', 'flip', 'hold', 'drop', 'target', 'share', 'globe',
		'trophy', 'skull', 'shield', 'bolt', 'clock',
	];
	it('draws every name in the contract', () => {
		expect(names.filter((name) => !iconNames.includes(name))).toEqual([]);
	});
	it('never draws two cards alike', () => {
		const drawings = held.map((name) =>
			renderToStaticMarkup(createElement(Icon, { name })).replace(/(id|mask)="[^"]*"/g, ''));
		expect(new Set(drawings).size).toBe(held.length);
	});
	it('warns once about a name nobody drew, and still draws something', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		for (const name of ['no_such', 'no_such', 'constructor', '']) {
			expect(renderToStaticMarkup(createElement(Icon, { name }))).toContain('<path');
		}
		expect(warn).toHaveBeenCalledTimes(3);
	});
});

describe('foes', () => {
	const poses: FoePose[] = ['idle', 'windup', 'attack', 'hit', 'stunned', 'down'];
	const art = (foe: string, pose: FoePose, heat: number, hurt: number, phase?: number, index?: number) =>
		renderToStaticMarkup(createElement(FoeArt, { foe, pose, heat, hurt, phase, index }));

	it('has somebody standing in every fight', () => {
		expect(fights.length).toBe(46);
		expect(fights.filter((id) => !drawn(id))).toEqual([]);
	});
	it('gives every one of them its own body', () => {
		expect(new Set(fights.map((id) => casting(id).draw)).size).toBe(fights.length);
	});
	it('draws every pose at the ends of its range and past them', () => {
		for (const foe of [...fights, 'c1s3', 'nobody', 'constructor']) {
			for (const pose of poses) {
				for (const n of [0, 1, -3, 7, NaN]) {
					expect(art(foe, pose, n, n, 9, 7), `${foe} ${pose} ${n}`).not.toMatch(/NaN|undefined/);
				}
			}
		}
	});
	it('comes apart as it is hurt, and breaks its shell by phase', () => {
		const breaks = (hurt: number) => new Set(art('c1s2', 'idle', 0, hurt).match(/calc\(var\(--w\d\)/g)).size;
		expect([0, 0.5, 1].map(breaks)).toEqual([0, 3, 5]);
		for (const boss of ['c1s8', 'c1b2', 'c1b3', 'c2s8', 'c2b2', 'c2b3', 'c3s9', 'c3b2', 'c3b3']) {
			const body = (phase: number) => art(boss, 'idle', 0, 0, phase).replace(/style="--heat[^"]*"/, '');
			expect(new Set([0, 1, 2].map(body)).size, boss).toBe(3);
		}
	});
	it('takes its colours from the tokens', () => {
		for (const dir of ['src/foes', 'src/icons']) {
			for (const file of readdirSync(dir)) {
				expect(readFileSync(`${dir}/${file}`, 'utf8'), file).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
			}
		}
	});
});
