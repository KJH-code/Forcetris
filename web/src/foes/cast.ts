import type { ComponentType } from 'react';
import * as boss from './bosses';
import { Vault } from './hoard';
import * as room from './rooms';

export type Tint = 'hot' | 'cold' | 'pale';
type Spot = [number, number];
export interface Casting {
	draw: ComponentType<{ index: number }>;
	tint: Tint; // What burns inside: ember, frost, or white heat.
	size?: number;
	wounds: Spot[]; // Where the iron gives, first to last: solid plate, never an eye.
	thing?: boolean; // It does not breathe, and has nothing against you.
	// Where a crown sits, phase by phase, for a head that does not say so by
	// itself: x, y, how wide, how far tipped.
	crown?: [number, number, number?, number?][];
}

const GOLEM: Spot[] = [[74, 106], [136, 128], [30, 78], [170, 82], [70, 140]];
const HOUND: Spot[] = [[86, 88], [150, 108], [66, 92], [168, 112], [84, 150]];
const MASK: Spot[] = [[78, 70], [124, 124], [80, 138], [122, 66], [96, 166]];
const MOTH: Spot[] = [[50, 92], [150, 92], [100, 60], [40, 140], [160, 140]];
const GHOST: Spot[] = [[74, 144], [128, 150], [100, 168], [70, 80], [130, 100]];

const cast: Record<string, Casting> = {
	c1s1: { draw: room.Imp, tint: 'hot', wounds: [[140, 160], [74, 78], [42, 150], [60, 158], [160, 150]] },
	c1s2: { draw: room.ScrapGolem, tint: 'hot', wounds: GOLEM },
	c1s4: { draw: room.BrickGolem, tint: 'hot', wounds: [[56, 74], [112, 108], [154, 104], [76, 140], [120, 174]] },
	c1k1: { draw: room.ScrapHound, tint: 'hot', size: 0.84, wounds: HOUND },
	c1s10: { draw: room.Assayer, tint: 'hot', wounds: MASK },
	c1s5: { draw: room.Tick, tint: 'hot', wounds: [[64, 84], [132, 92], [52, 122], [148, 124], [118, 74]] },
	c1s6: { draw: room.Leech, tint: 'hot', wounds: [[60, 90], [134, 34], [122, 132], [112, 156], [66, 32]] },
	c1s9: { draw: room.SootMoth, tint: 'hot', wounds: MOTH },
	c1s7: { draw: room.WickGhost, tint: 'hot', wounds: GHOST },
	c1m1: { draw: boss.Underwarden, tint: 'hot', wounds: [[62, 72], [138, 74], [36, 124], [100, 136], [160, 112]] },
	c1s8: { draw: boss.Gatekeeper, tint: 'hot', wounds: [[48, 86], [152, 112], [26, 62], [100, 36], [174, 62]] },
	c1m2: { draw: boss.SlagFist, tint: 'hot', wounds: [[44, 54], [156, 58], [92, 138], [160, 134], [82, 46]], crown: [[100, 25, 54], [100, 66, 56], [100, 66, 56]] },
	c1b2: { draw: boss.AnvilBreaker, tint: 'hot', size: 0.93, wounds: [[58, 82], [144, 84], [62, 140], [138, 142], [100, 38]] },
	c1m3: { draw: boss.Lamplighter, tint: 'hot', wounds: [[62, 128], [116, 150], [90, 26], [52, 170], [112, 60]], crown: [[90, 20, 46, 12], [84, 33, 48]] },
	c1b3: { draw: boss.RustWeaver, tint: 'hot', size: 0.93, wounds: [[100, 150], [126, 98], [80, 100], [82, 56], [120, 60]] },

	c2s1: { draw: room.Bell, tint: 'hot', wounds: [[72, 72], [130, 78], [66, 120], [140, 126], [126, 148]] },
	c2k1: { draw: room.AshHound, tint: 'hot', wounds: HOUND },
	c2s10: { draw: room.GoldAssayer, tint: 'pale', wounds: MASK },
	c2s3: { draw: room.ChainGolem, tint: 'hot', wounds: GOLEM },
	c2s9: { draw: room.SmokeMoth, tint: 'hot', wounds: MOTH },
	c2s4: { draw: room.MeltedGhost, tint: 'hot', wounds: [[48, 116], [150, 100], [60, 156], [138, 160], [104, 164]] },
	c2s5: { draw: room.BuriedGolem, tint: 'hot', wounds: [[58, 104], [128, 112], [152, 70], [90, 58], [74, 170]] },
	c2r1: { draw: room.KennelHound, tint: 'hot', size: 0.92, wounds: HOUND },
	c2s6: { draw: room.TwinLeech, tint: 'hot', wounds: [[52, 124], [164, 88], [56, 162], [160, 150], [140, 40]], crown: [[147, 24, 46, 3]] },
	c2s7: { draw: room.FrostShard, tint: 'cold', wounds: [[82, 58], [120, 130], [46, 92], [156, 96], [84, 146]] },
	c2m1: { draw: boss.Quenchguard, tint: 'cold', wounds: [[62, 100], [114, 106], [104, 160], [44, 92], [160, 94]] },
	c2s8: { draw: boss.Forgemaster, tint: 'hot', size: 0.93, wounds: [[60, 156], [140, 160], [28, 92], [100, 44], [170, 90]] },
	c2m2: { draw: boss.DropHammer, tint: 'hot', wounds: [[70, 114], [134, 108], [30, 90], [170, 130], [100, 80]] },
	c2b2: { draw: boss.DeepKiln, tint: 'hot', size: 0.93, wounds: [[100, 50], [58, 52], [142, 48], [32, 86], [168, 86]] },
	c2m3: { draw: boss.FrostCantor, tint: 'cold', wounds: [[78, 100], [126, 98], [80, 170], [132, 164], [98, 52]] },
	c2b3: { draw: boss.QuenchChoir, tint: 'cold', wounds: [[70, 118], [130, 122], [30, 72], [170, 76], [100, 56]] },

	c3s1: { draw: room.WhiteGhost, tint: 'pale', wounds: GHOST },
	c3s2: { draw: room.CreviceMoth, tint: 'pale', wounds: [[60, 40], [142, 44], [50, 150], [148, 152], [100, 62]] },
	c3k1: { draw: room.CinderWolf, tint: 'pale', wounds: HOUND },
	c3s3: { draw: room.BlindAssayer, tint: 'pale', wounds: [[78, 94], [126, 92], [82, 58], [122, 58], [114, 176]] },
	c3s4: { draw: room.FrostHaze, tint: 'cold', wounds: [[70, 52], [130, 104], [130, 52], [80, 120], [100, 142]] },
	c3s6: { draw: room.FrozenGolem, tint: 'cold', wounds: GOLEM },
	c3r1: { draw: room.PackHound, tint: 'pale', size: 0.94, wounds: HOUND },
	c3s7: { draw: room.CagedGhost, tint: 'pale', wounds: [[50, 100], [150, 120], [60, 176], [140, 176], [100, 30]] },
	c3s8: { draw: room.EmberGolem, tint: 'pale', wounds: GOLEM },
	c3m1: { draw: boss.VaultWarden, tint: 'pale', wounds: [[36, 70], [164, 110], [100, 112], [70, 158], [146, 28]] },
	c3s9: { draw: boss.ForgeHeart, tint: 'pale', wounds: [[40, 86], [158, 90], [58, 142], [140, 140], [48, 60]] },
	c3m2: { draw: boss.WhiteWeight, tint: 'pale', wounds: [[60, 90], [140, 146], [36, 148], [142, 86], [84, 150]] },
	c3b2: { draw: boss.BellowsTitan, tint: 'pale', size: 0.93, wounds: [[58, 66], [144, 62], [16, 152], [184, 154], [66, 120]] },
	c3m3: { draw: boss.EmberSophist, tint: 'pale', wounds: [[82, 54], [120, 98], [30, 52], [172, 56], [60, 170]] },
	c3b3: { draw: boss.ChorusOfCoals, tint: 'pale', size: 0.93, wounds: [[100, 52], [48, 116], [152, 116], [30, 158], [100, 160]] },

	vault: { draw: Vault, tint: 'pale', thing: true, wounds: [[128, 46], [76, 108], [18, 120], [146, 160], [128, 126]], crown: [[100, 20, 52], [100, 42, 52], [100, 66, 40]] },
};

const NOBODY: Casting = { draw: room.PlainMask, tint: 'hot', wounds: MASK };

export const drawn = (foe: string) => Object.hasOwn(cast, foe);
export const casting = (foe: string): Casting => (drawn(foe) ? cast[foe]! : NOBODY);
