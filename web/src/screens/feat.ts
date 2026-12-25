import type { DareInfo, Goal, NodeKind } from '../core/types';
import { grouped, stamp } from '../ui/format';

// What was beaten, by the name people would call it.
export function featOf({ mode, stage, kind, goal }: { mode: string; stage: string; kind?: NodeKind; goal?: Goal | '' }): string {
	if (mode !== 'road') return `ui.mode.${mode}`;
	if (kind === 'rush') return 'node.rush';
	return `${goal === 'dig' || goal === 'survive' ? 'stage' : 'foe'}.${stage}.name`;
}

export const markText = (by: DareInfo['by'], mark: number): string => (by === 'time' ? stamp(mark) : grouped(mark));
