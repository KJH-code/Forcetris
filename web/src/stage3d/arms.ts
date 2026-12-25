import type { WeaponId } from '../core/types';
import { Awl } from './awl';
import { Chain } from './chain';
import type { Sparks } from './fx';
import { Torch } from './torch';
import type { Weapon } from './weapon';

// What a room is fought with. The hammer throws the row itself, as lumps of
// white iron (see fx.ts), and needs nothing made for it.
export function arm(id: WeaponId | '', sparks: Sparks): Weapon | null {
	return id === 'awl' ? new Awl(sparks) : id === 'chain' ? new Chain(sparks) : id === 'torch' ? new Torch(sparks) : null;
}
