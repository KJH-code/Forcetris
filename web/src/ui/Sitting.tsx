import { useEffect, useRef } from 'react';
import { theStage, useGame } from '../app/game';
import type { Exhibit, Sitter } from '../stage/types';
import { cx } from './cx';
import css from './Sitting.module.css';

// Somebody or something from the hall itself, painted on the page by the 3D
// stage, alive and lit. Only where there is such a stage (`deep`).
export function Sitting({ who, className }: { who: Sitter | Exhibit; className?: string }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const stand = useGame((game) => game.stand);
	const asked = JSON.stringify(who);
	useEffect(() => (canvas.current ? theStage()?.portrait?.(canvas.current, JSON.parse(asked)) : undefined), [stand, asked]);
	return <canvas ref={canvas} data-sits={'foe' in who ? who.foe : who.prop} aria-hidden className={cx(css.sitting, className)} />;
}
