import { Edge, Eye, Fire, Grown, Iron, Part, Pit, Rod, Seam, Shade, Shell, Twin } from './kit';

// A miniboss turns once and a boss twice, and each time it is another animal:
// what it wore is off (`Shell`), and what it was holding in is out (`Grown`).
// Told apart by outline alone, so what is new is big and sticks out.

// --- Wardens: things that are doors. ---
export const Underwarden = () => (
	<>
		<Grown at={1}>
			<Part to={[0, -90, 0]}>
				<Fire d="M70 60L58 6L78 26L86-14L100 14L114-14L122 26L142 6L130 60z" />
			</Part>
			<Twin>
				<Part to={[-90, -60, -70]}>
					<Iron d="M60 38L6-8L-12 44L-4 92L52 106z" />
					<Edge d="M6-8L-12 44L-4 92L8 84L4 46L16 12z" />
					<Pit d="M20 34h7v7h-7zM16 70h7v7h-7z" />
				</Part>
			</Twin>
		</Grown>
		<Shell until={1}>
			<Part to={[90, -40, 70]}>
				<Rod d="M176 194V44" w={9} />
				<Iron d="M176-4L196 16V34L176 50L156 34V16zM176 12L168 20V30L176 36L184 30V20z" />
				<Edge d="M180 150H198V160H190V168H198V178H180z" />
			</Part>
		</Shell>
		<Twin>
			<Part to={[-60, 60, -40]}>
				<Shade d="M58 146H96V190H48z" />
			</Part>
			<Shell
				until={1}
				bare={
					<Part to={[-80, -20, -60]}>
						<Edge d="M8 150L-14 190L12 176L20 196L34 176L52 190L56 150z" />
						<Iron d="M22 104L58 92L70 116L62 158L6 166L-4 134z" />
						<Fire d="M4 142L52 134L50 142L6 150z" />
					</Part>
				}
			>
				<Part to={[-80, -20, -60]}>
					<Iron d="M18 96L54 78L70 108L58 150L26 158L10 130z" />
					<Edge d="M18 96L54 78L70 108L36 108z" />
				</Part>
			</Shell>
		</Twin>
		<Part to={[0, 50, 20]}>
			<Iron d="M54 100H146L152 146L128 172H72L48 146z" />
			<Seam d="M66 150H134M72 160H128" />
		</Part>
		<Shell
			until={1}
			bare={
				<Part to={[0, -90, -40]}>
					<Iron d="M66 44L84 26H116L134 44V98L118 132H82L66 98z" />
					<Edge d="M66 44L84 26H116L134 44L100 56z" />
					<Twin>
						<Eye d="M70 60L96 72L92 84L73 76z" />
					</Twin>
					<Pit d="M76 92H124L116 126H84z" />
					<Fire d="M82 98H118L112 121H88z" />
					<Edge d="M80 92L86 108L92 92zM94 92L100 110L106 92zM108 92L114 108L120 92z" />
				</Part>
			}
		>
			<Part to={[0, -90, -40]}>
				<Iron d="M52 48L72 20H128L148 48V104L124 126H76L52 104z" />
				<Edge d="M52 48L72 20H128L148 48L100 40z" />
				<Pit d="M100 44C114 44 122 54 122 65C122 74 117 80 111 84L120 120H80L89 84C83 80 78 74 78 65C78 54 86 44 100 44z" />
				<Eye d="M100 52C109 52 114 59 114 66C114 73 109 77 104 80L110 114H90L96 80C91 77 86 73 86 66C86 59 91 52 100 52z" />
				<Pit d="M60 58h6v6h-6zM134 58h6v6h-6zM60 92h6v6h-6zM134 92h6v6h-6z" />
			</Part>
		</Shell>
	</>
);

const Tower = ({ broken = false }: { broken?: boolean }) => (
	<>
		{broken ? <Iron d="M2 40L-6 12L14 30L24 2L34 30L52 8L56 40V186H2z" /> : <Iron d="M2 40H12V28H24V40H34V28H46V40H56V186H2z" />}
		<Edge d="M2 40H56V54H2z" />
		<Shade d="M44 54H56V186H44z" />
		<Fire d="M20 74H30V98L25 104L20 98z" />
	</>
);
const Gauntlet = () => (
	<>
		<Edge d="M-4 128L32 118L52 134L50 162L28 172L-6 164z" />
		<Shade d="M4 146L48 142L50 162L28 172L-6 164z" />
		<Seam d="M8 150V162M20 148V166M34 147V166" w={2.5} />
	</>
);
export const Gatekeeper = () => (
	<>
		<Shell until={2}>
			<Part to={[0, 0, 0]}>
				<Pit d="M52 66H148V176H52z" />
				<Shell until={1} bare={<Fire d="M58 176V122L72 138L84 108L100 134L116 108L128 138L142 122V176z" />}>
					<Fire d="M58 176V152L78 160L100 148L122 160L142 152V176z" />
				</Shell>
				<Twin>
					<Eye d="M60 88L94 102L88 118L64 108z" />
				</Twin>
			</Part>
		</Shell>
		<Shell until={1}>
			<Part to={[0, 70, 20]}>
				<Rod d="M64 62V158M82 62V166M100 62V170M118 62V166M136 62V158" w={6} />
				<Rod d="M54 82H146M54 128H146" w={5} />
				<Edge d="M58 156H70L64 172zM76 164H88L82 180zM94 168H106L100 184zM112 164H124L118 180zM130 156H142L136 172z" />
			</Part>
			<Part to={[0, -90, 20]}>
				<Iron d="M44 28H60V18H76V28H92V18H108V28H124V18H140V28H156L160 72L130 56H70L40 72z" />
				<Edge d="M44 28H156L158 40H42z" />
				<Fire d="M92 44H108L104 52H96z" />
			</Part>
		</Shell>
		{/* The gate was teeth all along. */}
		<Shell until={2}>
			<Grown at={1}>
				<Twin>
					<Part to={[-60, -90, -40]}>
						<Iron d="M98 70L92 34L66-14L62 22L40 34L44 74L62 64z" />
						<Edge d="M92 34L66-14L62 22L72 44z" />
						<Edge d="M50 64L58 104L70 62zM74 62L82 94L92 66z" />
					</Part>
					<Part to={[-40, 80, 30]}>
						<Edge d="M50 186L60 142L72 186zM74 188L84 152L96 188z" />
					</Part>
				</Twin>
			</Grown>
		</Shell>
		{/* And this is what stood behind it. */}
		<Grown at={2}>
			<Part to={[0, -90, 20]}>
				<Fire d="M50 186L58 116L34 74L62 84L56 22L82 54L100-18L118 54L144 22L138 84L166 74L142 116L150 186z" />
				<Shade d="M66 186L74 152L88 168L100 146L112 168L126 152L134 186z" />
				<Shade d="M64 66L100 88L136 66L132 112L118 128H82L68 112z" />
				<Twin>
					<Eye d="M70 80L97 96L92 109L74 102z" />
				</Twin>
				<Edge d="M80 120L87 144L94 122zM106 122L113 144L120 120z" />
			</Part>
		</Grown>
		<Twin>
			<Shell
				until={2}
				bare={
					<>
						<Part to={[-90, -20, -40]}>
							<g transform="rotate(-6 56 186)">
								<Tower broken />
							</g>
						</Part>
						<Part to={[-90, 60, 50]}>
							<g transform="translate(4 -84)">
								<Gauntlet />
							</g>
						</Part>
					</>
				}
			>
				<Part to={[-90, -20, -40]}>
					<Shell until={1} bare={<Tower broken />}>
						<Tower />
					</Shell>
				</Part>
				<Part to={[-90, 60, 50]}>
					<Gauntlet />
				</Part>
			</Shell>
		</Twin>
	</>
);

const Sledge = () => (
	<>
		<Rod d="M172 188V58" w={10} />
		<Iron d="M136 14H202V58H136z" />
		<Edge d="M136 14H202V26H136z" />
		<Seam d="M144 40H194" w={4} />
	</>
);
export const Forgemaster = () => (
	<>
		<Shell
			until={1}
			bare={
				<Grown at={1}>
					<Part to={[90, -60, 90]}>
						<g transform="translate(24 -34) rotate(14 172 120) scale(.94)">
							<Sledge />
						</g>
					</Part>
				</Grown>
			}
		>
			<Part to={[90, -60, 90]}>
				<Sledge />
			</Part>
		</Shell>
		<Grown at={2}>
			<Part to={[-90, -60, -90]}>
				<g transform="translate(200 0) scale(-1 1) translate(24 -34) rotate(14 172 120) scale(.94)">
					<Sledge />
				</g>
			</Part>
			<Part to={[0, -90, 0]}>
				<Fire d="M62 60L48 4L74 22L84-18L100 8L116-18L126 22L152 4L138 60z" />
			</Part>
		</Grown>
		<Twin>
			<Part to={[-50, 60, -40]}>
				<Shade d="M50 156H96V192H42z" />
			</Part>
		</Twin>
		<Shell
			until={2}
			bare={
				<Part to={[-80, 0, -60]}>
					<Iron d="M0 60L38 72L62 96L48 122L16 110L-10 82z" />
					<Edge d="M0 60L38 72L62 96L30 90L-10 82z" />
				</Part>
			}
		>
			<Part to={[-80, 0, -60]}>
				<Shade d="M0 108H36L42 150L34 178H6L-6 148z" />
				<Iron d="M8 70L46 56L66 84L52 122L10 126L-6 100z" />
				<Edge d="M8 70L46 56L66 84L30 86z" />
			</Part>
		</Shell>
		<Shell
			until={1}
			bare={
				<Part to={[80, 20, 60]}>
					<Iron d="M200 60L162 72L138 96L152 122L184 110L210 82z" />
					<Edge d="M200 60L162 72L138 96L170 90L210 82z" />
				</Part>
			}
		>
			<Part to={[80, 20, 60]}>
				<Iron d="M192 70L154 56L134 84L148 122L186 128L200 100z" />
				<Edge d="M192 70L154 56L134 84L170 86z" />
				<Edge d="M156 122L188 120L192 146L160 150z" />
			</Part>
		</Shell>
		<Part to={[0, 50, 20]}>
			<Iron d="M46 78H154L160 130L140 170H60L40 130z" />
			<Shell
				until={1}
				bare={
					<Shell
						until={2}
						bare={
							<>
								<Pit d="M54 96L74 84H126L146 96L148 142L132 164H68L52 142z" />
								<Fire d="M60 148L58 104L74 122L84 90L100 116L116 90L126 122L142 104L140 148L128 158H72z" />
							</>
						}
					>
						<Pit d="M58 106L74 90H126L142 106V156H58z" />
						<Fire d="M64 152V118L78 130L88 100L102 126L116 98L122 130L136 116V152z" />
					</Shell>
				}
			>
				<Pit d="M64 112L76 98H124L136 112V152H64z" />
				<Fire d="M70 148V126L82 134L90 110L102 130L114 108L120 132L130 122V148z" />
				<Rod d="M82 98V152M100 98V152M118 98V152" w={5} />
				<Rod d="M62 126H138" w={5} />
			</Shell>
		</Part>
		<Shell until={1}>
			<Part to={[0, 80, -30]}>
				<Edge d="M42 84L64 80L60 160L46 140zM158 84L136 80L140 160L154 140z" />
			</Part>
		</Shell>
		<Shell
			until={2}
			bare={
				<Twin>
					<Part to={[-70, -70, -50]}>
						<Iron d="M96 42L88 96L66 90L56 58L8 34L-12 2L30 20L74 22z" />
						<Edge d="M-12 2L30 20L74 22L96 42L58 40L8 34z" />
						<Eye d="M66 58L94 70L90 82L70 76z" />
					</Part>
				</Twin>
			}
		>
			<Part to={[0, -90, 40]}>
				<Iron d="M22 18H172L186 30L146 50L134 88H66L58 54C42 50 30 38 22 18z" />
				<Edge d="M22 18H172L186 30L36 34z" />
				<Twin>
					<Eye d="M70 56L95 66L92 76L74 71z" />
				</Twin>
				<Shade d="M72 84H128L122 100L112 94L100 110L88 94L78 100z" />
			</Part>
		</Shell>
	</>
);

export const VaultWarden = () => (
	<>
		<Twin>
			<Part to={[-60, 70, -50]}>
				<Shade d="M44 150L84 164L80 192H34z" />
			</Part>
			<Shell
				until={1}
				bare={
					<Part to={[-90, 0, -40]}>
						<Iron d="M34 78H4L-22 62V138L4 122H34z" />
						<Edge d="M-22 62L4 78V122L-22 138z" />
						<Fire d="M10 96H30V104H10z" />
					</Part>
				}
			>
				<Part to={[-90, 0, -40]}>
					<Iron d="M-4 72H30V128H-4z" />
					<Edge d="M-4 72H30V84H-4z" />
					<Fire d="M4 98H22V104H4z" />
				</Part>
			</Shell>
		</Twin>
		{/* Every bolt in the door, shot. */}
		<Grown at={1}>
			<Part to={[0, -90, 0]}>
				<Edge d="M84 16L88-22H112L116 16z" />
			</Part>
			<Twin>
				<Part to={[-80, -80, -30]}>
					<Edge d="M50 46L10 12L26-6L64 30z" />
				</Part>
				<Part to={[-80, 80, 30]}>
					<Edge d="M42 132L2 158L14 178L56 150z" />
				</Part>
			</Twin>
		</Grown>
		<Part to={[0, 60, 30]}>
			<Iron d="M66 10H134L176 52V126L134 170H66L24 126V52z" />
			<Edge d="M66 10H134L176 52H160L128 24H72L40 52H24z" />
			<Shell
				until={1}
				bare={
					<>
						<Pit d="M72 30H128L158 60V118L128 150H72L42 118V60z" />
						<Fire d="M100 34L112 56L136 46L132 70L154 78L136 96L150 118L126 116L122 142L100 126L78 142L74 116L50 118L64 96L46 78L68 70L64 46L88 56z" />
						<Shade d="M74 66L100 78L126 66L122 104L110 118H90L78 104z" />
						<Twin>
							<Eye d="M78 76L97 88L93 99L81 93z" />
						</Twin>
					</>
				}
			>
				<Shade d="M72 30H128L158 60V118L128 150H72L42 118V60z" />
			</Shell>
		</Part>
		<Shell until={1}>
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
		</Shell>
	</>
);

// --- Hammers: weight, and nothing but. ---
// Shut, it is a fist. It opens.
const FINGERS: [number, number, number][] = [[34, 92, -44], [70, 70, -15], [130, 70, 15], [166, 92, 44]];
export const SlagFist = () => (
	<>
		<Part to={[0, 70, 20]}>
			<Shade d="M58 148H142L150 190H50z" />
			<Edge d="M50 160H150V174H50z" />
		</Part>
		<Grown at={1}>
			{FINGERS.map(([x, y, turn], n) => (
				<Part key={n} to={[n * 40 - 60, -80, n * 50 - 70]}>
					<g transform={`translate(${x} ${y}) rotate(${turn})`}>
						<Edge d="M-12-52L0-92L12-52z" />
						<Iron d="M-15 24V-18L-13-56H13L15-18V24z" />
						<Edge d="M-15-18L-13-30H13L15-18z" />
						<Fire d="M-15-12H15V-5H-15z" />
					</g>
				</Part>
			))}
		</Grown>
		<Shell
			until={1}
			bare={
				<Part to={[0, 30, -10]}>
					<Iron d="M34 74L70 60H130L166 74L172 124L146 160H54L28 124z" />
					<Edge d="M34 74L70 60H130L166 74L100 80z" />
					<Pit d="M100 80L142 100L136 134L100 154L64 134L58 100z" />
					<Fire d="M100 86L136 103L131 130L100 147L69 130L64 103z" />
					<Pit d="M66 100L100 116L134 100L128 126L112 134H88L72 126z" />
					<Twin>
						<Eye d="M71 106L96 119L92 128L76 122z" />
					</Twin>
				</Part>
			}
		>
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
		</Shell>
		<Shell
			until={1}
			bare={
				<Part to={[-80, 30, -90]}>
					<Iron d="M40 118L48 152L16 160L-14 142L-20 112L-2 120L10 132z" />
					<Edge d="M-14 142L-20 112L-2 120L10 132z" />
				</Part>
			}
		>
			<Part to={[-80, 30, -90]}>
				<Iron d="M10 92L30 84L42 112L116 118L138 130L130 150L104 154L40 150L14 132z" />
				<Edge d="M116 118L138 130L130 150L112 142zM10 92L30 84L42 112L24 116z" />
				<Seam d="M50 134L68 128L78 140L94 132" />
			</Part>
		</Shell>
	</>
);

export const AnvilBreaker = () => (
	<>
		<Grown at={1}>
			<Twin>
				<Part to={[-70, -80, -40]}>
					<Edge d="M66 64L20 44L-14-2L36 18L30-22L70 16L92 40z" />
				</Part>
			</Twin>
		</Grown>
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
					<Shell
						until={2}
						bare={
							<>
								<Pit d="M60 84L100 74L140 84L142 122L120 158H80L58 122z" />
								<Fire d="M66 90L84 104L100 80L116 104L134 90L136 120L118 134L116 152L100 138L84 152L82 134L64 120z" />
							</>
						}
					>
						<Pit d="M78 92L124 86L132 118L114 152L84 148L70 116z" />
						<Fire d="M84 98L108 104L122 94L124 118L110 144L100 128L88 140L78 116z" />
					</Shell>
				}
			>
				<Shade d="M66 92H134L126 108H116V124L130 142H70L84 124V108H74z" />
				<Seam d="M104 88L96 104L108 116L98 144" w={5} />
			</Shell>
		</Part>
		<Twin>
			<Shell
				until={2}
				bare={
					<Grown at={2}>
						<Part to={[-90, -20, -80]}>
							<Rod d="M52 84L12 82L6 44" w={20} />
							<Iron d="M20 66L56 56L72 80L54 100L22 98z" />
							<Iron d="M-30-10H42L46 40L36 50H-24L-34 40z" />
							<Edge d="M-30-10H42L44 6H-32z" />
							<Fire d="M-26 40L-22 16L-8 28L4 12L16 28L28 14L38 40z" />
						</Part>
					</Grown>
				}
			>
				<Part to={[-90, -20, -80]}>
					<Rod d="M52 74L24 92V120" w={20} />
					<Iron d="M20 52L58 40L72 68L54 88L22 86z" />
					<Edge d="M20 52L58 40L72 68L40 62z" />
					<Iron d="M-10 116H54V178L44 188H0L-10 178z" />
					<Edge d="M-10 116H54V130H-10z" />
					<Shell until={1} bare={<Fire d="M-2 146L12 138L20 152L34 142L46 154L34 168L20 162L6 170z" />}>
						<Seam d="M-4 172H48" w={5} />
					</Shell>
				</Part>
			</Shell>
		</Twin>
		<Grown at={2}>
			<Part to={[0, -90, 0]}>
				<Fire d="M70 50L60 2L82 18L90-16L100 6L110-16L118 18L140 2L130 50z" />
			</Part>
		</Grown>
		<Part to={[0, -90, 40]}>
			<Shell until={2}>
				<Twin>
					<Edge d="M78 44L48 36L30 6L62 18L90 28z" />
				</Twin>
			</Shell>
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
			<Shell until={1} bare={<Fire d="M40 170L52 146L64 160L78 138L90 158L100 136L110 158L122 138L136 160L148 146L160 170z" />}>
				<Fire d="M58 160H142L150 170H50z" />
			</Shell>
		</Part>
		<Twin>
			<Shell
				until={1}
				bare={
					<Part to={[-90, 0, -30]}>
						<g transform="rotate(-17 30 176)">
							<Iron d="M16 176V54L26 36L30 58L40 24L46 62V176z" />
							<Edge d="M16 176V54L26 36V176z" />
							<Pit d="M33 74h6v6h-6zM33 104h6v6h-6zM33 134h6v6h-6z" />
						</g>
					</Part>
				}
			>
				<Part to={[-90, 0, -30]}>
					<Iron d="M16 24H44V172H16z" />
					<Edge d="M16 24H26V172H16z" />
					<Pit d="M32 44h6v6h-6zM32 74h6v6h-6zM32 104h6v6h-6zM32 134h6v6h-6z" />
				</Part>
			</Shell>
		</Twin>
		<Shell until={1}>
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
		</Shell>
		{/* Off its rails, and it did not fall. */}
		<Grown at={1}>
			<Part to={[0, -90, 0]}>
				<Fire d="M58 40L50-6L72 14L84-22L100 4L116-22L128 14L150-6L142 40z" />
			</Part>
			<Part to={[0, 50, 50]}>
				<Edge d="M44 40L14 10L62 16zM156 40L186 10L138 16z" />
				<Iron d="M44 14H156V74L170 104H30L44 74z" />
				<Edge d="M44 14H156V28H44z" />
				<Twin>
					<Eye d="M52 40L95 55L90 70L60 60z" />
				</Twin>
				<Pit d="M38 92L56 78H144L162 92L148 124H52z" />
				<Fire d="M46 94L62 84H138L154 94L142 118H58z" />
				<Edge d="M44 90L58 78L64 104zM68 78H88L78 106zM90 78H110L100 108zM112 78H132L122 106zM156 90L142 78L136 104z" />
			</Part>
		</Grown>
	</>
);

export const WhiteWeight = () => (
	<>
		<Shell
			until={1}
			bare={
				<>
					<Grown at={1}>
						<Part to={[0, -90, 0]}>
							<Fire d="M100-20L116 30L142 6L138 60L160 54L146 192H54L40 54L62 60L58 6L84 30z" />
							<Shade d="M72 62L100 76L128 62L124 104L112 120H88L76 104z" />
							<Twin>
								<Eye d="M77 74L97 86L93 98L80 92z" />
							</Twin>
							<Pit d="M100 128L116 144L100 176L84 144z" />
						</Part>
					</Grown>
					<Twin>
						<Part to={[-70, 30, -30]}>
							<g transform="rotate(-20 30 194)">
								<Iron d="M92 56H62L6 178L18 194H78L70 160L86 130L74 100L90 84z" />
								<Edge d="M62 56L6 178L26 178L78 56z" />
								<Edge d="M62 56L50 20L70 0L88 6L74 24L84 56z" />
								<Seam d="M34 170H72" w={5} />
							</g>
						</Part>
					</Twin>
				</>
			}
		>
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
		</Shell>
	</>
);

// --- Furnaces. ---
export const DeepKiln = () => (
	<>
		<Shell
			until={1}
			bare={
				<>
					<Grown at={1}>
						<Twin>
							<Part to={[-60, -90, -60]}>
								<Fire d="M-2 34L-22 6L-4 12L-4-20L14 0L26-20L30 26z" />
								<Rod d="M58 70L22 58L14 30" w={22} />
								<Edge d="M-6 24L26 16L32 32L0 40z" />
							</Part>
						</Twin>
					</Grown>
					<Shell until={2}>
						<Part to={[0, -90, 0]}>
							<Fire d="M84 4L78-20L92-10L100-28L108-10L122-20L116 4z" />
							<Iron d="M84 36L80 0H120L116 36z" />
							<Edge d="M74-2H126V12H74z" />
						</Part>
					</Shell>
				</>
			}
		>
			<Part to={[-30, -90, -60]}>
				<Shade d="M42 60L38 18H62L66 50zM138 50L142 12H164L160 62z" />
				<Edge d="M34 10H66V22H34zM138 4H168V16H138z" />
				<Fire d="M40 10L46-4L52 4L58-6L62 10zM144 4L150-8L157 0L163-8L164 4z" />
				<Iron d="M86 36L82-2H118L114 36z" />
				<Edge d="M76-6H124V8H76z" />
			</Part>
		</Shell>
		{/* The dome itself comes open. */}
		<Grown at={2}>
			<Part to={[0, -90, 0]}>
				<Fire d="M44 108L30 40L56 60L62 0L84 34L100-26L116 34L138 0L144 60L170 40L156 108z" />
			</Part>
			<Twin>
				<Part to={[-80, -60, -50]}>
					<Iron d="M76 74L48 40L10 22L-8 54L4 92L42 104z" />
					<Edge d="M48 40L10 22L-8 54L4 92L10 58L22 44z" />
				</Part>
			</Twin>
		</Grown>
		<Twin>
			<Part to={[-70, 70, -50]}>
				<Shade d="M20 164H72L66 194H12z" />
			</Part>
			<Part to={[-80, -20, -50]}>
				<Shell until={2} bare={<Iron d="M100 74L62 66L34 90L14 124L14 172H100z" />}>
					<Iron d="M100 28L62 38L30 72L12 124L14 172H100z" />
					<Edge d="M100 28L62 38L30 72L52 76L74 56L100 48z" />
				</Shell>
				<Shell until={1} bare={<Fire d="M20 108L40 94L48 114L36 132L46 150L22 160z" />}>
					<Shade d="M22 100L48 94L46 112L18 118zM18 124L44 120L42 140L16 144z" />
				</Shell>
			</Part>
		</Twin>
		<Part to={[0, 40, 0]}>
			<Shell until={2} bare={<Pit d="M36 178V124L56 96H144L164 124V178z" />}>
				<Pit d="M46 172V126L62 98H138L154 126V172z" />
			</Shell>
			<Shell until={2} bare={<Fire d="M44 178V136L62 152L74 112L90 146L100 106L110 146L126 112L138 152L156 136V178z" />}>
				<Fire d="M54 172V140L68 152L78 114L92 144L104 108L116 146L128 116L136 150L146 138V172z" />
			</Shell>
			<Shell until={1} bare={<Edge d="M50 116L62 98H74L68 126zM84 98H96L90 124zM104 98H116L110 124zM126 98H138L150 116L132 126z" />}>
				<Edge d="M50 116L62 98H74L68 132zM82 98H98L90 136zM104 98H120L112 134zM128 98H138L150 116L134 132z" />
				<Edge d="M52 172L62 144L74 172zM80 172L92 142L104 172zM108 172L120 144L130 172zM132 172L142 146L150 172z" />
			</Shell>
			<Twin>
				<Eye d="M54 66L92 78L86 91L62 85z" />
			</Twin>
		</Part>
	</>
);

const Lung = () => (
	<>
		<Iron d="M-6 66L22 30L64 42L58 86L18 102z" />
		<Edge d="M-6 66L22 30L64 42L26 58z" />
	</>
);
const Claw = () => (
	<>
		<Shade d="M2 84L32 92L24 128L-8 120z" />
		<Iron d="M-16 112L32 122L40 146L20 164L-16 152L-26 130z" />
		<Edge d="M-26 130L-34 176L-14 156L-6 190L6 160L24 186L24 158L40 146L20 142z" />
	</>
);

export const BellowsTitan = () => (
	<>
		<Twin>
			<Part to={[-50, 70, -40]}>
				<Shade d="M52 160H92V194H42z" />
			</Part>
			<Shell
				until={1}
				bare={
					<Part to={[-90, 10, -60]}>
						<Shell until={2}>
							<Grown at={1}>
								<Claw />
							</Grown>
						</Shell>
						<Lung />
						<Fire d="M8 36L4-10L20 10L32-20L42 12L56 0L50 42z" />
						<Grown at={2}>
							<g transform="translate(-12 -14) rotate(150 18 88)">
								<Claw />
							</g>
						</Grown>
					</Part>
				}
			>
				<Part to={[-90, 10, -60]}>
					<Shade d="M0 92H34L30 134H-2z" />
					<Iron d="M-10 130H36L46 158L36 190H26L22 176L16 192H6L4 176L-4 188L-14 160z" />
					<Edge d="M-10 130H36L40 142H-12z" />
					<Lung />
					<Fire d="M20 32L22 0L32 14L40-8L46 36z" />
				</Part>
			</Shell>
		</Twin>
		<Shell
			until={2}
			bare={
				<Part to={[0, 60, 0]}>
					<Fire d="M100 48L132 74L142 116L126 156L100 170L74 156L58 116L68 74z" />
					<Twin>
						<Edge d="M88 66L52 74L36 96L56 90L86 82zM88 98L48 104L32 128L54 120L86 114zM88 130L54 136L42 158L62 150L86 146z" />
					</Twin>
					<Iron d="M90 54H110V164H90z" />
				</Part>
			}
		>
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
						<Pit d="M100 52L128 92L118 114L132 136L100 172L68 136L82 114L72 92z" />
						<Fire d="M100 64L118 92L110 112L122 134L100 158L80 136L90 114L80 90z" />
					</Part>
				}
			>
				<Part to={[0, 60, 0]}>
					<Edge d="M88 54H112V160L100 170L88 160z" />
					<Pit d="M96 68h8v8h-8zM96 96h8v8h-8zM96 124h8v8h-8z" />
				</Part>
			</Shell>
		</Shell>
		<Part to={[0, -90, 50]}>
			<Shell until={2} bare={<Fire d="M58 30L48-14L72 4L84-24L100-6L116-24L128 4L152-14L142 30z" />}>
				<Shell until={1} bare={<Fire d="M66 22L74-10L88 8L100-14L112 8L128-10L134 22z" />}>
					<Edge d="M64 26L58-2L82 10L100-8L118 10L142-2L136 26z" />
				</Shell>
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
		<Grown at={1}>
			<Twin>
				<Part to={[-90, -20, -50]}>
					<Shade d="M84 70L40 44L-10 52L-22 92L2 84L-8 124L18 112L16 150L40 132L46 164L78 140z" />
					<Edge d="M84 70L40 44L-10 52L-22 92L2 72L40 62L76 82z" />
				</Part>
			</Twin>
		</Grown>
		<Part to={[-20, 60, -20]}>
			<Iron d="M58 82L88 66L112 82L128 134L140 192H28L42 134z" />
			<Shell
				until={1}
				bare={
					<>
						<Pit d="M84 88L110 112L112 150L104 192H52L56 140L66 112z" />
						<Fire d="M84 98L96 124L108 118L106 152L98 188H58L62 146L70 130L78 134z" />
						<Edge d="M52 122L112 112L116 120L54 132zM46 146L118 138L122 147L46 156z" />
					</>
				}
			>
				<Edge d="M58 82L88 66L78 100L60 150L42 134z" />
				<Shade d="M112 82L128 134L140 192H108L100 130z" />
				<Seam d="M84 116L78 146L86 186" />
			</Shell>
		</Part>
		<Part to={[90, -40, 70]}>
			<Rod d="M136 194V24L150 8H176V28" w={7} />
			<Shade d="M100 100L142 96L146 112L106 118z" />
		</Part>
		<Shell
			until={1}
			bare={
				<Part to={[90, 40, -60]}>
					<Fire d="M176 108L150 92L146 62L158 70L160 36L170 50L180 20L190 52L202 40L206 78L198 98z" />
					<Eye d="M176 98L163 84L168 66L176 74L184 60L190 82z" />
					<Edge d="M150 96L140 72L132 104L158 122L176 116L194 122L218 102L208 72L202 96L186 104H166z" />
				</Part>
			}
		>
			<Part to={[90, 40, -60]}>
				<Iron d="M176 24L196 42H156z" />
				<Eye d="M162 48H190L186 84H166z" />
				<Rod d="M160 42L164 90M192 42L188 90M176 44V88" w={4} />
				<Iron d="M158 86H194L186 98H166z" />
			</Part>
		</Shell>
		<Part to={[-80, -70, -70]}>
			<Shell
				until={1}
				bare={
					<>
						<Fire d="M52 44L36 0L60 14L66-20L84 6L102-16L104 14L130 2L112 50z" />
						<Iron d="M56 38L84 24L110 40L108 74L92 88L-8 96L46 66z" />
						<Edge d="M56 38L84 24L110 40L82 40L60 54z" />
						<Shade d="M50 96L94 92L84 112L4 122z" />
						<Eye d="M62 48L86 46L82 62L66 64z" />
					</>
				}
			>
				<Shade d="M40 80L50 30L80 8L112 26L122 64L108 88L70 92z" />
				<Edge d="M40 80L50 30L80 8L112 26L84 28L62 48z" />
				<Iron d="M58 50L82 38L102 50L100 78L84 86L6 108L56 76z" />
				<Eye d="M64 58L80 56L78 68L68 70z" />
				<Seam d="M20 101L58 84L84 78" w={2.5} />
			</Shell>
		</Part>
	</>
);

export const RustWeaver = () => (
	<>
		<Shell until={1}>
			<Part to={[0, 0, 0]}>
				<Seam d="M20 60L100 38L180 60M10 110L70 84M190 110L130 84M32 24L56 74M168 24L144 74M100 0V40M4 154L60 116M196 154L140 116" w={1.6} />
			</Part>
		</Shell>
		<Twin>
			<Shell
				until={1}
				bare={
					<Shell
						until={2}
						bare={
							<Part to={[-90, -30, -60]}>
								<Rod d="M70 96L26 74L-10 98" w={10} />
								<Edge d="M-4 86L-30 146L-14 134L8 100z" />
							</Part>
						}
					>
						<Part to={[-90, -30, -60]}>
							<Rod d="M66 104L14 70L-10 176" w={10} />
						</Part>
					</Shell>
				}
			>
				<Part to={[-90, -30, -60]}>
					<Rod d="M72 88L36 14L-4 106" w={10} />
					<Rod d="M66 104L14 58L-8 176" w={10} />
				</Part>
			</Shell>
			<Part to={[-80, 60, -40]}>
				<Rod d="M70 122L32 104L20 192" w={10} />
				<Rod d="M78 134L52 142L48 194" w={9} />
			</Part>
			{/* Up on its back legs, the front ones are blades. */}
			<Grown at={1}>
				<Part to={[-90, -90, -60]}>
					<Rod d="M74 90L36 60L30 18" w={12} />
					<Edge d="M20 26L24-6L56-24L44 4L42 30z" />
				</Part>
			</Grown>
			<Grown at={2}>
				<Part to={[-90, -60, -60]}>
					<Rod d="M70 98L10 62L-8 24" w={12} />
					<Edge d="M-20 32L-26-8L2-26L-4 2L4 30z" />
				</Part>
			</Grown>
		</Twin>
		<Grown at={2}>
			<Part to={[0, -90, 0]}>
				<Fire d="M62 84L48 44L66 52L68 6L86 30L100-26L114 30L132 6L134 52L152 44L138 84L100 108z" />
			</Part>
		</Grown>
		<Shell until={2}>
			<Part to={[0, -90, 40]}>
				<Shade d="M70 26L100 4L130 26L142 68L126 104H74L58 68z" />
				<Shell until={1} bare={<Fire d="M100 10L124 32L112 54L128 80L100 100L72 80L88 54L76 32z" />}>
					<Edge d="M70 26L100 4L130 26L100 34z" />
					<Fire d="M84 42H116L104 58L116 76H84L96 58z" />
				</Shell>
			</Part>
		</Shell>
		<Part to={[0, 60, -30]}>
			<Iron d="M60 94L100 80L140 94L148 122L128 154L100 166L72 154L52 122z" />
			<Shell until={2} bare={<Seam d="M100 82L92 100L104 112M62 98L74 108M138 98L128 108" w={5} />}>
				<Edge d="M60 94L100 80L140 94L148 122L100 106L52 122z" />
			</Shell>
			<Twin>
				<Eye d="M60 118L88 130L84 141L66 134z" />
				<Eye d="M90 114L97 117L95 124L89 121z" />
				<Eye d="M70 106L79 108L77 114L70 112z" />
				<Shell until={1} bare={<Edge d="M88 152L56 154L40 180L56 204L56 184L72 170L96 168z" />}>
					<Edge d="M92 154L70 160L66 184L86 198L82 180L98 172z" />
				</Shell>
			</Twin>
		</Part>
	</>
);

export const EmberSophist = () => (
	<>
		<Grown at={1}>
			<Part to={[0, -90, 0]}>
				<Fire d="M70 60L40 28L62 24L56-8L82 12L100-24L118 12L144-8L138 24L160 28L130 60z" />
			</Part>
			<Twin>
				<Part to={[-80, 60, -40]}>
					<Rod d="M74 112L34 122L10 146" w={9} />
					<Edge d="M16 138L-20 132L-4 150L-24 164L0 164L-2 186L18 168L30 150z" />
				</Part>
			</Twin>
		</Grown>
		<Twin>
			<Part to={[-80, 60, -50]}>
				<Shade d="M96 126L22 146L4 192H96z" />
				<Edge d="M96 118L62 116L30 132L52 136L34 154L64 150L58 172L84 158L96 168z" />
			</Part>
			<Shell
				until={1}
				bare={
					<Part to={[-90, -40, -60]}>
						<Rod d="M64 112L36 88" w={6} />
					</Part>
				}
			>
				<Part to={[-90, -40, -60]}>
					<Rod d="M58 128L30 116" w={6} />
				</Part>
			</Shell>
		</Twin>
		<Part to={[-90, -30, -70]}>
			<Shell
				until={1}
				bare={
					<g transform="translate(-22 -26) rotate(-24 34 70)">
						<Iron d="M8 34L52 20L68 56L62 84L4 90L0 62z" />
						<Edge d="M8 34L52 20L68 56L32 48L0 62z" />
						<Shade d="M8 104L62 98L52 122L30 132z" />
						<Fire d="M4 90L62 84L62 98L8 104z" />
						<Fire d="M10 68L30 62L28 72L14 76zM38 60L56 56L54 66L40 70z" />
					</g>
				}
			>
				<Iron d="M8 34L52 20L68 56L58 104L34 122L10 96L0 62z" />
				<Edge d="M8 34L52 20L68 56L32 48L0 62z" />
				<Fire d="M10 68L30 62L28 72L14 76zM38 60L56 56L54 66L40 70zM16 88L36 98L54 82L46 104L30 108z" />
			</Shell>
		</Part>
		<Part to={[90, -30, 70]}>
			<Shell
				until={1}
				bare={
					<g transform="translate(22 -26) rotate(24 166 70)">
						<Iron d="M192 34L148 20L132 56L138 84L196 90L200 62z" />
						<Edge d="M192 34L148 20L132 56L168 48L200 62z" />
						<Shade d="M192 104L138 98L148 122L170 132z" />
						<Fire d="M196 90L138 84L138 98L192 104z" />
						<Fire d="M190 62L170 70L172 78L188 72zM162 68L144 60L146 70L160 76z" />
					</g>
				}
			>
				<Iron d="M192 34L148 20L132 56L142 104L166 122L190 96L200 62z" />
				<Edge d="M192 34L148 20L132 56L168 48L200 62z" />
				<Fire d="M190 62L170 70L172 78L188 72zM162 68L144 60L146 70L160 76zM184 104L164 88L146 102L152 110L164 100L178 110z" />
			</Shell>
		</Part>
		<Shell
			until={1}
			bare={
				<Part to={[0, -60, 30]}>
					<Pit d="M74 34L100 18L126 34L138 80L122 124L100 152L78 124L62 80z" />
					<Fire d="M100 26L122 42L130 80L116 120L100 142L84 120L70 80L78 42z" />
					<Iron d="M90 6L58 20L46 76L62 126L84 148L78 120L92 96L74 74L90 44z" />
					<Iron d="M110 6L142 20L154 76L138 126L116 148L122 120L108 96L126 74L110 44z" />
					<Edge d="M90 6L58 20L46 76L60 74L72 32zM110 6L142 20L154 76L140 74L128 32z" />
					<Twin>
						<Eye d="M56 66L82 76L78 90L62 84z" />
					</Twin>
				</Part>
			}
		>
			<Part to={[0, -60, 30]}>
				<Iron d="M66 22L100 6L134 22L144 74L126 124L100 148L74 124L56 74z" />
				<Edge d="M66 22L100 6L134 22L100 30L84 78L86 126L74 124L56 74z" />
				<Twin>
					<Eye d="M64 64L94 74L90 86L70 82z" />
				</Twin>
				<Seam d="M100 30V52L92 62M82 108L118 104" w={3.5} />
				<Fire d="M100 34L107 45L100 56L93 45z" />
			</Part>
		</Shell>
	</>
);

// --- Cold ones. ---
export const Quenchguard = () => (
	<>
		<Grown at={1}>
			<Twin>
				<Part to={[-80, -80, -50]}>
					<Edge d="M72 92L6 58L-22 0L30 34L28-20L62 26L88 64z" />
				</Part>
			</Twin>
		</Grown>
		<Shell until={1}>
			<Part to={[90, -60, 60]}>
				<Rod d="M172 194V40" w={8} />
				<Edge d="M172-8L188 30L172 62L156 30z" />
				<Fire d="M172 12L178 30L172 44L166 30z" />
			</Part>
		</Shell>
		<Twin>
			<Part to={[-50, 70, -40]}>
				<Shade d="M62 150H98V192H52z" />
			</Part>
			<Part to={[-80, -30, -60]}>
				<Iron d="M26 78L62 62L80 90L60 118L24 112z" />
				<Shell until={1} bare={<Edge d="M26 78L62 62L80 90L46 88z" />}>
					<Edge d="M26 78L62 62L80 90L46 88zM30 78L22 46L44 70zM48 68L48 38L62 64z" />
				</Shell>
			</Part>
		</Twin>
		<Part to={[0, -90, 40]}>
			<Shell until={1} bare={<Edge d="M88 28L66-20L98 6L112-24L118 6L140-14L124 28z" />}>
				<Edge d="M88 28L74-6L98 12L112-10L118 28z" />
			</Shell>
			<Iron d="M70 38L88 20H118L134 38L130 76L102 92L74 76z" />
			<Pit d="M76 46H128L124 62H106L102 82L98 62H80z" />
			<Eye d="M80 50L98 54L96 61H84zM124 50L106 54L108 61H120z" />
		</Part>
		<Shell
			until={1}
			bare={
				<>
					<Part to={[0, 60, 0]}>
						<Iron d="M62 88H138L142 134L122 164H78L58 134z" />
						<Pit d="M100 90L126 112L118 146L100 160L82 146L74 112z" />
						<Fire d="M100 98L112 110L120 118L112 128L114 142L100 152L86 142L88 128L80 118L88 110z" />
					</Part>
					<Grown at={1}>
						<Twin>
							<Part to={[-90, 60, -40]}>
								<Iron d="M20 100L56 104L58 128L36 142L10 130z" />
								<Edge d="M12 122L-24 196L16 172L46 136z" />
								<Fire d="M8 146L-6 176L10 164L22 146z" />
							</Part>
						</Twin>
					</Grown>
				</>
			}
		>
			<Part to={[-60, 50, -30]}>
				<Iron d="M36 84L88 72L140 84V136L120 172L88 194L56 172L36 136z" />
				<Edge d="M36 84L88 72L140 84L128 94L88 85L48 94V132L66 164L88 180V194L56 172L36 136z" />
				<Seam d="M88 100V164M60 116L116 148M116 116L60 148" w={6} />
				<Seam d="M80 104L88 112L96 104M80 160L88 152L96 160" w={4} />
			</Part>
		</Shell>
	</>
);

const PIPES: [number, number][] = [[12, 70], [34, 40], [56, 12], [78, -6], [104, -6], [126, 12], [148, 40], [170, 70]];
export const FrostCantor = () => (
	<>
		{PIPES.map(([x, y], at) => (
			<Part key={x} to={[(at - 3.5) * 26, -60, (at - 3.5) * 22]}>
				<Shell
					until={1}
					bare={
						// Burst from inside, and spread like a hand.
						<Grown at={1}>
							<g transform={`rotate(${(at - 3.5) * 24} 100 118)`}>
								{at % 2 ? <Iron d="M90 100V6L95-8L100 4L106-22L110 2V100z" /> : <Shade d="M90 100V14L94 0L100 10L104-12L110 8V100z" />}
								<Fire d="M97 24H103V60L100 70L97 60z" />
							</g>
						</Grown>
					}
				>
					{at % 2 ? <Iron d={`M${x} ${y}h18V176h-18z`} /> : <Shade d={`M${x} ${y}h18V176h-18z`} />}
					<Edge d={`M${x - 2} ${y}h22v8h-22z`} />
					<Fire d={`M${x + 5} ${y + 22}h8l-4 12z`} />
				</Shell>
			</Part>
		))}
		<Part to={[0, 60, 10]}>
			<Iron d="M62 112L100 96L138 112L152 158L172 194H28L48 158z" />
			<Edge d="M62 112L100 96L138 112L100 124z" />
			<Shell until={1} bare={<Fire d="M100 128L116 150L110 194H90L84 150z" />}>
				<Shade d="M100 124L138 112L152 158L172 194H110z" />
			</Shell>
		</Part>
		<Shell
			until={1}
			bare={
				<Part to={[0, -70, -40]}>
					<Pit d="M72 62H128L126 128L116 150H84L74 128z" />
					<Fire d="M80 92H120L118 132L110 144H90L82 132z" />
					<Iron d="M62 52L100 24L138 52L134 88L118 98L100 88L82 98L66 88z" />
					<Edge d="M62 52L100 24L138 52L100 56z" />
					<Twin>
						<Eye d="M68 68L95 64L92 74L73 80z" />
					</Twin>
					<Iron d="M72 128L86 140L100 134L114 140L128 128L124 158L100 174L76 158z" />
					<Edge d="M80 96L86 116L92 94zM108 94L114 116L120 96zM80 134L87 118L94 136zM106 136L113 118L120 134z" />
				</Part>
			}
		>
			<Part to={[0, -70, -40]}>
				<Iron d="M66 58L100 34L134 58L138 112L118 148L100 158L82 148L62 112z" />
				<Edge d="M66 58L100 34L134 58L100 60z" />
				<Twin>
					<Eye d="M68 78L94 74L92 82L72 88z" />
				</Twin>
				<Pit d="M100 92L118 104L116 132L100 148L84 132L82 104z" />
				<Fire d="M100 100L111 108L109 129L100 139L91 129L89 108z" />
			</Part>
		</Shell>
	</>
);

const Chorister = ({ open }: { open: boolean }) => (
	<>
		<Iron d="M2 100L18 58L44 40L70 60L80 104L72 156L42 176L10 156z" />
		{open ? (
			<Seam d="M20 62L34 76L26 90M66 64L54 74" w={5} />
		) : (
			<>
				<Edge d="M2 100L18 58L44 40L70 60L80 104L62 80L42 66L20 82z" />
				<Edge d="M22 58L16 26L36 46L44 14L54 46L68 34L66 60L44 42z" />
			</>
		)}
		<Eye d="M14 96L36 102L32 111L18 108zM70 96L50 102L53 111L66 108z" />
		<Pit d="M42 118L58 130L54 154L42 164L28 154L26 130z" />
		<Fire d="M42 124L52 132L49 150L42 156L34 150L32 132z" />
	</>
);
export const QuenchChoir = () => (
	<>
		<Grown at={2}>
			<Part to={[0, -90, 0]}>
				<Edge d="M100 90L54 30L62-20L86 14L100-28L114 14L138-20L146 30z" />
				<Fire d="M100 80L74 30L88 34L100 0L112 34L126 30z" />
			</Part>
			<Twin>
				<Part to={[-90, 40, -40]}>
					<Edge d="M70 110L8 128L-26 176L22 158L18 190L62 158z" />
				</Part>
			</Twin>
		</Grown>
		<Part to={[0, 80, 0]}>
			<Shade d="M-2 194L14 150H186L202 194z" />
			<Edge d="M8 194L18 168L30 194zM40 194L52 160L64 194zM136 194L148 160L160 194zM170 194L182 168L192 194z" />
		</Part>
		<Twin>
			<Shell
				until={1}
				bare={
					<>
						<Grown at={1}>
							<Part to={[-60, 60, -30]}>
								<Rod d="M74 158L36 134L30 96" w={12} />
								<Edge d="M66 164L30 146L6 164L36 162L30 186L62 176z" />
							</Part>
						</Grown>
						<Part to={[-90, 0, -50]}>
							<g transform="translate(-30 -52) rotate(-16 42 108) scale(.94)">
								<Chorister open />
							</g>
						</Part>
					</>
				}
			>
				<Part to={[-90, 0, -50]}>
					<Chorister open={false} />
				</Part>
			</Shell>
		</Twin>
		<Shell
			until={2}
			bare={
				<>
					<Part to={[0, 40, 0]}>
						<Pit d="M72 60H128L134 130L100 172L66 130z" />
						<Fire d="M100 56L126 84L120 104L128 128L100 162L72 128L80 104L74 84z" />
					</Part>
					<Twin>
						<Part to={[-70, -40, -40]}>
							<g transform="translate(-14 2) rotate(-13 90 150)">
								<Iron d="M96 14L68 34L54 78L62 140L98 168L88 138L98 112L84 92L96 66L88 40z" />
								<Edge d="M96 14L68 34L54 78L68 66L88 40z" />
								<Eye d="M60 76L88 88L83 101L65 94z" />
							</g>
						</Part>
					</Twin>
				</>
			}
		>
			<Part to={[0, -80, 20]}>
				<Iron d="M54 78L68 34L100 10L132 34L146 78L138 140L100 170L62 140z" />
				<Edge d="M54 78L68 34L100 10L132 34L146 78L126 56L100 40L74 56z" />
				<Shell until={1} bare={<Seam d="M100 42L92 58L106 68L98 84M70 60L82 66" w={5} />}>
					<Edge d="M70 36L62-6L86 18L100-14L114 18L138-6L130 36L100 12z" />
				</Shell>
				<Twin>
					<Eye d="M64 72L94 82L90 94L70 88z" />
				</Twin>
				<Pit d="M100 98L122 112L116 142L100 158L84 142L78 112z" />
				<Fire d="M100 106L114 116L110 138L100 149L90 138L86 116z" />
			</Part>
		</Shell>
	</>
);

// --- What the road was leading to. ---
export const ForgeHeart = () => (
	<>
		<Shell until={1}>
			<Part to={[70, -90, 50]}>
				<Rod d="M122 52L134 22L176 26V-2" w={18} />
				<Edge d="M162-10H190V4H162z" />
			</Part>
		</Shell>
		<Shell until={2}>
			<Part to={[-60, -90, -40]}>
				<Rod d="M72 52L58 24L22 18V-6" w={18} />
				<Rod d="M94 46V-8" w={20} />
				<Edge d="M8-10H36V4H8zM78-10H110V6H78z" />
			</Part>
		</Shell>
		{/* Its own ribs, on the side that is open: then on both. */}
		<Grown at={1}>
			<Part to={[90, -60, 60]}>
				<Rod d="M132 66L176 46L190 6" w={12} />
				<Edge d="M180 14L192-26L212 4L198 26z" />
				<Fire d="M124 48L132 4L144 26L158 8L156 46z" />
			</Part>
			<Part to={[90, 20, 60]}>
				<Rod d="M146 104L196 92L212 122" w={12} />
				<Edge d="M202 116L224 150L222 112L206 100z" />
			</Part>
			<Part to={[90, 80, 60]}>
				<Rod d="M134 146L178 150L188 178" w={12} />
				<Edge d="M178 172L184 204L200 178L190 162z" />
			</Part>
		</Grown>
		<Grown at={2}>
			<Part to={[-90, -60, -60]}>
				<Rod d="M68 66L24 46L10 6" w={12} />
				<Edge d="M20 14L8-26L-12 4L2 26z" />
				<Fire d="M62 48L60-6L78 22L100-24L118 22L132 0L134 48z" />
			</Part>
			<Part to={[-90, 20, -60]}>
				<Rod d="M54 104L4 92L-12 122" w={12} />
				<Edge d="M-2 116L-24 150L-22 112L-6 100z" />
			</Part>
			<Part to={[-90, 80, -60]}>
				<Rod d="M66 146L22 150L12 178" w={12} />
				<Edge d="M22 172L16 204L0 178L10 162z" />
			</Part>
		</Grown>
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
			<Part to={[0, 60, 20]}>
				<Rod d="M20 100L62 112M180 100L138 112M60 164L82 146M140 164L118 146" w={7} />
			</Part>
		</Shell>
		<Shell
			until={2}
			bare={
				<Part to={[0, 60, 90]}>
					<Iron d="M100 46L122 78L158 84L134 112L142 152L100 136L58 152L66 112L42 84L78 78z" />
					<Pit d="M100 72L132 112L100 160L68 112z" />
					<Eye d="M100 84L123 112L100 146L77 112z" />
					<Pit d="M100 90L107 112L100 138L93 112z" />
				</Part>
			}
		>
			<Part to={[0, 60, 90]}>
				<Pit d="M100 72L132 112L100 160L68 112z" />
				<Eye d="M100 84L123 112L100 146L77 112z" />
				<Pit d="M100 90L107 112L100 138L93 112z" />
			</Part>
		</Shell>
	</>
);

// Where they sit: heaped, then heaved apart, then hung round their own fire.
type Seat = [x: number, y: number, size: number, turn: number, fly: number];
const HEAP: Seat[] = [
	[30, 168, 0.94, -6, -80],
	[170, 168, 0.94, 8, 80],
	[100, 172, 1.04, 0, 10],
	[60, 122, 1, -8, -60],
	[140, 122, 1, 8, 60],
];
const HEAVED: Seat[] = [
	[12, 170, 0.94, -18, -80],
	[188, 170, 0.94, 18, 80],
	[100, 178, 0.8, 0, 10],
	[26, 98, 1, -26, -60],
	[174, 98, 1, 26, 60],
];
const HUNG: Seat[] = [
	[4, 150, 0.9, -34, -80],
	[196, 150, 0.9, 34, 80],
	[4, 74, 0.9, -16, -90],
	[196, 74, 0.9, 16, 90],
	[52, 14, 0.84, -30, -60],
	[148, 14, 0.84, 30, 60],
];
const Coal = ({ open }: { open: boolean }) => (
	<>
		<Iron d="M-34-8L-20-30L8-34L30-20L36 6L22 26L-12 30L-32 16z" />
		{open ? <Seam d="M-24-24L-8-14L-14-4M24-20L10-12L16-2" w={5} /> : <Edge d="M-34-8L-20-30L8-34L30-20L36 6L6-14z" />}
		<Eye d="M-24-8L-4 0L-7 8L-20 4zM24-8L6 0L9 8L20 4z" />
		<Fire d="M-14 14L0 9L14 14L8 24H-8z" />
	</>
);
const Seated = ({ at, open }: { at: Seat[]; open(n: number): boolean }) => at.map(([x, y, size, turn, fly], n) => (
	<Part key={n} to={[fly, 40 - n * 14, fly]}>
		<g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
			<Coal open={open(n)} />
		</g>
	</Part>
));
export const ChorusOfCoals = () => (
	<>
		<Shell
			until={2}
			bare={
				<Part to={[0, -60, 0]}>
					<Fire d="M66 194L34 160L44 122L22 112L50 86L48 52L72 62L84 20L100 40L116 20L128 62L152 52L150 86L178 112L156 122L166 160L134 194z" />
				</Part>
			}
		>
			<Part to={[0, -60, 0]}>
				<Fire d="M44 92L30 54L52 66L56 24L78 44L100-16L122 44L146 20L148 66L172 52L156 92z" />
				<Fire d="M20 188L26 140L58 90H142L174 140L180 188z" />
			</Part>
		</Shell>
		<Shell until={1} bare={<Shell until={2} bare={<Grown at={2}><Seated at={HUNG} open={(n) => n < 4} /></Grown>}><Grown at={1}><Seated at={HEAVED} open={(n) => n < 3} /></Grown></Shell>}>
			<Seated at={HEAP} open={() => false} />
		</Shell>
		<Shell
			until={2}
			bare={
				<Part to={[0, -90, 40]}>
					<Edge d="M60 92L36 40L70 62L76 26L100 56L124 26L130 62L164 40L140 92z" />
					<g transform="translate(100 112) scale(1.5)">
						<Coal open />
					</g>
				</Part>
			}
		>
			<Part to={[0, -90, 40]}>
				<Edge d="M66 52L58 8L80 28L100 0L120 28L142 8L134 52L100 40z" />
				<g transform="translate(100 72) scale(1.22)">
					<Coal open={false} />
				</g>
			</Part>
		</Shell>
	</>
);
