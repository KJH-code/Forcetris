import { type ReactNode, useEffect, useRef, useState } from 'react';
import css from './Wipe.module.css';

const COVERED = 160; // ms: the metal hides the whole page about here.
const GONE = 330;

// Molten metal sweeps the page; the old screen goes and the new one comes
// while it is covered. `at` names what is showing.
export function Wipe({ at, children }: { at: string; children: ReactNode }) {
	const [shown, setShown] = useState(at);
	const [pouring, setPouring] = useState(false);
	const kept = useRef(children);
	if (at === shown) kept.current = children;

	useEffect(() => {
		if (at === shown) return;
		setPouring(true);
		const swap = setTimeout(() => setShown(at), COVERED);
		return () => clearTimeout(swap);
	}, [at, shown]);

	useEffect(() => {
		if (!pouring) return;
		const done = setTimeout(() => setPouring(false), GONE);
		return () => clearTimeout(done);
	}, [pouring]);

	return (
		<>
			{/* Keyed, so that two screens never share a node or its scroll. */}
			<div key={shown} style={{ position: 'absolute', inset: 0 }} inert={at !== shown}>
				{at === shown ? children : kept.current}
			</div>
			{pouring && <div className={css.pour} />}
		</>
	);
}
