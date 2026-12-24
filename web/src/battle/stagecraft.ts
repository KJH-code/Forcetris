// Everything the page assumes about how the stage happens to look. The rest
// of it knows only the Stage interface; a new stage changes this file.

// Who draws the foes. Off, the page keeps their names, life, intents,
// numbers and the places to press, and leaves their bodies to the canvas.
export const FOES_ON_PAGE = true;

// How far the well's iron reaches past the board, in its cells.
export const WALL = 0.5;
export const BASE = 0.72;

// Rows over the board where a piece is born; they have to show.
export const BIRTH = 2;

// On a tall screen the foes stand on a shelf this far over the board.
export const SHELF = 1;
