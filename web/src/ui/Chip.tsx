import type { ReactNode } from 'react';
import { Plate, type Tone } from './Cast';
import css from './Chip.module.css';

export function Chip({ tone = 'black', children }: { tone?: Tone; children: ReactNode }) {
	return (
		<Plate tone={tone} className={css.chip}>
			{children}
		</Plate>
	);
}
