import type { StageExtras } from '../battle/stagecraft';
import type { Stage, StageOptions } from '../stage/types';
import { Forge } from './forge';

// The same room as src/stage, with depth and light in it.
export async function createStage(host: HTMLElement, options: StageOptions, extras?: StageExtras): Promise<Stage> {
	const forge = new Forge(host, options, extras);
	try {
		await forge.warm();
	} catch (error) {
		forge.destroy();
		throw error;
	}
	return forge;
}
