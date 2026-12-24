import { useSyncExternalStore } from 'react';

const query = () => globalThis.matchMedia?.('(min-width: 900px)');

// Room for two things side by side. The same line the stylesheets draw.
export function useWide(): boolean {
	return useSyncExternalStore(
		(changed) => {
			const media = query();
			media?.addEventListener('change', changed);
			return () => media?.removeEventListener('change', changed);
		},
		() => query()?.matches ?? false,
	);
}
