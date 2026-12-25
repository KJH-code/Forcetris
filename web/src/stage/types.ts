import type { FrameView } from '../core/api';
import type { CoreEvent, EventVisit, Place, RoomInfo } from '../core/types';

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

// What the canvas behind the whole app is showing.
export type Scene = 'home' | 'map' | 'plate' | 'battle';

// Where the page put things, in CSS pixels. The page owns the layout; the
// stage only fills the holes it is given.
export interface StageLayout {
	board: Rect; // The visible 10x20.
	hold: Rect | null;
	// Five slots, stacked down or laid across by shape. While `fog` is up the
	// first piece stays readable and only the four behind it are covered.
	next: Rect | null;
	foes: Rect[]; // Where a thrown spark should land, by foe index.
	duel: Rect | null; // The other board in a duel.
}

export interface StageOptions {
	shake: number; // 0..1
	particles: number; // 0..1
	ghost: boolean;
}

export interface Stage {
	// `place`: whose walls the map and the menus of a climb are in. A room says
	// its own.
	setScene(scene: Scene, place?: Place): void;
	setLayout(layout: StageLayout | null): void;
	setOptions(options: StageOptions): void;
	openRoom(room: RoomInfo): void;
	closeRoom(): void;
	// Once per animation frame. `alpha` is how far between two sim frames
	// this moment is, 0..1; `view` is null outside a room. `seconds` stops
	// with the room; `page` is the page's own time, which nothing stops: what
	// lies over the page (the wipe) goes by it, or a paused room would be left
	// under the metal.
	render(view: FrameView | null, alpha: number, seconds: number, page?: number): void;
	// Something happened. Returns how long what is around the board should
	// stand still for it, in ms. The board itself never does.
	event(event: CoreEvent): number;
	// A point where the page just did something hot (a button, a card).
	flare(x: number, y: number, strength: number): void;
	// The wipe between screens; resolves when the screen is fully covered.
	pour(): Promise<void>;
	// Paints `who` on a canvas of the page's, moving, until told to stop. Only
	// the deep stage can; beside the other the page draws them itself.
	portrait?(canvas: HTMLCanvasElement, who: Sitter | Exhibit): () => void;
	// The same for what is written over the door: cast, and hung right where
	// `from` is on the page. The first way of writing it is for an upright
	// page, the last for a wide one.
	sign?(from: Element, words: Lettering[]): () => void;
	destroy(): void;
	// How hard the last picture of the room was for the graphics card, where
	// there is one to ask: pictures it still owed when this one was begun, ms
	// from asking for one to finding it done, and what has been given up so far.
	readonly strain?: Readonly<{ owed: number; took: number; tier: number }>;
}

// Somebody from a room, sitting for a picture on a menu.
export interface Sitter {
	foe: string;
	index?: number; // Which of a pack.
	hurt?: number; // 0..1
	pose?: 'idle' | 'stunned';
	crowned?: boolean;
	gloat?: boolean; // It has won, and thinks so.
	drop?: boolean; // Comes down from above rather than standing there already.
}

// Something from a room where nobody fights.
export interface Exhibit {
	prop: EventVisit['id'];
	spent: boolean;
}

// Letters as outlines, in a frame of this size that is stretched to fit.
export interface Lettering {
	view: [number, number];
	paths: string[];
}

export type CreateStage = (host: HTMLElement, options: StageOptions) => Promise<Stage>;
