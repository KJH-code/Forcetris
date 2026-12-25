import { relief } from './Broken';
import type { Casting } from './cast';
import type { Point } from './fracture';
import { area, within } from './fracture';
import { Edge, Fire, Grown, Iron, Part, Pit, Rod, Seam, Shade, Shell, Twin } from './kit';

// Things that are worth taking: the vault, and what an elite wears.

// --- The vault: iron round a box round a light. ---
// It has no eyes. It is the one thing here that is not looking at anybody.
export const Vault = () => (
	<>
		{/* The light, once there is nothing left to hold it. */}
		<Grown at={2}>
			<Part to={[0, -120, 0]}>
				<Fire d="M88 110L46 18L80 60L84-8L100 44L116-8L120 60L154 18L112 110z" />
			</Part>
			<Twin>
				<Part to={[-120, -40, -30]}>
					<Fire d="M78 118L4 66L52 80L30 40L88 92z" />
				</Part>
			</Twin>
		</Grown>
		<Twin>
			<Part to={[-50, 60, -40]}>
				<Shade d="M20 166H66L60 190H14z" />
			</Part>
		</Twin>
		{/* The tray it all stands in is never broken off. */}
		<Part to={[0, 60, 10]}>
			<Pit d="M26 100H174V172H26z" />
		</Part>
		<Shell
			until={2}
			bare={
				<>
					<Part to={[-60, 40, -50]}>
						<Iron d="M34 172V104L44 122L52 96L62 134L74 126L82 172z" />
						<Edge d="M34 104L44 122L46 172H34z" />
					</Part>
					<Part to={[60, 40, 50]}>
						<Iron d="M166 172V92L156 116L146 104L138 138L126 130L118 172z" />
						<Shade d="M166 92L156 116L154 172H166z" />
					</Part>
					{/* Cut like a stone, dark between the facets. */}
					<Part to={[0, -100, 60]}>
						<Pit d="M100 54L142 92L132 146L100 176L68 146L58 92z" />
						<Fire d="M97 64V94L66 92zM103 64V94L134 92zM64 98L96 100L74 140zM136 98L104 100L126 140zM100 104L122 146L100 168L78 146z" />
					</Part>
				</>
			}
		>
			{/* The box: a round door on a square one, and light all round the door. */}
			<Part to={[0, -70, 40]}>
				<Iron d="M46 40H154L172 58V172H28V58z" />
				<Edge d="M46 40H154L172 58H28z" />
				<Shade d="M156 58H172V172H156z" />
				<Shade d="M30 84H44V104H30zM30 126H44V146H30z" />
				<Pit d="M80 64H120L148 92V132L120 160H80L52 132V92z" />
				<Fire d="M82 68H118L144 94V130L118 156H82L56 130V94z" />
			</Part>
			<Part to={[0, 30, 120]}>
				<Iron d="M84 76H116L136 96V128L116 148H84L64 128V96z" />
				<Edge d="M84 76H116L136 96H64z" />
				<Shade d="M64 128L84 148H116L136 128z" />
				<Pit d="M97 79h6v6h-6zM69 109h6v6h-6zM125 109h6v6h-6zM97 138h6v6h-6z" />
			</Part>
			{/* The wheel that would have opened it. */}
			<Part to={[60, -60, 200]}>
				<Rod d="M100 86V138M74 112H126" w={6} />
				<Edge d="M90 88H110L124 102V122L110 136H90L76 122V102zM93 95L83 105V119L93 129H107L117 119V105L107 95z" />
				<Edge d="M100 103L109 112L100 121L91 112z" />
			</Part>
		</Shell>
		<Shell
			until={1}
			bare={
				<Twin>
					<Part to={[-70, 50, -40]}>
						<Iron d="M4 178V118L14 136L22 124L30 152L44 146L50 164L64 160L70 178z" />
						<Edge d="M4 118L14 136L16 178H4z" />
					</Part>
				</Twin>
			}
		>
			<Twin>
				<Part to={[-110, 20, -60]}>
					<Iron d="M8 72H100V178H8z" />
					<Edge d="M8 72H22V178H8z" />
				</Part>
			</Twin>
			<Part to={[-60, 80, -40]}>
				<Iron d="M4 144H196V168H4z" />
				<Edge d="M4 144H196V151H4z" />
				<Pit d="M12 157h6v6h-6zM62 157h6v6h-6zM132 157h6v6h-6zM182 157h6v6h-6z" />
			</Part>
			{/* Plate over plate, each bolted across the joint of the last. */}
			<Twin>
				<Part to={[-90, -50, -80]}>
					<Shade d="M30 62H58V182H30z" />
					<Edge d="M30 62H37V182H30z" />
					<Pit d="M42 86h7v7h-7zM42 112h7v7h-7zM42 134h7v7h-7z" />
				</Part>
			</Twin>
			<Part to={[20, -110, 30]}>
				<Iron d="M2 72L18 30L36 18H164L182 30L198 72z" />
				<Edge d="M18 30L36 18H164L182 30z" />
				<Shade d="M2 72L6 61H194L198 72z" />
				<Twin>
					<Shade d="M34 30H60L56 72H24z" />
					<Pit d="M42 38h7v7h-7zM36 52h7v7h-7z" />
				</Twin>
			</Part>
			<Part to={[0, 0, 0]}>
				<Seam d="M8 75H192" w={3} />
			</Part>
			<Part to={[0, 90, 70]}>
				<Rod d="M82 92V62L90 52H110L118 62V92" w={9} />
				<Iron d="M70 86H130L140 98V124L122 144H78L60 124V98z" />
				<Edge d="M70 86H130L140 98H60z" />
				<Shade d="M60 124L78 144H122L140 124L118 132H82z" />
				<Pit d="M92 104H108L112 112L105 119L109 132H91L95 119L88 112z" />
				<Fire d="M97 109H103L105 113L101 117L103 127H97L99 117L95 113z" />
			</Part>
		</Shell>
	</>
);

// --- The crown. ---

export interface Seat {
	at: Point; // Where the front of the band sits.
	wide: number; // The band, in the drawing's own measure.
	turn: number;
}

const seats = new Map<string, Seat>();

// On whatever carries the eyes: as high as the iron over them goes, as wide as
// it is there, and leaning the way it slopes. A drawing can say better.
export function seat(foe: string, role: Casting, index: number, phase: number): Seat {
	const key = `${foe} ${index} ${phase}`;
	const known = seats.get(key);
	if (known) return known;
	const own = role.crown?.[Math.min(phase, role.crown.length - 1)];
	if (own) {
		const [x, y, wide = 48, turn = 0] = own;
		const made = { at: [x, y] as Point, wide, turn };
		seats.set(key, made);
		return made;
	}
	const all = relief(foe, role, index, phase);
	const iron = all.filter(({ kind, ring }) => kind === 'iron' && area(ring) > 90);
	const eyes = all.filter(({ kind }) => kind === 'eye').flatMap(({ ring }) => ring);
	const middle = eyes.length ? eyes.reduce((sum, [x]) => sum + x, 0) / eyes.length : 100;
	const roof = (x: number): number => {
		for (let y = -20; y < 188; y += 1) if (iron.some(({ ring }) => within([x, y], ring))) return y;
		return 188;
	};
	const top = roof(middle);
	const reach = (side: number) => {
		let far = 0;
		while (far < 32 && roof(middle + side * (far + 1)) < top + 14) far++;
		return far;
	};
	const [left, right] = [reach(-1), reach(1)];
	const wide = Math.min(60, Math.max(38, left + right));
	const x = middle + (right - left) / 2;
	const [a, b] = [roof(x - wide * 0.3), roof(x + wide * 0.3)];
	const slope = (Math.atan2(b - a, wide * 0.6) * 180) / Math.PI;
	// Never down over the eyes.
	const brow = Math.min(...eyes.filter((p) => Math.abs(p[0] - x) < wide * 0.45).map((p) => p[1]));
	const made: Seat = { at: [x, Math.min((a + b) / 2 + 3, brow - wide * 0.2)], wide, turn: Math.max(-16, Math.min(16, slope)) };
	seats.set(key, made);
	return made;
}

// How far over the seat it stands, for whoever has to leave it room.
export const CROWN = 0.84; // Of its own band.

// It is laid out in the foe's own drawing, over everything else in it, and is
// a part like any other: `stage3d/plates.ts` can read it as it stands.
export const Crown = ({ at: [x, y], wide, turn }: Seat) => (
	<Part to={[0, -60, 0]}>
		<g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)}) scale(${(wide / 50).toFixed(3)})`}>
			<Shade d="M-23 -8L-15 -24L-8 -12L0 -26L8 -12L15 -24L23 -8L14 -2H-14z" />
			<Iron d="M-25 0L-31 -30L-14 -13L0 -42L14 -13L31 -30L25 0L0 5z" />
			<Edge d="M-25 0L-31 -30L-20 -2zM-14 -13L0 -42L-4 -6zM14 -13L31 -30L18 -4z" />
			<Edge d="M-26 -5L0 0L26 -5L24 6L0 11L-24 6z" />
			<Fire d="M0 0L5 5.5L0 11L-5 5.5zM-15 -1L-11.5 3L-15 7L-18.5 3zM15 -1L18.5 3L15 7L11.5 3z" />
		</g>
	</Part>
);
