import type { StageExtras } from '../battle/stagecraft';
import type { Stage, StageOptions } from '../stage/types';
import { Forge } from './forge';
import { skin } from './skin';

// The same room as src/stage, with depth and light in it.
export async function createStage(host: HTMLElement, options: StageOptions, extras?: StageExtras): Promise<Stage> {
	const forge = new Forge(host, options, extras);
	try {
		await Promise.all([forge.warm(), skin(forge.grain)]);
	} catch (error) {
		forge.destroy();
		throw error;
	}
	return forge;
}
