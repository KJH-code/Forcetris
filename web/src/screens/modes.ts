import type { QuickMode } from '../core/types';
import { en } from '../i18n';

export const MODES: QuickMode[] = ['daily', 'sprint', 'endless', 'rising', 'dig', 'bunker', 'duel'];
// The daily is kept in the endless table, so it has no shelf of its own.
export const TABLES = MODES.filter((mode) => mode !== 'daily');

// The history file spells a mode the way the game did when it was played.
const SPELLINGS: Record<string, QuickMode | 'road'> = {
	blaze: 'sprint',
	timed: 'sprint',
	ignition: 'endless',
	free: 'endless',
	inferno: 'rising',
	arcade: 'rising',
	meltdown: 'dig',
	cheese_race: 'dig',
	cheese_survival: 'bunker',
	versus: 'duel',
	campaign: 'road',
	temper: 'road',
};

export function modeKey(mode: string): string | null {
	const key = `ui.mode.${SPELLINGS[mode] ?? mode}`;
	return key in en ? key : null;
}
