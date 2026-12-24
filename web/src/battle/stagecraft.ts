import type { Stage, StageOptions } from '../stage/types';

// Everything the page assumes about how a stage looks, kept with the stage
// it is true of. The rest of the page knows only the Stage interface.
export interface Stagecraft {
	open(host: HTMLElement, options: StageOptions): Promise<Stage>;
	// Who draws the foes. False, the page keeps their names, life, intents,
	// numbers and the places to press, and leaves their bodies to the canvas.
	foesOnPage: boolean;
	// How far the well's iron reaches past the board, in its cells.
	wall: number;
	base: number;
	// Rows over the board where a piece is born; they have to show.
	birth: number;
	// On a tall screen the foes stand on a shelf this far over the board.
	shelf: number;
}

export const STAGES = {
	'2d': {
		open: (host, options) => import('../stage').then(({ createStage }) => createStage(host, options)),
		foesOnPage: true,
		wall: 0.5,
		base: 0.72,
		birth: 2,
		shelf: 1,
	},
} satisfies Record<string, Stagecraft>;

export type StageName = keyof typeof STAGES;

let current: Stagecraft = STAGES['2d'];

// The stage that is up. Read when it is needed, never kept: it can change
// between one room and the next.
export const stagecraft = (): Stagecraft => current;

export function chooseStage(name: StageName): Stagecraft {
	return (current = STAGES[name]);
}
