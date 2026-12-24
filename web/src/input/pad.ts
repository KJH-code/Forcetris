import { Touch, type TouchHands } from './touch';

// A button marked data-through is one for the mouse; to a finger it is glass,
// and says what a tap on it means with data-tap.
const BUTTON = 'button:not([data-through])';

// Hangs a Touch on an element. A press that starts on a button is the
// button's; everything else is the game's, wherever on the screen it lands.
export function listen(root: HTMLElement, hands: TouchHands): { touch: Touch; off(): void } {
	const touch = new Touch(hands);
	const mine = (event: PointerEvent) => event.pointerType !== 'mouse';
	const down = (event: PointerEvent) => {
		if (!mine(event) || (event.target as Element).closest(BUTTON)) return;
		event.preventDefault();
		touch.down(event.pointerId, event.clientX, event.clientY, event.timeStamp);
	};
	const move = (event: PointerEvent) => {
		if (mine(event)) touch.move(event.pointerId, event.clientX, event.clientY, event.timeStamp);
	};
	const up = (event: PointerEvent) => {
		if (mine(event)) touch.up(event.pointerId, event.clientX, event.clientY, event.timeStamp);
	};
	const cancel = (event: PointerEvent) => touch.cancel(event.pointerId);
	// Safari pinches and pulls the page whatever touch-action says.
	const stop = (event: Event) => {
		if (event.cancelable && !(event.target as Element).closest?.(BUTTON)) event.preventDefault();
	};
	const drop = () => touch.releaseAll();
	const quiet = { passive: false } as const;
	root.addEventListener('pointerdown', down);
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
	window.addEventListener('pointercancel', cancel);
	root.addEventListener('touchstart', stop, quiet);
	root.addEventListener('touchmove', stop, quiet);
	root.addEventListener('gesturestart', stop, quiet);
	root.addEventListener('contextmenu', stop);
	window.addEventListener('blur', drop);
	return {
		touch,
		off() {
			touch.releaseAll();
			root.removeEventListener('pointerdown', down);
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', cancel);
			root.removeEventListener('touchstart', stop);
			root.removeEventListener('touchmove', stop);
			root.removeEventListener('gesturestart', stop);
			root.removeEventListener('contextmenu', stop);
			window.removeEventListener('blur', drop);
		},
	};
}
