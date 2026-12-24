import { useId } from 'react';
import { drawings, type Drawing, type Layer } from './shapes';

// The names are the contract: a temper id, an intent id, a node kind, an
// anvil id, a coin ('ember', 'slag', 'life'), a quick mode, an oil, or one
// of the interface names.
export interface IconProps {
	name: string;
	size?: number | string;
	className?: string;
	title?: string;
}

const PLAIN: Drawing = { back: ['M5 3h14l2 2v14l-2 2H5l-2-2V5z'] };
const GAP = 2.4;
const warned = new Set<string>();

export const iconNames = Object.keys(drawings);

function find(name: string): Drawing {
	const found = Object.hasOwn(drawings, name) ? drawings[name] : undefined;
	if (found) return found;
	if (!warned.has(name)) {
		warned.add(name);
		console.warn(`Icon: nothing drawn for "${name}"`);
	}
	return PLAIN;
}

function draw(shapes: (string | Layer)[] = [], ink: string, gap = 0) {
	return shapes.map((shape, at) => {
		const { d, w, t }: Layer = typeof shape === 'string' ? { d: shape } : shape;
		if (w) return <path key={at} d={d} transform={t} fill="none" stroke={ink} strokeWidth={w + gap} />;
		return (
			<path
				key={at}
				d={d}
				transform={t}
				fill={ink}
				fillRule={gap ? 'nonzero' : 'evenodd'}
				stroke={gap ? ink : undefined}
				strokeWidth={gap || undefined}
			/>
		);
	});
}

export function Icon({ name, size = 24, className, title }: IconProps) {
	const mask = useId();
	const { back, front, cut } = find(name);
	const carved = front || cut;
	return (
		<svg
			viewBox="0 0 24 24"
			width={size}
			height={size}
			className={className}
			role={title ? 'img' : undefined}
			aria-hidden={!title || undefined}
		>
			{title && <title>{title}</title>}
			{carved && (
				<mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
					<path d="M0 0h24v24H0z" fill="white" />
					{draw(cut, 'black')}
					{draw(front, 'black', GAP)}
				</mask>
			)}
			<g mask={carved ? `url(#${mask})` : undefined}>{draw(back, 'currentColor')}</g>
			{draw(front, 'currentColor')}
		</svg>
	);
}
