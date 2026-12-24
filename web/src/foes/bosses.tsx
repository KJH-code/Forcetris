import { Edge, Eye, Fire, Iron, Part, Pit, Rod, Seam, Shade, Shell, Twin } from './kit';

// --- Wardens: things that are doors. ---
export const Underwarden = () => (
	<>
		<Part to={[90, -40, 70]}>
			<Rod d="M176 194V44" w={9} />
			<Iron d="M176-4L196 16V34L176 50L156 34V16zM176 12L168 20V30L176 36L184 30V20z" />
			<Edge d="M180 150H198V160H190V168H198V178H180z" />
		</Part>
		<Twin>
			<Part to={[-60, 60, -40]}>
				<Shade d="M58 146H96V190H48z" />
			</Part>
			<Part to={[-80, -20, -60]}>
				<Iron d="M18 96L54 78L70 108L58 150L26 158L10 130z" />
				<Edge d="M18 96L54 78L70 108L36 108z" />
			</Part>
		</Twin>
		<Part to={[0, 50, 20]}>
			<Iron d="M54 100H146L152 146L128 172H72L48 146z" />
			<Seam d="M66 150H134M72 160H128" />
		</Part>
		<Part to={[0, -90, -40]}>
			<Iron d="M52 48L72 20H128L148 48V104L124 126H76L52 104z" />
			<Edge d="M52 48L72 20H128L148 48L100 40z" />
			<Pit d="M100 44C114 44 122 54 122 65C122 74 117 80 111 84L120 120H80L89 84C83 80 78 74 78 65C78 54 86 44 100 44z" />
			<Eye d="M100 52C109 52 114 59 114 66C114 73 109 77 104 80L110 114H90L96 80C91 77 86 73 86 66C86 59 91 52 100 52z" />
			<Pit d="M60 58h6v6h-6zM134 58h6v6h-6zM60 92h6v6h-6zM134 92h6v6h-6z" />
		</Part>
	</>
);

export const Gatekeeper = () => (
	<>
		<Part to={[0, 0, 0]}>
			<Pit d="M52 66H148V176H52z" />
			<Shell until={2} bare={<Fire d="M58 176V96L78 116L86 80L100 108L116 76L124 116L142 92V176z" />}>
				<Fire d="M58 176V152L78 160L100 148L122 160L142 152V176z" />
			</Shell>
			<Twin>
				<Eye d="M60 88L94 102L88 118L64 108z" />
			</Twin>
		</Part>
		<Shell
			until={1}
			bare={
				<Part to={[0, 70, 20]}>
					<Rod d="M64 62V92L56 104M84 62V78M116 62V86L126 96M136 62V74" w={6} />
				</Part>
			}
		>
			<Part to={[0, 70, 20]}>
				<Rod d="M64 62V158M82 62V166M100 62V170M118 62V166M136 62V158" w={6} />
				<Rod d="M54 82H146M54 128H146" w={5} />
				<Edge d="M58 156H70L64 172zM76 164H88L82 180zM94 168H106L100 184zM112 164H124L118 180zM130 156H142L136 172z" />
			</Part>
		</Shell>
		<Part to={[0, -90, 20]}>
			<Iron d="M44 28H60V18H76V28H92V18H108V28H124V18H140V28H156L160 72L130 56H70L40 72z" />
			<Edge d="M44 28H156L158 40H42z" />
			<Fire d="M92 44H108L104 52H96z" />
		</Part>
		<Twin>
			<Part to={[-90, -20, -40]}>
				<Iron d="M2 40H12V28H24V40H34V28H46V40H56V186H2z" />
				<Edge d="M2 40H56V54H2z" />
				<Shade d="M44 54H56V186H44z" />
				<Fire d="M20 74H30V98L25 104L20 98z" />
			</Part>
			<Part to={[-90, 60, 50]}>
				<Edge d="M-4 128L32 118L52 134L50 162L28 172L-6 164z" />
				<Shade d="M4 146L48 142L50 162L28 172L-6 164z" />
				<Seam d="M8 150V162M20 148V166M34 147V166" w={2.5} />
			</Part>
		</Twin>
	</>
);

export const Forgemaster = () => (
	<>
		<Part to={[90, -60, 90]}>
			<Rod d="M172 188V58" w={10} />
			<Iron d="M136 14H202V58H136z" />
			<Edge d="M136 14H202V26H136z" />
			<Seam d="M144 40H194" w={4} />
		</Part>
		<Twin>
			<Part to={[-50, 60, -40]}>
				<Shade d="M50 156H96V192H42z" />
			</Part>
		</Twin>
		<Part to={[-80, 0, -60]}>
			<Shade d="M0 108H36L42 150L34 178H6L-6 148z" />
			<Iron d="M8 70L46 56L66 84L52 122L10 126L-6 100z" />
			<Edge d="M8 70L46 56L66 84L30 86z" />
		</Part>
		<Part to={[80, 20, 60]}>
			<Iron d="M192 70L154 56L134 84L148 122L186 128L200 100z" />
			<Edge d="M192 70L154 56L134 84L170 86z" />
			<Edge d="M156 122L188 120L192 146L160 150z" />
		</Part>
		<Part to={[0, 50, 20]}>
			<Iron d="M46 78H154L160 130L140 170H60L40 130z" />
			<Pit d="M64 112L76 98H124L136 112V152H64z" />
			<Fire d="M70 148V126L82 134L90 110L102 130L114 108L120 132L130 122V148z" />
			<Shell until={1}>
				<Rod d="M82 98V152M100 98V152M118 98V152" w={5} />
				<Rod d="M62 126H138" w={5} />
			</Shell>
		</Part>
		<Shell until={2} bare={<Seam d="M48 88L62 108L50 128M152 90L140 106L150 130" w={5} />}>
			<Part to={[0, 80, -30]}>
				<Edge d="M42 84L64 80L60 160L46 140zM158 84L136 80L140 160L154 140z" />
			</Part>
		</Shell>
		<Part to={[0, -90, 40]}>
			<Iron d="M22 18H172L186 30L146 50L134 88H66L58 54C42 50 30 38 22 18z" />
			<Edge d="M22 18H172L186 30L36 34z" />
			<Twin>
				<Eye d="M70 56L95 66L92 76L74 71z" />
			</Twin>
			<Shade d="M72 84H128L122 100L112 94L100 110L88 94L78 100z" />
		</Part>
	</>
);

export const VaultWarden = () => (
	<>
		<Twin>
			<Part to={[-60, 70, -50]}>
				<Shade d="M44 150L84 164L80 192H34z" />
			</Part>
			<Part to={[-90, 0, -40]}>
				<Iron d="M-4 72H30V128H-4z" />
				<Edge d="M-4 72H30V84H-4z" />
				<Fire d="M4 98H22V104H4z" />
			</Part>
		</Twin>
		<Part to={[0, 60, 30]}>
			<Iron d="M66 10H134L176 52V126L134 170H66L24 126V52z" />
			<Edge d="M66 10H134L176 52H160L128 24H72L40 52H24z" />
			<Shade d="M72 30H128L158 60V118L128 150H72L42 118V60z" />
		</Part>
		<Part to={[-60, -60, -90]}>
			<Seam d="M74 34H126L154 62V116L126 146H74L46 116V62z" w={4} />
			<Rod d="M100 34V146M50 62L150 118M150 62L50 118" w={9} />
			<Twin>
				<Edge d="M42 52L56 50L58 66L46 70zM42 112L46 110L58 114L56 130z" />
			</Twin>
			<Edge d="M92 24H108V40H92zM92 140H108V156H92z" />
		</Part>
		<Part to={[60, -40, 90]}>
			<Iron d="M82 58H118L136 78V102L118 122H82L64 102V78z" />
			<Edge d="M82 58H118L136 78L100 72L64 78z" />
			<Twin>
				<Eye d="M72 84L96 92L92 102L76 97z" />
			</Twin>
		</Part>
	</>
);

// --- Hammers: weight, and nothing but. ---
export const SlagFist = () => (
	<>
		<Part to={[0, 70, 20]}>
			<Shade d="M58 148H142L150 190H50z" />
			<Edge d="M50 160H150V174H50z" />
		</Part>
		<Part to={[0, 30, -10]}>
			<Iron d="M28 82H172L180 124L152 158H54L22 128z" />
			<Pit d="M30 96H170L164 126H40z" />
			<Twin>
				<Eye d="M44 104L94 114L88 126L56 120z" />
			</Twin>
		</Part>
		{[0, 1, 2, 3].map((n) => (
			<Part key={n} to={[n * 40 - 60, -80, n * 50 - 70]}>
				<g transform={`translate(${26 + n * 37} ${[30, 18, 20, 32][n]})`}>
					<Iron d="M0 34H36L34 66L26 74H10L2 66z" />
					<Edge d="M0 12L8 0H28L36 12V34L28 42H8L0 34z" />
					<Seam d="M8 52H28" />
				</g>
			</Part>
		))}
		<Part to={[-80, 30, -90]}>
			<Iron d="M10 92L30 84L42 112L116 118L138 130L130 150L104 154L40 150L14 132z" />
			<Edge d="M116 118L138 130L130 150L112 142zM10 92L30 84L42 112L24 116z" />
			<Seam d="M50 134L68 128L78 140L94 132" />
		</Part>
	</>
);

export const AnvilBreaker = () => (
	<>
		<Twin>
			<Part to={[-50, 70, -40]}>
				<Shade d="M60 150H94L92 190H48z" />
			</Part>
		</Twin>
		<Part to={[0, 40, 20]}>
			<Iron d="M44 66L100 48L156 66L150 124L126 164H74L50 124z" />
			<Shell
				until={1}
				bare={
					<>
						<Pit d="M78 92L124 86L132 118L114 152L84 148L70 116z" />
						<Fire d="M84 98L108 104L122 94L124 118L110 144L100 128L88 140L78 116z" />
					</>
				}
			>
				<Shade d="M66 92H134L126 108H116V124L130 142H70L84 124V108H74z" />
				<Seam d="M104 88L96 104L108 116L98 144" w={5} />
			</Shell>
		</Part>
		<Twin>
			<Part to={[-90, -20, -80]}>
				<Rod d="M52 74L24 92V120" w={20} />
				<Iron d="M20 52L58 40L72 68L54 88L22 86z" />
				<Edge d="M20 52L58 40L72 68L40 62z" />
				<Iron d="M-10 116H54V178L44 188H0L-10 178z" />
				<Edge d="M-10 116H54V130H-10z" />
				<Shell until={2} bare={<Fire d="M-2 146L12 138L20 152L34 142L46 154L34 168L20 162L6 170z" />}>
					<Seam d="M-4 172H48" w={5} />
				</Shell>
			</Part>
		</Twin>
		<Part to={[0, -90, 40]}>
			<Twin>
				<Edge d="M78 44L48 36L30 6L62 18L90 28z" />
			</Twin>
			<Iron d="M74 26H126L136 52L122 86L100 94L78 86L64 52z" />
			<Edge d="M74 26H126L136 52L100 44L64 52z" />
			<Twin>
				<Eye d="M72 54L95 62L92 71L76 67z" />
			</Twin>
			<Pit d="M84 78H116L108 88H92z" />
		</Part>
	</>
);

export const DropHammer = () => (
	<>
		<Part to={[0, 80, 10]}>
			<Shade d="M14 170H186L196 194H4z" />
			<Edge d="M14 170H186L190 178H10z" />
			<Fire d="M58 160H142L150 170H50z" />
		</Part>
		<Twin>
			<Part to={[-90, 0, -30]}>
				<Iron d="M16 24H44V172H16z" />
				<Edge d="M16 24H26V172H16z" />
				<Pit d="M32 44h6v6h-6zM32 74h6v6h-6zM32 104h6v6h-6zM32 134h6v6h-6z" />
			</Part>
		</Twin>
		<Part to={[0, -90, 20]}>
			<Iron d="M4 2H196V32H4z" />
			<Edge d="M4 2H196V12H4z" />
			<Rod d="M82 32V66M118 32V66" w={10} />
		</Part>
		<Part to={[0, 50, 50]}>
			<Iron d="M50 58H150V118L164 146H36L50 118z" />
			<Edge d="M50 58H150V72H50z" />
			<Shade d="M50 118H150L164 146H36z" />
			<Twin>
				<Eye d="M58 84L95 97L90 110L64 102z" />
			</Twin>
			<Seam d="M52 130H148" w={5} />
		</Part>
	</>
);

export const WhiteWeight = () => (
	<>
		<Part to={[0, -90, 60]}>
			<Iron d="M76 0H124L144 22V44L124 64H76L56 44V22zM84 16L72 28V40L84 50H116L128 40V28L116 16z" />
			<Edge d="M76 0H124L144 22L130 26L118 14H82L70 26L56 22z" />
		</Part>
		<Part to={[-70, 30, -30]}>
			<Iron d="M100 56H56L4 178L16 194H100z" />
			<Edge d="M56 56L4 178L24 178L72 56z" />
		</Part>
		<Part to={[70, 30, 30]}>
			<Shade d="M100 56H144L196 178L184 194H100z" />
		</Part>
		<Part to={[0, 50, 0]}>
			<Edge d="M62 56H138L142 68H58z" />
			<Seam d="M26 166H174" w={6} />
			<Pit d="M44 98L94 112L90 132L52 122zM156 98L106 112L110 132L148 122z" />
			<Eye d="M54 107L88 117L85 126L58 119zM146 107L112 117L115 126L142 119z" />
			<Seam d="M100 72V104M100 140V160" w={4} />
		</Part>
	</>
);

// --- Furnaces. ---
export const DeepKiln = () => (
	<>
		<Part to={[-30, -90, -60]}>
			<Shade d="M42 60L38 18H62L66 50zM138 50L142 12H164L160 62z" />
			<Edge d="M34 10H66V22H34zM138 4H168V16H138z" />
			<Fire d="M40 10L46-4L52 4L58-6L62 10zM144 4L150-8L157 0L163-8L164 4z" />
			<Iron d="M86 36L82-2H118L114 36z" />
			<Edge d="M76-6H124V8H76z" />
		</Part>
		<Twin>
			<Part to={[-70, 70, -50]}>
				<Shade d="M20 164H72L66 194H12z" />
			</Part>
			<Part to={[-80, -20, -50]}>
				<Iron d="M100 28L62 38L30 72L12 124L14 172H100z" />
				<Edge d="M100 28L62 38L30 72L52 76L74 56L100 48z" />
				<Shell until={1} bare={<Fire d="M20 108L40 94L48 114L36 132L46 150L22 160z" />}>
					<Shade d="M22 100L48 94L46 112L18 118zM18 124L44 120L42 140L16 144z" />
				</Shell>
			</Part>
		</Twin>
		<Part to={[0, 40, 0]}>
			<Pit d="M46 172V126L62 98H138L154 126V172z" />
			<Fire d="M54 172V140L68 152L78 114L92 144L104 108L116 146L128 116L136 150L146 138V172z" />
			<Shell until={2}>
				<Edge d="M50 116L62 98H74L68 132zM82 98H98L90 136zM104 98H120L112 134zM128 98H138L150 116L134 132z" />
				<Edge d="M52 172L62 144L74 172zM80 172L92 142L104 172zM108 172L120 144L130 172zM132 172L142 146L150 172z" />
			</Shell>
			<Twin>
				<Eye d="M54 66L92 78L86 91L62 85z" />
			</Twin>
		</Part>
	</>
);

export const BellowsTitan = () => (
	<>
		<Twin>
			<Part to={[-50, 70, -40]}>
				<Shade d="M52 160H92V194H42z" />
			</Part>
			<Part to={[-90, 10, -60]}>
				<Shade d="M0 92H34L30 134H-2z" />
				<Iron d="M-10 130H36L46 158L36 190H26L22 176L16 192H6L4 176L-4 188L-14 160z" />
				<Edge d="M-10 130H36L40 142H-12z" />
				<Iron d="M-6 66L22 30L64 42L58 86L18 102z" />
				<Edge d="M-6 66L22 30L64 42L26 58z" />
				<Fire d="M20 32L22 0L32 14L40-8L46 36z" />
			</Part>
		</Twin>
		{[0, 1, 2, 3].map((n) => (
			<Part key={n} to={[n % 2 ? 80 : -80, n * 30 - 20, n % 2 ? 40 : -40]}>
				<Seam d={`M58 ${78 + n * 25}H142`} w={9} />
				<Iron d={`M62 ${56 + n * 25}H138L${162 - n * 3} ${67 + n * 25}L138 ${78 + n * 25}H62L${38 + n * 3} ${67 + n * 25}z`} />
				<Edge d={`M62 ${56 + n * 25}H138L${162 - n * 3} ${67 + n * 25}H${38 + n * 3}z`} />
			</Part>
		))}
		<Shell
			until={1}
			bare={
				<Part to={[0, 60, 0]}>
					<Fire d="M100 64L118 92L110 112L122 134L100 158L80 136L90 114L80 90z" />
				</Part>
			}
		>
			<Part to={[0, 60, 0]}>
				<Edge d="M88 54H112V160L100 170L88 160z" />
				<Pit d="M96 68h8v8h-8zM96 96h8v8h-8zM96 124h8v8h-8z" />
			</Part>
		</Shell>
		<Part to={[0, -90, 50]}>
			<Shell until={2} bare={<Fire d="M66 22L74-10L88 8L100-14L112 8L128-10L134 22z" />}>
				<Edge d="M64 26L58-2L82 10L100-8L118 10L142-2L136 26z" />
			</Shell>
			<Iron d="M62 20H138L134 52L118 60L112 86H88L82 60L66 52z" />
			<Edge d="M62 20H138L136 32H64z" />
			<Eye d="M70 38L93 45L90 53L74 50zM130 38L107 45L110 53L126 50z" />
			<Fire d="M92 74H108L106 84H94z" />
		</Part>
	</>
);

// --- Tricksters: masks, lamps, webs. ---
export const Lamplighter = () => (
	<>
		<Part to={[-20, 60, -20]}>
			<Iron d="M58 82L88 66L112 82L128 134L140 192H28L42 134z" />
			<Edge d="M58 82L88 66L78 100L60 150L42 134z" />
			<Shade d="M112 82L128 134L140 192H108L100 130z" />
			<Seam d="M84 116L78 146L86 186" />
		</Part>
		<Part to={[90, -40, 70]}>
			<Rod d="M136 194V24L150 8H176V28" w={7} />
			<Shade d="M100 100L142 96L146 112L106 118z" />
		</Part>
		<Part to={[90, 40, -60]}>
			<Iron d="M176 24L196 42H156z" />
			<Eye d="M162 48H190L186 84H166z" />
			<Rod d="M160 42L164 90M192 42L188 90M176 44V88" w={4} />
			<Iron d="M158 86H194L186 98H166z" />
		</Part>
		<Part to={[-80, -70, -70]}>
			<Shade d="M40 80L50 30L80 8L112 26L122 64L108 88L70 92z" />
			<Edge d="M40 80L50 30L80 8L112 26L84 28L62 48z" />
			<Iron d="M58 50L82 38L102 50L100 78L84 86L6 108L56 76z" />
			<Eye d="M64 58L80 56L78 68L68 70z" />
			<Seam d="M20 101L58 84L84 78" w={2.5} />
		</Part>
	</>
);

export const RustWeaver = () => (
	<>
		<Part to={[0, 0, 0]}>
			<Seam d="M20 60L100 38L180 60M10 110L70 84M190 110L130 84M32 24L56 74M168 24L144 74M100 0V40M4 154L60 116M196 154L140 116" w={1.6} />
		</Part>
		<Twin>
			<Part to={[-90, -30, -60]}>
				<Rod d="M72 88L36 14L-4 106" w={10} />
				<Rod d="M66 104L14 58L-8 176" w={10} />
			</Part>
			<Part to={[-80, 60, -40]}>
				<Rod d="M70 122L32 104L20 192" w={10} />
				<Rod d="M78 134L52 142L48 194" w={9} />
			</Part>
		</Twin>
		<Part to={[0, -90, 40]}>
			<Shade d="M70 26L100 4L130 26L142 68L126 104H74L58 68z" />
			<Shell until={1} bare={<Fire d="M100 10L124 32L112 54L128 80L100 100L72 80L88 54L76 32z" />}>
				<Edge d="M70 26L100 4L130 26L100 34z" />
				<Fire d="M84 42H116L104 58L116 76H84L96 58z" />
			</Shell>
		</Part>
		<Part to={[0, 60, -30]}>
			<Iron d="M60 94L100 80L140 94L148 122L128 154L100 166L72 154L52 122z" />
			<Shell until={2} bare={<Seam d="M100 82L92 100L104 112M62 98L74 108M138 98L128 108" w={5} />}>
				<Edge d="M60 94L100 80L140 94L148 122L100 106L52 122z" />
			</Shell>
			<Twin>
				<Eye d="M60 118L88 130L84 141L66 134z" />
				<Eye d="M90 114L97 117L95 124L89 121z" />
				<Eye d="M70 106L79 108L77 114L70 112z" />
				<Edge d="M92 154L70 160L66 184L86 198L82 180L98 172z" />
			</Twin>
		</Part>
	</>
);

export const EmberSophist = () => (
	<>
		<Twin>
			<Part to={[-80, 60, -50]}>
				<Shade d="M96 126L22 146L4 192H96z" />
				<Edge d="M96 118L62 116L30 132L52 136L34 154L64 150L58 172L84 158L96 168z" />
			</Part>
			<Part to={[-90, -40, -60]}>
				<Rod d="M58 128L30 116" w={6} />
			</Part>
		</Twin>
		<Part to={[-90, -30, -70]}>
			<Iron d="M8 34L52 20L68 56L58 104L34 122L10 96L0 62z" />
			<Edge d="M8 34L52 20L68 56L32 48L0 62z" />
			<Fire d="M10 68L30 62L28 72L14 76zM38 60L56 56L54 66L40 70zM16 88L36 98L54 82L46 104L30 108z" />
		</Part>
		<Part to={[90, -30, 70]}>
			<Iron d="M192 34L148 20L132 56L142 104L166 122L190 96L200 62z" />
			<Edge d="M192 34L148 20L132 56L168 48L200 62z" />
			<Fire d="M190 62L170 70L172 78L188 72zM162 68L144 60L146 70L160 76zM184 104L164 88L146 102L152 110L164 100L178 110z" />
		</Part>
		<Part to={[0, -60, 30]}>
			<Iron d="M66 22L100 6L134 22L144 74L126 124L100 148L74 124L56 74z" />
			<Edge d="M66 22L100 6L134 22L100 30L84 78L86 126L74 124L56 74z" />
			<Twin>
				<Eye d="M64 64L94 74L90 86L70 82z" />
			</Twin>
			<Seam d="M100 30V52L92 62M82 108L118 104" w={3.5} />
			<Fire d="M100 34L107 45L100 56L93 45z" />
		</Part>
	</>
);

// --- Cold ones. ---
export const Quenchguard = () => (
	<>
		<Part to={[90, -60, 60]}>
			<Rod d="M172 194V40" w={8} />
			<Edge d="M172-8L188 30L172 62L156 30z" />
			<Fire d="M172 12L178 30L172 44L166 30z" />
		</Part>
		<Twin>
			<Part to={[-50, 70, -40]}>
				<Shade d="M62 150H98V192H52z" />
			</Part>
			<Part to={[-80, -30, -60]}>
				<Iron d="M26 78L62 62L80 90L60 118L24 112z" />
				<Edge d="M26 78L62 62L80 90L46 88zM30 78L22 46L44 70zM48 68L48 38L62 64z" />
			</Part>
		</Twin>
		<Part to={[0, -90, 40]}>
			<Edge d="M88 28L74-6L98 12L112-10L118 28z" />
			<Iron d="M70 38L88 20H118L134 38L130 76L102 92L74 76z" />
			<Pit d="M76 46H128L124 62H106L102 82L98 62H80z" />
			<Eye d="M80 50L98 54L96 61H84zM124 50L106 54L108 61H120z" />
		</Part>
		<Part to={[-60, 50, -30]}>
			<Iron d="M36 84L88 72L140 84V136L120 172L88 194L56 172L36 136z" />
			<Edge d="M36 84L88 72L140 84L128 94L88 85L48 94V132L66 164L88 180V194L56 172L36 136z" />
			<Seam d="M88 100V164M60 116L116 148M116 116L60 148" w={6} />
			<Seam d="M80 104L88 112L96 104M80 160L88 152L96 160" w={4} />
		</Part>
	</>
);

export const FrostCantor = () => (
	<>
		{[
			[12, 70],
			[34, 40],
			[56, 12],
			[78, -6],
			[104, -6],
			[126, 12],
			[148, 40],
			[170, 70],
		].map(([x, y], at) => (
			<Part key={x} to={[(at - 3.5) * 26, -60, (at - 3.5) * 22]}>
				{at % 2 ? <Iron d={`M${x} ${y}h18V176h-18z`} /> : <Shade d={`M${x} ${y}h18V176h-18z`} />}
				<Edge d={`M${x! - 2} ${y}h22v8h-22z`} />
				<Fire d={`M${x! + 5} ${y! + 22}h8l-4 12z`} />
			</Part>
		))}
		<Part to={[0, 60, 10]}>
			<Iron d="M62 112L100 96L138 112L152 158L172 194H28L48 158z" />
			<Edge d="M62 112L100 96L138 112L100 124z" />
			<Shade d="M100 124L138 112L152 158L172 194H110z" />
		</Part>
		<Part to={[0, -70, -40]}>
			<Iron d="M66 58L100 34L134 58L138 112L118 148L100 158L82 148L62 112z" />
			<Edge d="M66 58L100 34L134 58L100 60z" />
			<Twin>
				<Eye d="M68 78L94 74L92 82L72 88z" />
			</Twin>
			<Pit d="M100 92L118 104L116 132L100 148L84 132L82 104z" />
			<Fire d="M100 100L111 108L109 129L100 139L91 129L89 108z" />
		</Part>
	</>
);

export const QuenchChoir = () => (
	<>
		<Part to={[0, 80, 0]}>
			<Shade d="M-2 194L14 150H186L202 194z" />
			<Edge d="M8 194L18 168L30 194zM40 194L52 160L64 194zM136 194L148 160L160 194zM170 194L182 168L192 194z" />
		</Part>
		<Twin>
			<Part to={[-90, 0, -50]}>
				<Iron d="M2 100L18 58L44 40L70 60L80 104L72 156L42 176L10 156z" />
				<Shell until={1} bare={<Seam d="M20 62L34 76L26 90M66 64L54 74" w={5} />}>
					<Edge d="M2 100L18 58L44 40L70 60L80 104L62 80L42 66L20 82z" />
					<Edge d="M22 58L16 26L36 46L44 14L54 46L68 34L66 60L44 42z" />
				</Shell>
				<Eye d="M14 96L36 102L32 111L18 108zM70 96L50 102L53 111L66 108z" />
				<Pit d="M42 118L58 130L54 154L42 164L28 154L26 130z" />
				<Fire d="M42 124L52 132L49 150L42 156L34 150L32 132z" />
			</Part>
		</Twin>
		<Part to={[0, -80, 20]}>
			<Iron d="M54 78L68 34L100 10L132 34L146 78L138 140L100 170L62 140z" />
			<Shell until={2} bare={<Fire d="M100 14L112 32L104 46L114 60L100 70L88 58L96 44L88 30z" />}>
				<Edge d="M54 78L68 34L100 10L132 34L146 78L126 56L100 40L74 56z" />
				<Edge d="M70 36L62-6L86 18L100-14L114 18L138-6L130 36L100 12z" />
			</Shell>
			<Twin>
				<Eye d="M64 72L94 82L90 94L70 88z" />
			</Twin>
			<Pit d="M100 98L122 112L116 142L100 158L84 142L78 112z" />
			<Fire d="M100 106L114 116L110 138L100 149L90 138L86 116z" />
		</Part>
	</>
);

// --- What the road was leading to. ---
export const ForgeHeart = () => (
	<>
		<Part to={[-60, -90, -40]}>
			<Rod d="M72 52L58 24L22 18V-6" w={18} />
			<Rod d="M94 46V-8" w={20} />
			<Edge d="M8-10H36V4H8zM78-10H110V6H78z" />
		</Part>
		<Part to={[70, -90, 50]}>
			<Rod d="M122 52L134 22L176 26V-2" w={18} />
			<Edge d="M162-10H190V4H162z" />
		</Part>
		<Part to={[0, 0, 0]}>
			<Fire d="M100 58L128 40L164 50L184 88L172 130L136 168L100 194L64 168L28 130L16 88L36 50L72 40z" />
		</Part>
		<Shell until={2}>
			<Part to={[-80, 20, -50]}>
				<Iron d="M96 62L70 38L34 48L12 88L26 132L62 172L76 178L70 148L84 124L70 100z" />
				<Edge d="M96 62L70 38L34 48L12 88L36 74L66 64z" />
				<Shade d="M26 132L62 172L76 178L70 148L52 138z" />
			</Part>
		</Shell>
		<Shell until={1}>
			<Part to={[80, 20, 50]}>
				<Iron d="M104 62L130 38L166 48L188 88L174 132L138 172L124 178L130 148L116 124L130 100z" />
				<Edge d="M104 62L130 38L166 48L188 88L164 74L134 64z" />
				<Shade d="M174 132L138 172L124 178L130 148L148 138z" />
			</Part>
		</Shell>
		<Shell until={1} bare={<Rod d="M112 58L176 72M120 178L166 144M182 96L148 110" w={7} />}>
			<Part to={[0, 60, 20]}>
				<Rod d="M20 100L62 112M180 100L138 112M60 164L82 146M140 164L118 146" w={7} />
			</Part>
		</Shell>
		<Part to={[0, 60, 90]}>
			<Pit d="M100 72L132 112L100 160L68 112z" />
			<Eye d="M100 84L123 112L100 146L77 112z" />
			<Pit d="M100 90L107 112L100 138L93 112z" />
		</Part>
	</>
);

const COALS: [number, number, number, number, number][] = [
	[30, 168, 0.94, -6, -80],
	[170, 168, 0.94, 8, 80],
	[100, 172, 1.04, 0, 10],
	[60, 122, 1, -8, -60],
	[140, 122, 1, 8, 60],
];
const Coal = ({ open }: { open: boolean }) => (
	<>
		<Iron d="M-34-8L-20-30L8-34L30-20L36 6L22 26L-12 30L-32 16z" />
		{open ? <Seam d="M-24-24L-8-14L-14-4M24-20L10-12L16-2" w={5} /> : <Edge d="M-34-8L-20-30L8-34L30-20L36 6L6-14z" />}
		<Eye d="M-24-8L-4 0L-7 8L-20 4zM24-8L6 0L9 8L20 4z" />
		<Fire d="M-14 14L0 9L14 14L8 24H-8z" />
	</>
);
export const ChorusOfCoals = () => (
	<>
		<Part to={[0, -60, 0]}>
			<Fire d="M44 92L30 54L52 66L56 24L78 44L100-16L122 44L146 20L148 66L172 52L156 92z" />
			<Fire d="M20 188L26 140L58 90H142L174 140L180 188z" />
		</Part>
		{COALS.map(([x, y, size, turn, fly], at) => (
			<Part key={x} to={[fly, 40 - at * 14, fly]}>
				<g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
					<Shell until={at < 3 ? 1 : 2} bare={<Coal open />}>
						<Coal open={false} />
					</Shell>
				</g>
			</Part>
		))}
		<Part to={[0, -90, 40]}>
			<Edge d="M66 52L58 8L80 28L100 0L120 28L142 8L134 52L100 40z" />
			<g transform="translate(100 72) scale(1.22)">
				<Coal open={false} />
			</g>
		</Part>
	</>
);
