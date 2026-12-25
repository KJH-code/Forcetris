import type { Stage, StageOptions } from '../stage/types';

export interface StageExtras {
	// This machine cannot keep it up ('slow'), or has taken the picture away
	// ('lost'), until `back`. The stage goes on as best it can; what to open
	// next is for whoever asked.
	worn?(why: 'slow' | 'lost'): void;
	back?(): void;
	// For the scripts that film and measure: a fixed quality, a fixed sharpness.
	steady?: boolean;
	ratio?: number;
}

// Everything the page assumes about how a stage looks, kept with the stage
// it is true of. The rest of the page knows only the Stage interface.
export interface Stagecraft {
	load(): Promise<unknown>; // Only fetches it.
	open(host: HTMLElement, options: StageOptions, extras?: StageExtras): Promise<Stage>;
	// Who draws the foes. False, the page keeps their names, life, intents,
	// numbers and the places to press, and leaves their bodies to the canvas.
	foesOnPage: boolean;
	// Who draws the other board of a duel.
	rivalOnPage: boolean;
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
		load: () => import('../stage'),
		open: (host, options, extras) => import('../stage').then(({ createStage }) => createStage(host, options, { worn: extras?.worn, back: extras?.back })),
		foesOnPage: true,
		rivalOnPage: true,
		wall: 0.5,
		base: 0.72,
		birth: 2,
		shelf: 1,
	},
	'3d': {
		load: () => import('../stage3d'),
		open: (host, options, extras) => import('../stage3d').then(({ createStage }) => createStage(host, options, extras)),
		foesOnPage: false,
		rivalOnPage: false,
		wall: 0.6,
		base: 1.2,
		birth: 2,
		shelf: 1,
	},
} satisfies Record<string, Stagecraft>;

export type StageName = keyof typeof STAGES;

let current: Stagecraft = STAGES['2d'];

// The stage that is up. Read when it is needed, never kept: it can change
// between one room and the next.
export const stagecraft = (): Stagecraft => current;

// Said on the page as well: beside the deep stage its plates are thick, and lie
// in the same light (see styles/deep.css).
export function chooseStage(name: StageName): Stagecraft {
	if (typeof document !== 'undefined') document.documentElement.dataset.view = name;
	return (current = STAGES[name]);
}

// Which stage to open. A machine that has shown it cannot do the deep one is
// not asked again, unless somebody asks for it by name.
export const pickStage = (view: 'auto' | StageName, flat: boolean): StageName => (view === 'auto' ? (flat ? '2d' : '3d') : view);
