import { create } from 'zustand';

// A challenge as it travels: `#d=<code>.<name>` on the page's own address. All
// of it was written by somebody else, so nothing in it is taken as it comes.
const MARK = '#d=';
const CODE = /^[A-Za-z0-9_-]{1,300}$/;
export const LONGEST = 8; // Letters of a name.
const NAME = 'forcetris.name';

export interface Letter {
	code: string; // '' when it cannot be one.
	from: string;
}

// Whose challenge is on the table, and why the last one was turned away.
export const useDare = create<{ from: string; refused: '' | 'bad_code' | 'old_code' }>(() => ({ from: '', refused: '' }));

export const shorten = (name: string): string => [...name].slice(0, LONGEST).join('');

// Letters only: nothing that steers the text around it, and nothing that is
// not there to be seen.
export function tidy(name: string): string {
	const seen = name
		.normalize('NFC')
		.replace(/\s+/g, ' ')
		.replace(/[\p{C}\p{Zl}\p{Zp}\u115f\u1160\u2800\u3164\uffa0]/gu, '')
		.replace(/^[\p{M}\s]+/u, '');
	return shorten(seen).trim();
}

export function readDare(hash: string): Letter | null {
	if (!hash.startsWith(MARK)) return null;
	const [code = '', ...rest] = hash.slice(MARK.length).split('.');
	let from = '';
	try {
		from = tidy(decodeURIComponent(rest.join('.')));
	} catch {
		// Cut in the middle of a letter. The challenge is still good.
	}
	return { code: CODE.test(code) ? code : '', from };
}

export function linkTo(code: string, name: string): string {
	// What chat programs take for the end of an address is spelled out too.
	const from = encodeURIComponent(tidy(name)).replace(/[.!~*'()]/g, (one) => `%${one.charCodeAt(0).toString(16).toUpperCase()}`);
	return `${location.origin}${location.pathname}${MARK}${code}${from && `.${from}`}`;
}

export function ownName(): string {
	try {
		return tidy(localStorage.getItem(NAME) ?? '');
	} catch {
		return '';
	}
}
export function keepName(name: string): void {
	try {
		localStorage.setItem(NAME, tidy(name));
	} catch {
		// Asked again next time.
	}
}

// Out of the game by whichever way this browser has. It never throws.
export async function handOn(text: string): Promise<'sent' | 'cancelled' | 'copied' | 'stuck'> {
	if (typeof navigator.share === 'function') {
		try {
			await navigator.share({ text });
			return 'sent';
		} catch (error) {
			if ((error as Error | undefined)?.name === 'AbortError') return 'cancelled';
		}
	}
	try {
		await navigator.clipboard.writeText(text);
		return 'copied';
	} catch {
		return 'stuck';
	}
}
