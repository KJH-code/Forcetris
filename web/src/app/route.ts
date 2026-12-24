import type { CoreState } from '../core/types';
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

export function sceneOf(screen: ScreenName): Scene {
	if (screen === 'home' || screen === 'map' || screen === 'battle') return screen;
	return 'plate';
}
