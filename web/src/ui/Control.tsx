import type { CSSProperties, ReactNode } from 'react';
import { Press, type Tone } from './Cast';
import css from './Control.module.css';
import { cx } from './cx';

export interface Option<T> {
	value: T;
	label: ReactNode;
	disabled?: boolean;
}

export function Choice<T extends string | number>({
	label,
	value,
	options,
	onPick,
	wrap,
	cold = 'cold',
}: {
	label: string;
	value: T | null;
	options: Option<T>[];
	onPick(value: T): void;
	wrap?: boolean;
	cold?: Tone;
}) {
	return (
		<div role="radiogroup" aria-label={label} className={cx(css.choice, wrap && css.wrap)}>
			{options.map((option) => (
				<Press
					key={option.value}
					role="radio"
					aria-checked={option.value === value}
					tone={option.value === value ? 'hot' : cold}
					disabled={option.disabled}
					className={css.option}
					onClick={() => onPick(option.value)}
				>
					{option.label}
				</Press>
			))}
		</div>
	);
}

export function Dial({
	label,
	value,
	min,
	max,
	step = 1,
	show = String,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step?: number;
	show?: (value: number) => string;
	onChange(value: number): void;
}) {
	const at = ((value - min) / (max - min)) * 100;
	return (
		<label className={css.dial}>
			<span>{label}</span>
			<output>{show(value)}</output>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={value}
				style={{ '--at': `${at}%` } as CSSProperties}
				onChange={(event) => onChange(Number(event.target.value))}
			/>
		</label>
	);
}

export function Toggle({
	label,
	on,
	onChange,
	tone = 'black',
	className,
}: {
	label: ReactNode;
	on: boolean;
	onChange(on: boolean): void;
	tone?: Tone;
	className?: string;
}) {
	return (
		<Press
			role="switch"
			aria-checked={on}
			tone={on ? 'hot' : tone}
			className={cx(css.toggle, className)}
			onClick={() => onChange(!on)}
		>
			<span>{label}</span>
			<i className={cx(css.slot, on && css.on)} />
		</Press>
	);
}
