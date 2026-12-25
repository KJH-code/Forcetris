import { useGame } from '../app/game';
import { FoeArt, type FoeArtProps } from '../foes/FoeArt';
import type { Sitter } from '../stage/types';
import { Sitting } from './Sitting';

interface Props extends Sitter {
	heat?: FoeArtProps['heat']; // Of the drawing. The other has its own.
	className?: string;
}

// A foe on a menu. Beside the 3D stage it is the one from the hall itself,
// alive and looking at the pointer; beside the flat one, the drawing.
export function Likeness({ foe, index = 0, hurt = 0, crowned = false, heat = 0, pose = 'idle', gloat = false, drop = false, className }: Props) {
	const deep = useGame((game) => game.deep);
	if (deep) return <Sitting who={{ foe, index, hurt, crowned, pose, gloat, drop }} className={className} />;
	return <FoeArt foe={foe} index={index} pose={pose} heat={heat} hurt={hurt} crowned={crowned} className={className} />;
}
