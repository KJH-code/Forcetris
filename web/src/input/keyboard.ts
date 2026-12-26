import { ACTIONS, type Action, type Keys } from '../app/settings';
import { codeOf } from './codes';

export interface KeyboardHands {
	press(action: Action): void;
	// `all`: not one key lifted, but every one of them let go.
	release(action: Action, all: boolean): void;
}

const BUSY = 'input, textarea, select';

// The room's keyboard. It exists while the room is being played and lets go
// of everything the moment it is not.
export class Keyboard {
	private readonly held = new Map<string, Action>();

	constructor(
		private readonly keys: () => Keys,
		private readonly hands: KeyboardHands,
	) {
		window.addEventListener('keydown', this.down, true);
		window.addEventListener('keyup', this.up, true);
		window.addEventListener('blur', this.releaseAll);
		document.addEventListener('visibilitychange', this.releaseAll);
	}

	private down = (event: KeyboardEvent) => {
		if (event.target instanceof Element && event.target.matches(BUSY)) return;
		// Command and Windows chords belong to the browser. On a Mac the keys
		// let go during one are never reported, so nothing may stay held.
		if (event.metaKey) return this.releaseAll();
		const keys = this.keys();
		const code = codeOf(event);
		const action = ACTIONS.find((one) => keys[one].includes(code));
		if (!action) return;
		event.preventDefault(); // No scrolling on Space, no walking on Tab.
		if (event.repeat || this.held.has(code)) return;
		this.held.set(code, action);
		this.hands.press(action);
	};

	private up = (event: KeyboardEvent) => {
		const code = codeOf(event);
		const action = this.held.get(code);
		if (!action) return;
		event.preventDefault();
		this.held.delete(code);
		// Two keys can do one thing: it ends with the last of them.
		if (![...this.held.values()].includes(action)) this.hands.release(action, false);
	};

	releaseAll = () => {
		const actions = new Set(this.held.values());
		this.held.clear();
		for (const action of actions) this.hands.release(action, true);
	};

	destroy(): void {
		this.releaseAll();
		window.removeEventListener('keydown', this.down, true);
		window.removeEventListener('keyup', this.up, true);
		window.removeEventListener('blur', this.releaseAll);
		document.removeEventListener('visibilitychange', this.releaseAll);
	}
}
