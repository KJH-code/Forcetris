import { useSyncExternalStore } from 'react';
import { codeOf } from './codes';

// Whether there may be a keyboard to bind. A page is never told about one, so
// it is taken for granted wherever there is a mouse or the size of a tablet,
// and on a phone from the first key that is pressed.
const LIKELY = '(pointer: fine), (min-width: 600px) and (min-height: 480px)';
const query = () => globalThis.matchMedia?.(LIKELY);

let pressed = false;
const told = new Set<() => void>();

function onKey(event: KeyboardEvent) {
	// What is typed on the glass is no keyboard, and goes nowhere but in a field.
	if (event.isComposing || !codeOf(event) || (event.target instanceof Element && event.target.matches('input, textarea, select'))) return;
	window.removeEventListener('keydown', onKey, true);
	pressed = true;
	for (const tell of told) tell();
}
globalThis.window?.addEventListener('keydown', onKey, true);

export const hasPressed = () => pressed;

export function useKeyboard(): boolean {
	return useSyncExternalStore(
		(changed) => {
			const media = query();
			media?.addEventListener('change', changed);
			told.add(changed);
			return () => {
				media?.removeEventListener('change', changed);
				told.delete(changed);
			};
		},
		() => pressed || (query()?.matches ?? false),
	);
}
