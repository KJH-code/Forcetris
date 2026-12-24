const names: Record<string, string> = {
	ArrowLeft: '←',
	ArrowRight: '→',
	ArrowUp: '↑',
	ArrowDown: '↓',
	Escape: 'Esc',
	Backquote: '`',
	Minus: '-',
	Equal: '=',
	BracketLeft: '[',
	BracketRight: ']',
	Backslash: '\\',
	Semicolon: ';',
	Quote: "'",
	Comma: ',',
	Period: '.',
	Slash: '/',
};

// A KeyboardEvent.code as it reads on the cap.
export function keyLabel(code: string): string {
	return (
		names[code] ??
		code
			.replace(/^Key|^Digit/, '')
			.replace(/^Numpad/, 'Num ')
			.replace(/^Control/, 'Ctrl')
			.replace(/^(Shift|Ctrl|Alt|Meta)(Left|Right)$/, (_, key, side) => `${side[0]} ${key}`)
	);
}
