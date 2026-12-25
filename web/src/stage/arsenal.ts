import type { WeaponId } from '../core/types';

// The numbers of a blow that the eye and the ear have to agree on. Nothing in
// here draws, so that both can have it.

// By tier: small, solid, heavy, monstrous.
export const HIT = [
	{ bolts: 2, size: 5, span: 0.36, bend: 0.22, burst: 14, speed: 420, flash: 0.28, kick: 0 },
	{ bolts: 5, size: 7.5, span: 0.33, bend: 0.34, burst: 34, speed: 620, flash: 0.35, kick: 2 },
	{ bolts: 10, size: 10, span: 0.3, bend: 0.46, burst: 70, speed: 860, flash: 0.42, kick: 6 },
	{ bolts: 18, size: 15, span: 0.27, bend: 0.6, burst: 130, speed: 1150, flash: 0.5, kick: 13 },
] as const;
export const DRAWN = 0.07; // Seconds a blow is held back before it leaves.
// With what it is thrown with changing nothing: battle/fight.ts, TRAVEL.
export const arrival = (tier: number) => DRAWN + HIT[tier]!.span;

// Who throws something of their own. The hammer is the fireballs.
export type Arm = Exclude<WeaponId, 'hammer'>;
export const armOf = (weapon: WeaponId | '' | undefined): Arm | null => (weapon === 'awl' || weapon === 'chain' || weapon === 'torch' ? weapon : null);

// `combo` as the core counts it: links past the first clear.
export const strands = (combo: number) => Math.min(5, 1 + Math.max(0, Math.floor(combo)));
// Seconds between one strand landing and the next: a longer run is quicker.
export const strandGap = (combo: number) => 0.075 - 0.009 * (strands(combo) - 1);
