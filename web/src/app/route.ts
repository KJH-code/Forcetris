import type { CoreState, Place } from '../core/types';
import { onward, type ScreenName } from '../screens/types';
import type { Scene } from '../stage/types';

// The state has the last word on what can be on the screen; a wish only
// chooses between the things it allows.
export function settle(want: ScreenName, state: CoreState): ScreenName {
	// Settings can be opened over a paused room, and lead back to it.
	if (state.phase === 'room') return want === 'settings' ? want : 'battle';
	if (state.result) return 'result';
	switch (want) {
		case 'battle':
		case 'result':
		case 'draft':
		case 'forge':
		case 'event':
		case 'map':
			return state.run ? onward(state) : want === 'map' ? 'map' : 'home';
		default:
			return want;
	}
}

// Whose walls a screen is in: the climb's on every screen of a climb, the
// plain forge's everywhere else.
export function placeOf(screen: ScreenName, { run, room, result }: CoreState): Place {
	if (screen === 'battle') return room?.place ?? 0;
	if (screen === 'result') return result?.mode === 'road' ? (run?.place ?? room?.place ?? 0) : 0;
	return screen === 'map' || screen === 'draft' || screen === 'forge' || screen === 'event' ? (run?.place ?? 0) : 0;
}

export function sceneOf(screen: ScreenName): Scene {
	if (screen === 'home' || screen === 'map' || screen === 'battle') return screen;
	return 'plate';
}
