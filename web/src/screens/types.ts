import type { Command, CoreState } from '../core/types';

export type ScreenName =
	| 'home' | 'map' | 'battle' | 'draft' | 'forge' | 'event' | 'result'
	| 'anvil' | 'quick' | 'settings' | 'records' | 'dare';

export interface ScreenProps {
	state: CoreState;
	send(command: Command): void;
	go(screen: ScreenName): void;
}

// Where a climb stands: a hand on the table comes before the stop it was
// dealt in, and both come before the road.
export function onward(state: CoreState): ScreenName {
	return state.draft ? 'draft' : (state.visit?.kind ?? 'map');
}
