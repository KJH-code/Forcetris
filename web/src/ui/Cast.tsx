import type { ButtonHTMLAttributes, HTMLAttributes } from 'react';
import css from './Cast.module.css';
import { cx } from './cx';

export type Tone = 'hot' | 'ember' | 'straw' | 'white' | 'cold' | 'black' | 'family';
export type Corner = 'tr' | 'br' | 'bl' | 'tl' | 'slant';

interface CastProps {
	tone?: Tone;
	corner?: Corner;
}

function shape(tone: Tone, corner: Corner, className?: string) {
	return cx(css.cast, css[tone], corner !== 'tr' && css[corner], className);
}

export function Plate({
	tone = 'cold',
	corner = 'tr',
	className,
	...rest
}: CastProps & HTMLAttributes<HTMLDivElement>) {
	return <div className={shape(tone, corner, className)} {...rest} />;
}

// The bare pressable plate. Button and every tile are built out of it.
export function Press({
	tone = 'cold',
	corner = 'tr',
	className,
	...rest
}: CastProps & ButtonHTMLAttributes<HTMLButtonElement>) {
	return <button type="button" className={shape(tone, corner, className)} {...rest} />;
}
