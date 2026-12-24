// Replaced by the icon set. The names are the contract: a temper id, an
// intent id, a node kind, an anvil id, a coin ('ember', 'slag', 'life'), a
// quick mode, an oil, or one of the interface names.
export interface IconProps {
	name: string;
	size?: number | string;
	className?: string;
	title?: string;
}

export function Icon({ size = 24, className, title }: IconProps) {
	return (
		<svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden={!title}>
			{title && <title>{title}</title>}
			<path d="M5 3h14l2 2v14l-2 2H5l-2-2V5z" fill="currentColor" />
		</svg>
	);
}
