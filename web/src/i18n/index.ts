import { create } from 'zustand';
import { en as battleEn } from './battle.en';
import { ko as battleKo } from './battle.ko';
import { en as contentEn } from './content.en';
import { ko as contentKo } from './content.ko';
import { en as uiEn } from './ui.en';
import { ko as uiKo } from './ui.ko';

// content: names of cards, rooms, foes. ui: the menus. battle: the room.
export const ko: Record<string, string> = { ...contentKo, ...uiKo, ...battleKo };
export const en: Record<string, string> = { ...contentEn, ...uiEn, ...battleEn };

export type Lang = 'ko' | 'en';
type Vars = Record<string, string | number>;

const STORE = 'forcetris.lang';

function first(): Lang {
	const kept = globalThis.localStorage?.getItem(STORE);
	if (kept === 'ko' || kept === 'en') return kept;
	return globalThis.navigator?.language?.toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

export const useLang = create<{ lang: Lang; setLang: (lang: Lang) => void }>((set) => ({
	lang: first(),
	setLang: (lang) => {
		globalThis.localStorage?.setItem(STORE, lang);
		document.documentElement.lang = lang;
		set({ lang });
	},
}));

export function translate(lang: Lang, key: string, vars?: Vars): string {
	const text = (lang === 'ko' ? ko : en)[key] ?? en[key] ?? key;
	return vars ? text.replace(/\{(\w+)\}/g, (whole, name) => String(vars[name] ?? whole)) : text;
}

export function useT() {
	const lang = useLang((s) => s.lang);
	return (key: string, vars?: Vars) => translate(lang, key, vars);
}
