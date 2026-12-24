import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from '../icons/Icon';
import css from './Button.module.css';
import { type Corner, Press, type Tone } from './Cast';
import { cx } from './cx';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	tone?: Tone;
	corner?: Corner;
	big?: boolean;
	wide?: boolean;
	icon?: ReactNode;
	cost?: number; // Paid in `coin`; nothing is drawn for a free one.
	coin?: 'ember' | 'slag';
	main?: boolean; // What Enter does while nothing has the focus.
}

export function Button({
	big,
	wide,
	icon,
	cost,
	coin = 'ember',
	main,
	className,
	children,
	...rest
}: ButtonProps) {
	return (
		<Press
			className={cx(css.button, big && css.big, wide && css.wide, className)}
			data-main={main || undefined}
			{...rest}
		>
			{icon}
			<span>{children}</span>
			{!!cost && <Coin name={coin} value={cost} className={css.cost} />}
		</Press>
	);
}

export function Coin({
	name,
	value,
	className,
}: {
	name: 'ember' | 'slag' | 'life';
	value: ReactNode;
	className?: string;
}) {
	return (
		<span className={cx(css.cost, className)}>
			<Icon name={name} size="0.9em" />
			{value}
		</span>
	);
}
