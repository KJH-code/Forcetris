import type { ReactNode } from 'react';
import { Edge, Eye, Fire, Iron, Part, Pit, Rod, Seam, Shade, Twin } from './kit';

interface Who {
	index: number;
}

export const PlainMask = () => (
	<Part to={[0, 60, 20]}>
		<Iron d="M44 40L70 24H130L156 40L166 84L146 152L112 180H88L54 152L34 84z" />
		<Edge d="M44 40L70 24H130L156 40L100 52z" />
		<Twin>
			<Eye d="M56 84L90 98L86 108L62 102z" />
		</Twin>
	</Part>
);

// --- The imp: a lump of coal that learned to bite. ---
export const Imp = () => (
	<>
		<Twin>
			<Part to={[-60, 60, -80]}>
				<Shade d="M68 160L92 162L90 188H58z" />
				<Iron d="M58 128L34 140L26 170L36 164L40 176L48 164L58 168L66 150z" />
			</Part>
		</Twin>
		<Part to={[10, -90, 60]}>
			<Shade d="M66 112L52 70L78 90L88 48L104 86L128 58L126 92L152 78L134 116z" />
			<Fire d="M84 100L90 74L100 96L116 80L114 104z" />
		</Part>
		<Part to={[-20, 50, -30]}>
			<Iron d="M70 100L100 90L132 100L150 130L144 164L120 178H80L56 164L50 130z" />
			<Edge d="M70 100L100 90L132 100L104 108L62 118L50 130z" />
			<Twin>
				<Eye d="M64 114L92 125L87 131L69 126z" />
			</Twin>
			<Pit d="M58 140L100 130L142 140L136 166L116 178H84L64 166z" />
			<Fire d="M67 145L100 137L133 145L128 162L112 171H88L72 162z" />
			<Edge d="M58 140L74 136L74 154zM77 135L95 131L87 155zM105 131L123 135L113 155zM126 136L142 140L126 154zM68 169L79 152L90 178zM92 178L100 158L108 178zM110 178L121 152L132 169z" />
		</Part>
	</>
);

// --- Golems: shoulders first, a small head sunk between them. ---
const GolemLegs = () => (
	<Twin>
		<Part to={[-40, 60, -40]}>
			<Shade d="M64 150H98L96 188H54z" />
		</Part>
	</Twin>
);
const GolemChest = ({ children }: { children?: ReactNode }) => (
	<Part to={[6, 40, 24]}>
		<Iron d="M56 78H144L154 122L132 160H68L46 122z" />
		<Shade d="M46 122L68 160H132L154 122L118 138H82z" />
		<Pit d="M94 90L122 102L108 118L122 144L92 134L80 114L96 106z" />
		<Fire d="M98 97L113 104L101 118L111 135L95 128L88 115L101 108z" />
		{children}
	</Part>
);
const GolemHead = ({ children }: { children?: ReactNode }) => (
	<Part to={[0, -90, 90]}>
		<Iron d="M80 40H120L130 64L118 90H82L70 64z" />
		<Edge d="M80 40H120L130 64L100 56L70 64z" />
		<Twin>
			<Eye d="M77 66L96 72L94 79L80 76z" />
		</Twin>
		{children}
	</Part>
);
const GolemArm = () => (
	<>
		<Shade d="M10 104H46L54 146L46 184H12L2 146z" />
		<Seam d="M14 140L28 146L22 158L38 164" />
		<Iron d="M20 54L58 42L76 70L64 110L22 114L6 84z" />
		<Edge d="M20 54L58 42L76 70L40 74L6 84z" />
	</>
);

export const ScrapGolem = () => (
	<>
		<GolemLegs />
		<Part to={[-80, -50, -70]}>
			<Rod d="M34 60L14 6M50 50L58 12" w={8} />
			<GolemArm />
		</Part>
		<Part to={[90, -20, 80]}>
			<Shade d="M150 104H186L194 158L182 188H152L144 150z" />
			<Iron d="M160 28l10 2l4 11l12-1l5 9l-7 10l7 9l-5 10l-12-1l-6 11l-11-1l-4-10l-12-1l-3-10l8-8l-6-11l7-8l12 2z" />
			<Pit d="M164 48l9 3l3 9l-4 8l-9 2l-7-6l-1-9z" />
			<Edge d="M134 74L150 70L156 104L138 108z" />
		</Part>
		<GolemChest>
			<Edge d="M60 84L84 82L78 104L54 110z" />
			<Edge d="M126 82L144 84L148 98L130 96z" />
		</GolemChest>
		<GolemHead />
	</>
);

export const BrickGolem = () => {
	// Courses that no longer sit on one another: the gaps are the design.
	const bricks: [string, number, number, number][] = [
		['M64 160H98V188H58z', -40, 60, -30],
		['M104 162H140L144 188H106z', 40, 60, 30],
		['M52 126L96 124V154H50z', -70, 20, -40],
		['M102 128L152 124L150 156H102z', 80, 20, 50],
		['M36 92H78L80 120H34z', -90, -10, -80],
		['M84 90L124 94L122 120H84z', 10, 40, 60],
		['M130 88H168V120H128z', 90, -10, 70],
		['M8 100L30 98L32 126H4z', -90, 20, 60],
		['M2 132L34 130L38 158H6z', -90, 60, 20],
		['M4 164H40L36 188H8z', -70, 70, 20],
		['M174 92L196 96L198 124L172 122z', 90, 20, -60],
		['M164 130L198 130L194 156H166z', 90, 60, -20],
		['M162 162H196L190 188H164z', 70, 70, -20],
		['M18 62L58 58L62 86H16z', -80, -60, -40],
		['M140 56L182 62L184 84H138z', 80, -60, 40],
	];
	return (
		<>
			<Part to={[0, 20, 0]}>
				<Fire d="M56 82H146V170H62zM14 92H50V180H14zM152 90H188V180H164z" />
			</Part>
			{bricks.map(([d, x, y, turn], at) => (
				<Part key={d} to={[x, y, turn]}>
					{at % 3 === 1 ? <Edge d={d} /> : at % 3 ? <Shade d={d} /> : <Iron d={d} />}
				</Part>
			))}
			<Part to={[0, -90, 80]}>
				<Iron d="M66 34L134 28L138 80L68 82z" />
				<Edge d="M66 34L134 28L135 42L67 48z" />
				<Eye d="M76 58H96V67H78zM108 57H127V65H108z" />
			</Part>
		</>
	);
};

const CHAIN = [0, 26, 52, 78];
export const ChainGolem = () => (
	<>
		<GolemLegs />
		<Twin>
			<Part to={[-90, 20, -60]}>
				{CHAIN.map((y) => (
					<Iron key={y} d="M18 74h18l5 7v14l-5 7h-18l-5-7V81zM22 82v13h10V82z" t={`translate(0 ${y - 8})`} />
				))}
				<Iron d="M8 156H46L58 170V182L46 194H8L-4 182V170z" />
				<Edge d="M8 156H46L58 170H-4z" />
			</Part>
			<Part to={[-60, -60, -50]}>
				<Iron d="M8 48L50 30L78 64L66 92L20 84z" />
				<Edge d="M8 48L50 30L78 64L42 58z" />
			</Part>
		</Twin>
		<GolemChest />
		<Part to={[-30, 40, -70]}>
			<Rod d="M52 92L148 146" w={9} />
			<Seam d="M58 90L66 100M78 101L86 112M100 113L108 124M122 126L130 137" w={5} />
		</Part>
		<GolemHead />
	</>
);

export const EmberGolem = () => (
	<>
		<GolemLegs />
		<Twin>
			<Part to={[-90, -30, -60]}>
				{[0, 1, 2, 3, 4].map((n) => (
					<Fire key={n} d="M-9-11h18l5 6v10l-5 6h-18l-5-6V-5zM-5-4v8h10v-8z" t={`translate(${26 - n * 4 + (n > 3 ? 4 : 0)} ${30 + n * 26}) rotate(${n * 14 - 24})`} />
				))}
				<Iron d="M-4 160L10 146L44 150L48 176L28 194L0 186z" />
				<Edge d="M-4 160L10 146L44 150L20 162z" />
			</Part>
			<Part to={[-50, -70, -50]}>
				<Iron d="M24 60L40 6L58 38L84 66L66 96L34 92z" />
				<Edge d="M24 60L40 6L58 38L48 62z" />
			</Part>
		</Twin>
		<GolemChest>
			<Seam d="M58 90L84 112L70 140M144 92L124 118L134 142" w={3.5} />
		</GolemChest>
		<GolemHead>
			<Shade d="M84 40L92 14L100 34L108 14L116 40z" />
		</GolemHead>
	</>
);

export const FrozenGolem = () => (
	<>
		<GolemLegs />
		<Twin>
			<Part to={[-80, -40, -70]}>
				<GolemArm />
				<Edge d="M12 62L4 18L26 46L34 4L46 42L62 22L62 60L40 72z" />
				<Fire d="M30 50L34 22L42 46z" />
				<Edge d="M8 184L14 200L20 184L28 204L36 184z" />
			</Part>
		</Twin>
		<GolemChest>
			<Edge d="M52 122L62 146L70 128L82 154L90 134L100 160L110 138L120 154L130 130L140 146L148 122L100 128z" />
		</GolemChest>
		<GolemHead />
	</>
);

export const BuriedGolem = () => (
	<>
		<Part to={[60, -90, 90]}>
			<Shade d="M126 118L142 60L172 66L166 130z" />
			<Iron d="M134 62L128 34L138 14L146 32L152 8L160 30L170 10L174 34L186 26L178 66L156 76z" />
			<Edge d="M134 62L128 34L138 14L146 32L148 58z" />
			<Seam d="M150 84L158 98L148 108" />
		</Part>
		<Part to={[-20, -50, -50]}>
			<Iron d="M40 120L48 88L82 76L124 84L142 124L132 160H46z" />
			<Iron d="M52 66L76 44L108 48L122 74L112 104L74 108L50 92z" />
			<Edge d="M52 66L76 44L108 48L122 74L84 66z" />
			<Eye d="M58 76L78 82L76 90L60 86zM92 83L114 78L110 88L94 91z" />
			<Fire d="M66 122L88 116L98 128L120 120L112 140L92 136L76 142z" />
		</Part>
		<Part to={[-60, 60, -30]}>
			<Shade d="M0 190L8 156L34 140L56 152L64 190z" />
			<Edge d="M8 156L34 140L56 152L30 160z" />
			<Iron d="M96 190L104 160L132 148L158 156L164 190z" />
		</Part>
		<Part to={[60, 60, 40]}>
			<Iron d="M42 190L50 162L78 150L104 166L112 190z" />
			<Edge d="M50 162L78 150L104 166L74 172z" />
			<Shade d="M146 190L156 158L182 146L200 172V190z" />
			<Edge d="M156 158L182 146L200 172L176 168z" />
		</Part>
	</>
);

// --- The tick: low, wide, all legs and shell. ---
export const Tick = () => (
	<>
		<Twin>
			<Part to={[-90, 20, -60]}>
				<Rod d="M64 112L30 62L6 120" w={11} />
				<Rod d="M58 128L22 104L2 172" w={11} />
				<Rod d="M66 144L38 146L24 190" w={11} />
			</Part>
			<Part to={[-30, 70, -80]}>
				<Edge d="M92 148L70 158L64 182L84 196L80 178L98 168z" />
			</Part>
		</Twin>
		<Part to={[0, 60, 30]}>
			<Shade d="M64 134H136L128 164L100 174L72 164z" />
			<Twin>
				<Eye d="M74 142L92 148L88 157L78 154z" />
				<Eye d="M92 160L97 163L95 168L91 166z" />
			</Twin>
		</Part>
		<Twin>
			<Part to={[-60, -70, -50]}>
				<Iron d="M98 56L70 64L46 92L38 136L66 146L98 138z" />
				<Edge d="M98 56L70 64L46 92L72 88L98 78z" />
				<Shade d="M58 104L74 100L76 116L60 120zM76 122L90 118L90 130L78 134z" />
			</Part>
		</Twin>
		<Part to={[0, -80, 0]}>
			<Fire d="M97 54H103L106 100L100 140L94 100z" />
		</Part>
	</>
);

// --- The bell. ---
export const Bell = () => (
	<>
		<Part to={[0, 80, 60]}>
			<Shade d="M90 140H110L122 176L100 196L78 176z" />
			<Fire d="M88 172L100 166L112 172L100 184z" />
		</Part>
		<Part to={[0, -90, -30]}>
			<Iron d="M14 8H186L194 30H6z" />
			<Edge d="M14 8H186L189 16H11z" />
			<Twin>
				<Shade d="M20 30H42L38 62L24 62z" />
			</Twin>
			<Shade d="M82 28H118L124 50H76z" />
		</Part>
		<Part to={[-60, 20, -50]}>
			<Iron d="M100 40H80L62 66L54 120L28 156H100z" />
			<Edge d="M80 40L62 66L54 120L68 118L78 68L92 40z" />
		</Part>
		<Part to={[60, 20, 50]}>
			<Shade d="M100 40H120L138 66L146 120L172 156H100z" />
		</Part>
		<Part to={[10, 50, 20]}>
			<Iron d="M40 138H160L176 160H24z" />
			<Edge d="M40 138H160L166 146H34z" />
			<Twin>
				<Eye d="M66 84L94 98L90 108L70 102z" />
			</Twin>
			<Seam d="M100 40L95 62L104 78L98 96M99 118L106 128L98 140L104 160" w={3.5} />
		</Part>
	</>
);

// --- Leeches: a neck of rings that ends in a mouth. ---
const RINGS: [number, number, number][] = [
	[118, 176, 56],
	[124, 154, 48],
	[122, 132, 42],
	[112, 112, 39],
];
const Worm = ({ t, fly }: { t?: string; fly: number }) => (
	<g transform={t}>
		{RINGS.map(([x, y, r], at) => (
			<Part key={y} to={[fly * (40 + at * 20), 50 - at * 30, fly * 60]}>
				<Iron d={`M${x - r} ${y}l8-14h${2 * r - 16}l8 14l-8 14h${16 - 2 * r}z`} />
				<Edge d={`M${x - r} ${y}l8-14h${2 * r - 16}l4 7h${10 - 2 * r}z`} />
			</Part>
		))}
		<Part to={[fly * -50, -80, fly * -90]}>
			<Iron d="M62 24L96 10L132 22L150 54L142 92L110 112L72 104L46 78L44 48z" />
			<Edge d="M62 24L96 10L132 22L150 54L128 40L92 28L62 42L44 48z" />
			<Pit d="M70 42L98 32L124 42L134 66L122 90L96 98L70 86L60 64z" />
			<Fire d="M82 54L98 48L113 54L119 68L112 81L97 86L82 79L75 66z" />
			<Edge d="M68 42L82 60L88 38zM96 32L102 54L112 38zM126 42L112 60L132 60zM134 70L114 74L124 90zM108 96L100 78L92 98zM74 90L84 74L64 74z" />
			<Eye d="M50 60L58 56L56 66zM140 58L147 60L142 68zM76 26L84 22L84 29zM112 20L120 24L112 27z" />
		</Part>
	</g>
);
const Slag = () => (
	<Part to={[0, 60, 0]}>
		<Shade d="M16 192L34 174L66 180L100 172L142 180L170 172L188 192z" />
		<Seam d="M30 186L62 187L96 181L140 187L172 182" w={4} />
	</Part>
);
export const Leech = () => (
	<>
		<Worm fly={1} />
		<Slag />
	</>
);
export const TwinLeech = () => (
	<>
		<Worm t="translate(82 8) scale(.68 .96)" fly={1} />
		<Worm t="translate(120 52) scale(-.72 .74)" fly={-1} />
		<Slag />
	</>
);

// --- Moths: the wings are the face. ---
const MothBody = () => (
	<Part to={[0, 80, 30]}>
		<Twin>
			<Rod d="M94 52L74 26L78 6" w={5} />
		</Twin>
		<Iron d="M84 58L100 44L116 58L120 100L112 150L100 184L88 150L80 100z" />
		<Edge d="M84 58L100 44L116 58L100 70z" />
		<Seam d="M88 108H112M90 124H110M93 140H107M96 156H104" w={3.5} />
		<Twin>
			<Eye d="M84 72L98 82L94 92L86 88z" />
		</Twin>
	</Part>
);
export const SootMoth = () => (
	<>
		<Twin>
			<Part to={[-90, -50, -50]}>
				<Iron d="M90 78L62 34L10 14L-4 56L16 92L44 112L90 112z" />
				<Edge d="M90 78L62 34L10 14L40 48z" />
				<Pit d="M18 40L54 52L66 78L36 76z" />
				<Eye d="M28 48L50 57L56 71L38 68z" />
			</Part>
			<Part to={[-80, 50, 40]}>
				<Shade d="M88 108L44 112L18 136L30 172L56 160L68 180L90 140z" />
				<Seam d="M80 118L52 128L38 150" w={3} />
			</Part>
		</Twin>
		<MothBody />
	</>
);
export const SmokeMoth = () => (
	<>
		<Twin>
			<Part to={[-90, 60, 40]}>
				<Shade d="M88 98L36 92L8 116L24 126L6 154L30 150L20 188L46 164L52 194L68 160L82 184L92 130z" />
				<Seam d="M78 112L46 120L30 140M80 124L62 142L58 164" w={3} />
			</Part>
			<Part to={[-90, -50, -60]}>
				<Iron d="M90 84L78 44L46 24L32 40L18 28L14 50L-2 50L12 78L4 92L40 98L90 104z" />
				<Edge d="M90 84L78 44L46 24L56 56z" />
				<Eye d="M22 62L62 70L74 82L40 80z" />
			</Part>
		</Twin>
		<MothBody />
	</>
);
export const CreviceMoth = () => (
	<>
		<Twin>
			<Part to={[-80, 0, -40]}>
				<Shade d="M44 58L26 40L30 88L12 96L30 122L16 144L36 156L34 190L62 176z" />
				<Iron d="M92 62L74 4L40 34L36 112L52 184L78 160L94 118z" />
				<Edge d="M92 62L74 4L40 34L64 60z" />
				<Pit d="M56 66L82 88L80 128L60 146L48 108z" />
				<Eye d="M60 80L74 96L72 122L62 132L56 106z" />
			</Part>
		</Twin>
		<MothBody />
	</>
);

// --- Wicks: a shroud of wax with a flame for a mind. ---
const Shroud = () => (
	<Part to={[0, 60, 20]}>
		<Iron d="M66 78L82 50H118L134 78L146 134L158 190L136 174L120 194L100 176L80 194L64 174L42 190L54 134z" />
		<Shade d="M118 50L134 78L146 134L158 190L136 174L126 130z" />
		<Edge d="M66 78L82 50H118L100 60L78 84L64 134L54 134z" />
	</Part>
);
const HoodFace = () => (
	<Part to={[20, -30, 60]}>
		<Pit d="M78 80L100 66L122 80L128 110L100 134L72 110z" />
		<Twin>
			<Eye d="M80 90L96 98L93 107L82 102z" />
		</Twin>
		<Fire d="M94 116L100 112L106 116L100 126z" />
	</Part>
);
export const WickGhost = () => (
	<>
		<Twin>
			<Part to={[-80, 20, -70]}>
				<Shade d="M62 92L34 106L18 146L30 140L32 154L44 144L62 132z" />
			</Part>
		</Twin>
		<Shroud />
		<Part to={[0, -90, 40]}>
			<Fire d="M100 50C82 48 78 32 86 18C88 24 91 25 93 24C91 12 98 4 104-6C107 6 118 14 118 30C118 42 112 50 100 50z" />
			<Shade d="M97 52L95 28H103L105 52z" />
		</Part>
		<HoodFace />
	</>
);
export const MeltedGhost = () => (
	<>
		<Part to={[-60, -70, -40]}>
			<Fire d="M46 88C36 84 34 74 42 62C46 70 58 70 54 82zM150 72C140 66 140 56 148 42C152 52 164 56 158 68zM98 52C84 46 84 32 96 14C100 28 114 32 108 46z" />
		</Part>
		<Part to={[-30, 60, -20]}>
			<Iron d="M30 96L62 84L78 52L120 50L136 78L166 74L172 110L166 130L190 152L198 190H4L10 158L32 138z" />
			<Edge d="M30 96L62 84L78 52L120 50L96 64L82 94L58 106L52 134L32 138z" />
			<Shade d="M166 130L190 152L198 190H130L150 160z" />
			<Edge d="M4 190L14 172L30 184L48 168L66 186L88 172L108 188L132 170L152 186L176 172L198 190z" />
		</Part>
		<Part to={[60, -20, 40]}>
			<Pit d="M70 84L104 72L132 88L134 122L104 146L74 132L62 108z" />
			<Eye d="M74 98L94 102L90 113L76 110zM108 104L128 96L126 108L111 114z" />
			<Fire d="M78 134L90 120L100 124L112 119L124 131L112 129L100 134L90 129z" />
		</Part>
	</>
);
export const WhiteGhost = () => (
	<>
		<Part to={[0, -90, 0]}>
			<Fire d="M66 70L52 34L72 46L78 6L96 34L106-8L118 34L132 12L132 48L150 36L134 72z" />
		</Part>
		<Twin>
			<Part to={[-90, -20, -50]}>
				<Iron d="M66 92L36 80L10 42L16 72L2 66L20 98L58 122z" />
			</Part>
		</Twin>
		<Shroud />
		<Part to={[0, 90, 20]}>
			<Fire d="M92 140L100 132L108 140L104 168L100 176L96 168z" />
		</Part>
		<HoodFace />
	</>
);
export const CagedGhost = () => (
	<>
		<Part to={[0, 0, 30]}>
			<Fire d="M100 34C120 60 142 76 142 112C142 144 124 166 100 166S58 144 58 112C58 76 80 60 100 34z" />
			<Pit d="M100 64C114 82 128 94 128 116C128 138 116 152 100 152S72 138 72 116C72 94 86 82 100 64z" />
			<Twin>
				<Eye d="M78 104L96 114L92 125L81 119z" />
			</Twin>
		</Part>
		<Twin>
			<Part to={[-90, 0, -40]}>
				<Rod d="M94 32L46 60V164" w={9} />
				<Rod d="M97 36L74 66V164" w={6} />
			</Part>
		</Twin>
		<Part to={[0, -90, 60]}>
			<Iron d="M88 10L100-2L112 10V22L132 38H68L88 22z" />
			<Edge d="M88 22H112L132 38H68z" />
		</Part>
		<Part to={[0, 80, -20]}>
			<Iron d="M34 160H166L176 192H24z" />
			<Edge d="M34 160H166L169 169H31z" />
			<Shade d="M82 148H118V182H82z" />
			<Fire d="M96 158H104L102 174H98z" />
		</Part>
	</>
);

// --- Hounds, in profile: the only things here that run. ---
const HoundBack = () => (
	<Part to={[60, 60, 60]}>
		<Shade d="M94 124L116 128L106 160L114 188H94L92 160z" />
		<Shade d="M136 122L162 118L158 150L148 164L154 188H134L138 160z" />
	</Part>
);
const HoundBody = ({ children }: { children?: ReactNode }) => (
	<>
		<Part to={[90, 20, 80]}>
			<Iron d="M144 76L178 78L192 104L186 136L176 156L186 188H162L160 158L146 134z" />
			<Edge d="M144 76L178 78L192 104L164 96z" />
		</Part>
		<Part to={[30, -50, 40]}>
			<Iron d="M60 82L96 64L152 74L164 106L150 128L112 134L78 134z" />
			<Edge d="M60 82L96 64L152 74L110 82z" />
			{children}
		</Part>
		<Part to={[-30, 60, -60]}>
			<Iron d="M66 108L100 108L92 146L98 188H72L74 150z" />
		</Part>
	</>
);
const HoundHead = ({ nod = 0, children }: { nod?: number; children?: ReactNode }) => (
	<Part to={[-90, -20, -80]}>
		<g transform={`rotate(${nod} 82 92)`}>
			<Fire d="M18 114L64 106L62 128L34 128z" />
			<Shade d="M18 126L26 120L34 126L42 119L50 125L64 114L72 122L60 142L30 142z" />
			{children}
			<Iron d="M82 74L58 60L38 76L6 96L2 114L18 112L26 120L32 111L44 118L50 109L72 112L88 98z" />
			<Edge d="M82 74L58 60L38 76L6 96L44 88z" />
			<Eye d="M34 92L56 82L52 95L40 98z" />
		</g>
	</Part>
);
export const ScrapHound = () => (
	<>
		<Part to={[90, -40, 90]}>
			<Rod d="M178 88L194 72L186 56" w={8} />
		</Part>
		<HoundBack />
		<HoundBody>
			<Shade d="M100 90L130 86L134 112L104 116z" />
			<Seam d="M100 90L130 86L134 112L104 116z" w={2.5} />
			<Pit d="M105 95l3-1v3zM124 92l3 0v3zM126 107l3 0v3zM108 110l3 0v3z" />
		</HoundBody>
		<HoundHead>
			<Shade d="M58 64L62 28L84 38L82 76z" />
			<Shade d="M50 68L40 50L56 58z" />
		</HoundHead>
	</>
);
const Ribs = () => <Seam d="M102 84L96 122M118 82L114 126M134 82L132 124M148 86L148 118" w={5} />;
const Tail = () => (
	<Part to={[90, -60, 90]}>
		<Shade d="M176 82L198 28L200 70L188 104z" />
	</Part>
);
export const AshHound = () => (
	<>
		<Tail />
		<HoundBack />
		<HoundBody>
			<Ribs />
		</HoundBody>
		<HoundHead>
			<Shade d="M52 66L74 16L84 74zM70 72L98 32L92 82z" />
		</HoundHead>
	</>
);
const Mane = () => (
	<Part to={[-10, -90, 40]}>
		<Shade d="M54 92L30 40L60 56L56 4L88 38L104-8L118 38L146 8L144 50L176 34L160 88z" />
		<Fire d="M68 84L70 38L90 60L104 22L116 58L138 34L138 78z" />
	</Part>
);
export const CinderWolf = () => (
	<>
		<Tail />
		<HoundBack />
		<Mane />
		<HoundBody>
			<Ribs />
		</HoundBody>
		<Part to={[-60, 80, -40]}>
			<Edge d="M70 178L58 192H76L80 182L82 192H94L98 178zM162 178L154 192H168L174 182L178 192H190L186 178z" />
		</Part>
		<HoundHead>
			<Shade d="M50 66L56 20L82 74z" />
		</HoundHead>
	</>
);
// A pack is three of one breed that still have to be told apart at a glance.
const EARS = [
	'M52 66L70 22L84 74zM70 72L92 38L92 82z',
	'M56 64L36 30L40 10L70 40L84 74z',
	'M54 66L58 44L70 52L74 30L84 48L90 82z',
];
const NODS = [0, 30, -20];
export const KennelHound = ({ index }: Who) => (
	<>
		{index % 3 !== 1 && <Tail />}
		<HoundBack />
		<HoundBody>
			{index % 3 === 0 && <Ribs />}
			{index % 3 === 1 && <Shade d="M96 74L150 78L158 104L146 120L104 124z" />}
			{index % 3 === 2 && <Seam d="M100 92L142 84M104 104L148 96M108 116L146 110" w={5} />}
		</HoundBody>
		<HoundHead nod={NODS[index % 3]}>
			<Shade d={EARS[index % 3]!} />
		</HoundHead>
		<Part to={[-40, 60, 90]}>
			<Edge d="M74 72L92 66L100 108L80 116z" />
			<Rod d="M88 112L96 128L88 142" w={5} />
		</Part>
	</>
);
export const PackHound = ({ index }: Who) => (
	<>
		<Tail />
		<HoundBack />
		{index % 3 !== 2 && (
			<Part to={[20, -90, 50]}>
				<Shade d="M84 74L104 24L112 70zM112 74L134 34L138 74zM138 78L160 48L160 84z" />
			</Part>
		)}
		<HoundBody>
			<Ribs />
		</HoundBody>
		<HoundHead nod={NODS[index % 3]}>
			<Shade d={EARS[index % 3]!} />
			{index % 3 === 2 && <Edge d="M44 80L20 52L14 24L36 44L62 64z" />}
		</HoundHead>
	</>
);

// --- Assayers: a mask hung on its own scale. ---
const Scale = ({ tilt = 0, children }: { tilt?: number; children?: ReactNode }) => (
	<>
		{[-1, 1].map((side) => {
			const x = 100 + side * 78;
			const y = 34 + side * tilt;
			return (
				<Part key={side} to={[side * 90, 40, side * 80]}>
					<Rod d={`M${x} ${y}L${x - 18} ${y + 74}M${x} ${y}L${x + 18} ${y + 74}`} w={3.5} />
					<Fire d={`M${x - 16} ${y + 76}l8-14l9 6l8-9l8 17z`} />
					<Iron d={`M${x - 26} ${y + 74}h52l-10 22h-32z`} />
					<Edge d={`M${x - 26} ${y + 74}h52l-3 7h-46z`} />
				</Part>
			);
		})}
		<Part to={[0, -90, 40]}>
			<Iron d={`M14 ${27 - tilt}L100 16L186 ${27 + tilt}V${41 + tilt}L100 40L14 ${41 - tilt}z`} />
			{children}
		</Part>
	</>
);
const AssayMask = ({ children }: { children?: ReactNode }) => (
	<>
		<Part to={[-50, 50, -40]}>
			<Edge d="M100 44H70L56 78L64 128L84 172L100 188z" />
		</Part>
		<Part to={[50, 50, 40]}>
			<Shade d="M100 44H130L144 78L136 128L116 172L100 188z" />
		</Part>
		<Part to={[0, 20, 10]}>{children}</Part>
	</>
);
const AssayFace = () => (
	<>
		<Pit d="M62 84L94 94L92 112L70 106zM138 84L106 94L108 112L130 106z" />
		<Eye d="M69 92L90 99L88 107L73 103zM131 92L110 99L112 107L127 103z" />
		<Seam d="M100 44V96L94 118L100 128V188" w={3} />
		<Fire d="M84 142H116L108 150H92z" />
	</>
);
export const Assayer = () => (
	<>
		<Scale />
		<AssayMask>
			<AssayFace />
		</AssayMask>
	</>
);
export const GoldAssayer = () => (
	<>
		<Scale tilt={11}>
			<Edge d="M66 48L58 2L80 20L100-6L120 20L142 2L134 48L100 38z" />
			<Fire d="M100 12L108 23L100 34L92 23z" />
		</Scale>
		<AssayMask>
			<AssayFace />
			<Seam d="M68 122L84 132M132 122L116 132M74 76L90 80M126 76L110 80" w={4} />
		</AssayMask>
	</>
);
export const BlindAssayer = () => (
	<>
		<Scale tilt={-13} />
		<AssayMask>
			<Seam d="M100 44V84M100 112V136" w={3} />
			<Seam d="M72 112L76 134M84 113L86 124M128 112L124 140M116 113L114 122" w={4.5} />
			<Pit d="M80 142L100 136L120 142L112 166L100 172L88 166z" />
			<Fire d="M86 146L100 142L114 146L108 160L100 164L92 160z" />
		</AssayMask>
		<Part to={[60, -20, 70]}>
			<Iron d="M50 78L150 74L152 98L158 134L144 128L140 104L52 110z" />
			<Edge d="M50 78L150 74L151 82L51 87z" />
		</Part>
	</>
);

// --- Frost. ---
export const FrostShard = () => (
	<>
		<Twin>
			<Part to={[-90, 20, -60]}>
				<Shade d="M58 180L4 118L14 84L70 142z" />
				<Edge d="M4 118L14 84L70 142L40 130z" />
			</Part>
			<Part to={[-60, -50, -40]}>
				<Iron d="M70 178L30 78L40 34L84 104L92 178z" />
				<Edge d="M30 78L40 34L84 104L56 92z" />
				<Seam d="M52 104L70 134L68 160" />
			</Part>
		</Twin>
		<Part to={[0, -80, 30]}>
			<Iron d="M100-2L132 56L128 146L100 190L72 146L68 56z" />
			<Edge d="M100-2L68 56L72 146L88 66z" />
			<Shade d="M100-2L132 56L128 146L114 66z" />
			<Twin>
				<Eye d="M74 84L96 98L92 110L78 102z" />
			</Twin>
			<Fire d="M100 116L108 130L100 158L92 130z" />
		</Part>
	</>
);
export const FrostHaze = () => (
	<>
		<Part to={[0, -80, 20]}>
			<Shade d="M2 6H198L190 40H10z" />
			<Edge d="M2 6H198L195 18H5z" />
		</Part>
		<Twin>
			<Part to={[-80, 60, -40]}>
				<Iron d="M8 34H34L26 132z" />
				<Edge d="M30 34H60L48 96z" />
			</Part>
		</Twin>
		<Part to={[0, 80, 30]}>
			<Iron d="M48 34H152L146 92L126 128L114 124L100 178L88 124L74 128L54 92z" />
			<Edge d="M48 34H152L149 60L100 52L51 60z" />
			<Twin>
				<Eye d="M62 72L94 86L88 98L66 90z" />
			</Twin>
			<Fire d="M82 106L100 100L118 106L108 116H92z" />
		</Part>
		<Part to={[-90, 10, 0]}>
			<Edge d="M-4 146L12 138H74L90 146L74 154H12z" />
			<Edge d="M66 184L82 176H148L164 184L148 192H82z" />
		</Part>
		<Part to={[90, 10, 0]}>
			<Edge d="M116 160L132 152H190L204 160L190 168H132z" />
			<Shade d="M10 172L22 166H58L70 172L58 178H22z" />
		</Part>
	</>
);
