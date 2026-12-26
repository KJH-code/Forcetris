// Which key it was, as KeyboardEvent.code says it. Some keyboards on a tablet
// leave that empty, and then it is worked out from the older names. With a
// Korean layout on, a letter may even come as the one printed beside it.
const OLD: Record<number, string> = {
	8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Control', 18: 'Alt', 20: 'CapsLock', 27: 'Escape', 32: 'Space',
	33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown',
	45: 'Insert', 46: 'Delete', 186: 'Semicolon', 187: 'Equal', 188: 'Comma', 189: 'Minus', 190: 'Period', 191: 'Slash',
	192: 'Backquote', 219: 'BracketLeft', 220: 'Backslash', 221: 'BracketRight', 222: 'Quote',
};
const LATIN = 'qwertyuiopasdfghjklzxcvbnmqwertop';
const HANGUL = 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡㅃㅉㄸㄲㅆㅒㅖ';
const NAMED = new Set(Object.values(OLD));

export function codeOf({ code, key, keyCode, location }: KeyboardEvent): string {
	if (code && code !== 'Unidentified') return code;
	const sided = (name: string) => (/^(Shift|Control|Alt)$/.test(name) ? `${name}${location === 2 ? 'Right' : 'Left'}` : name);
	if (keyCode >= 65 && keyCode <= 90) return `Key${String.fromCharCode(keyCode)}`;
	if (keyCode >= 48 && keyCode <= 57) return `Digit${keyCode - 48}`;
	if (keyCode >= 96 && keyCode <= 105) return `Numpad${keyCode - 96}`;
	if (OLD[keyCode]) return sided(OLD[keyCode]);
	if (key === ' ') return 'Space';
	if (NAMED.has(key)) return sided(key);
	const letter = key?.length === 1 ? (LATIN[HANGUL.indexOf(key)] ?? key) : '';
	if (/^[a-z]$/i.test(letter)) return `Key${letter.toUpperCase()}`;
	return /^\d$/.test(letter) ? `Digit${letter}` : '';
}
