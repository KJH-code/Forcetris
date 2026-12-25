// The drawing kit: every icon is a solid silhouette in one colour, on a 24
// grid. `back` is what stands behind; `front` lies over it and always keeps
// a clear gap around itself, which is what makes a two-part picture still
// read as two parts at 24px. `cut` is carved out of `back`.
export interface Layer {
	d: string;
	w?: number; // Stroke width. Without one the path is filled, evenodd.
	t?: string;
}
type Shape = string | Layer;
export interface Drawing {
	back: Shape[];
	front?: Shape[];
	cut?: Shape[];
}

const line = (w: number, d: string): Layer => ({ d, w });
const put = (d: Shape, x: number, y: number, s = 1, turn = 0): Layer => ({
	...(typeof d === 'string' ? { d } : d),
	t: `translate(${x} ${y}) rotate(${turn}) scale(${s})`,
});
const dot = (x: number, y: number, r: number) =>
	`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

// Shared parts, each centred on its own origin.
const FLAME = 'M0 6C-4 6-5.5 3-4.6-.4C-3.8.8-3 1-2.4.8C-3.2-3-.6-5 0-8C1.6-5.6 5-3 5 1C5 4 3 6 0 6z';
const HAMMER = 'M-6.5-7h13v6h-13zM-1.5-1h3v11h-3z';
const SPARK = 'M0-7L1.8-1.8L7 0L1.8 1.8L0 7L-1.8 1.8L-7 0L-1.8-1.8z';
const FLAKE = line(2, 'M0-7V7M-6.1-3.5L6.1 3.5M-6.1 3.5L6.1-3.5');
const FLAKE_ARMS = line(1.5, 'M-2.4-6.6L0-4.4L2.4-6.6M-2.4 6.6L0 4.4L2.4 6.6M-6.9-1.2L-3.8-2.2L-4.5-5.4M6.9 1.2L3.8 2.2L4.5 5.4M-6.9 1.2L-3.8 2.2L-4.5 5.4M6.9-1.2L3.8-2.2L4.5-5.4');
const UP = 'M0-6L6 1H2.2V6H-2.2V1H-6z';
const SWORD = 'M0-11L2-8V3H5V5.5H1.4V10H-1.4V5.5H-5V3H-2V-8z';
const HEART = 'M0 9L-9-.5C-11.5-4-9-8.5-5.2-8.5C-2.8-8.5-1-7 0-5C1-7 2.8-8.5 5.2-8.5C9-8.5 11.5-4 9-.5z';
const SKULL = 'M-8-3C-8-8-4.5-10 0-10S8-8 8-3V2.5L5 4.5V9H-5V4.5L-8 2.5zM-5.5-2.5L-1.5-1V2H-4.5zM5.5-2.5L1.5-1V2H4.5z';
const PICK = 'M-10-3C-6-9 6-9 10-3C6-5.4 4-5.6 1.6-5.6V11H-1.6V-5.6C-4-5.6-6-5.4-10-3z';
const SHIELD = 'M0-10L9-7V0C9 5 5 8.5 0 11C-5 8.5-9 5-9 0V-7z';
const STAR = 'M0-10L2.9-3.6L9.8-2.9L4.6 1.8L6.1 8.6L0 5.1L-6.1 8.6L-4.6 1.8L-9.8-2.9L-2.9-3.6z';
const BOLT = 'M2-11L-7 2H-1L-3 11L7-3H1z';
const ANVIL = 'M1 8h5v-2h16v5c-4 0-6 2-6 4h1l2 5H6l2-5h1c0-3-4-4-8-7z';
const BARS = 'M2 17h4v5H2zM7.5 12.5h4V22h-4zM13 8h4v14h-4z';
const FLASK = 'M9 1h6v3h-1v4l5.5 6v8.5h-15V14L10 8V4H9z';
const LOCK = 'M4 11h16v11H4z';
const TURN_CW = [line(3, 'M18.5 7.5A8 8 0 1 0 20 14'), 'M21.5 2v9h-9z'];
const mirror = (shape: Shape): Layer => ({
	...(typeof shape === 'string' ? { d: shape } : shape),
	t: 'translate(24 0) scale(-1 1)',
});

export const drawings: Record<string, Drawing> = {
	// --- Cards: fuel. ---
	thick_wick: { back: ['M4 13h16v9H4z', 'M4 12h3v5H4zM17 12h3v7h-3z', box(11, 10.5, 2, 4)], front: [put(FLAME, 12, 6.5, 0.72)], cut: [box(7, 15.5, 1.8, 4), box(15, 14.5, 1.8, 4)] },
	quench: { back: [line(2.6, 'M0 16.5q3-3.6 6 0t6 0t6 0t6 0M0 21.8q3-3.6 6 0t6 0t6 0t6 0')], front: [put(FLAME, 12, 7.6, 0.96)] },
	slow_burn: { back: ['M1 22l3-6h5l2 6zM8.5 14.5l3.5-3l3.5 3l-1.5 5h-4zM13 22l2-6h5l3 6z'], front: [put(FLAME, 12, 5.6, 0.62)] },
	deep_bank: { back: ['M2 2h4v16h12V2h4v20H2z', box(8, 11, 8, 5), 'M12 9.5L8 5h2.5V1h3v4H16z'] },
	hard_quench: { back: [put(FLAME, 12, 16, 0.98)], front: ['M12 10L7 4.5h3V0h4v4.5h3z'] },
	// Flow.
	bellows: { back: ['M5 2.5L17.5 9v6L5 21.5z', 'M0 1.5l5-1v5H0zM0 22.5l5 1v-5H0z', box(17.5, 10.4, 6.5, 3.2)], cut: [line(1.5, 'M8 3v18M11.4 4v16M14.8 5v14')] },
	white_heat: { back: [dot(12, 12, 5), 'M12 0l2 5.5h-4zM12 24l2-5.5h-4zM0 12l5.5-2v4zM24 12l-5.5-2v4zM3.5 3.5l5.3 2.5l-2.8 2.8zM20.5 3.5l-5.3 2.5l2.8 2.8zM3.5 20.5l5.3-2.5l-2.8-2.8zM20.5 20.5l-5.3-2.5l2.8-2.8z'] },
	spark: { back: [put(SPARK, 9.5, 13.5, 1.35), put(SPARK, 19, 5, 0.66)] },
	heavy_hand: { back: ['M3 8h4V4h4v-1h4v1h4v2h2v9l-3 4H7l-4-4z', box(7, 20.4, 11, 3)], cut: [line(1.4, 'M7 4v7M11 3v8M15 3v8M19 5v6M3 12.5h9.5v3')] },
	frostbrand: { back: [put(FLAKE, 15.5, 8.5, 1), put(FLAKE_ARMS, 15.5, 8.5, 1), line(3.2, 'M10 14L2 22')] },
	hobnails: { back: ['M5 0h9v9.5l8.5 4V18H3V7.5z', 'M3 19.3h4.3L5.15 24zM8.1 19.3h4.3L10.25 24zM13.2 19.3h4.3L15.35 24zM18.2 19.3h4.3L20.35 24z'], cut: [line(1.5, 'M9 4h5.5M9 7.8h5.5')] },
	draught: { back: [line(2.8, 'M1 9h13a3.6 3.6 0 1 0-3.4-4.6M1 14h18a3 3 0 1 1-2.8 4.4M1 19h9a2 2 0 1 1-1.8 2.8')] },
	// Risk.
	overheat: { back: ['M8 4a4 4 0 0 1 8 0v10a6 6 0 1 1-8 0z', line(2, 'M18.5 3.5h4M18.5 7.5h3M18.5 11.5h4')], cut: [line(1.6, 'M12 4v14')] },
	gamble: { back: ['M12 1C14 6 22 9 22 14.5C22 19 16 20 13.5 16.5L16 23H8L10.5 16.5C8 20 2 19 2 14.5C2 9 10 6 12 1z'] },
	loaded_dice: { back: [{ d: 'M3.5 3.5h17v17h-17z', t: 'rotate(14 12 12)' }], cut: [8, 16].flatMap((x) => [8, 16].map((y): Layer => ({ d: dot(x, y, 1.9), t: 'rotate(14 12 12)' }))).concat({ d: dot(12, 12, 1.9) }) },
	cold_forge: { back: [{ d: ANVIL, t: 'translate(1 6.5) scale(.86)' }], front: [put(FLAKE, 12.5, 5.6, 0.72)] },
	glass_edge: { back: ['M21 1L19 12L9 20L4 15L12 5z', line(3, 'M8.5 15.5L2 22')], cut: [line(1.6, 'M21 6l-6 1.5l1 3.5l-5 0l.5 4')] },
	hair_trigger: { back: ['M1 5h21v6h-9l-1 4H8.5L7 22H1.5L4 11H1z', box(18, 2.5, 2.5, 3)], cut: [dot(10, 12.2, 1.4)] },
	hollow_wick: { back: ['M6 11h12v12H6zM8.6 13.6v6.8h6.8v-6.8z'], front: ['M12 0C14 3 16 4.4 16 6.8A4 4 0 0 1 8 6.8C8 4.4 10.6 3 12 0zM12 5C11.4 6 10.6 6.4 10.6 7.4a1.4 1.4 0 0 0 2.8 0C13.4 6.4 12.6 6 12 5z'] },
	// Rule.
	collapse: { back: [{ d: box(2.5, 1.5, 6, 6), t: 'rotate(-14 5 4)' }, { d: box(14, 3, 6, 6), t: 'rotate(18 17 6)' }, { d: box(7.5, 9.5, 5.6, 5.6), t: 'rotate(8 10 12)' }, 'M1 17h6v6H1zM8.5 17H14v6H8.5zM18 19.5h5V23h-7.5v-6H18z'] },
	every_twist: { back: [line(2.6, 'M3.5 9A9 9 0 0 1 20 7.5M20.5 15A9 9 0 0 1 4 16.5'), 'M23 3v7.5h-7.5zM1 21v-7.5h7.5z', 'M7.5 12.5h3V9h3v3.5h3v3.2h-9z'] },
	linked_chain: { back: [{ d: 'M-1 8h9a4 4 0 0 1 0 8h-9a4 4 0 0 1 0-8zM-.5 10.6a1.4 1.4 0 0 0 0 2.8h8a1.4 1.4 0 0 0 0-2.8z', t: 'rotate(-45 12 12) translate(1.5 0)' }], front: [{ d: 'M14 8h9a4 4 0 0 1 0 8h-9a4 4 0 0 1 0-8zM15 10.6a1.4 1.4 0 0 0 0 2.8h8a1.4 1.4 0 0 0 0-2.8z', t: 'rotate(-45 12 12) translate(-.5 0)' }] },
	// Style: digging is a pick, the chain climbs, the plain hand is brickwork.
	plonking: { back: [put(PICK, 12.5, 12, 1.05, 45)] },
	dig_toll: { back: [put(PICK, 11, 10, 0.92, -45)], front: [put(FLAME, 6, 16.6, 0.72)] },
	dig_creed: { back: [box(1, 18, 6, 5), box(8.5, 18, 6, 5), box(18, 18, 5, 5)], front: [put(PICK, 12, 9.3, 0.8)] },
	striding: { back: [BARS, 'M18.5 3.5h4.5V22h-4.5z'] },
	stride_span: { back: [BARS], front: [put(FLAME, 19, 6.4, 0.66)] },
	stride_creed: { back: [BARS, 'M20.8 22l-3-5h1.6V6h2.8v11h1.6z'], cut: [line(1.7, 'M1 12L18 2')] },
	opener: { back: [box(2, 1, 3, 22), 'M6 2h16l-4 5.5l4 5.5H6z'], cut: [box(9.5, 2, 3.4, 3.7), box(6, 5.7, 3.5, 3.6), box(12.9, 5.7, 3.4, 3.6), box(9.5, 9.3, 3.4, 3.7)] },
	open_flare: { back: [dot(10, 15, 8), { d: 'M13 5h6v4h-6z', t: 'rotate(45 16 7)' }, line(2, 'M17.5 5.5l2-2')], front: [put(SPARK, 20.5, 3.5, 0.48)], cut: [line(1.8, 'M5.5 14.5a4.8 4.8 0 0 1 4-4')] },
	open_creed: { back: [dot(12, 12, 11.5)], cut: [...[0, 60, 120].map((a): Layer => ({ d: 'M10.4 0h3.2v4.6h-3.2zM10.4 19.4h3.2V24h-3.2z', t: `rotate(${a} 12 12)` })), `${dot(12, 12, 6.6)}${dot(12, 12, 5.2)}`, put(BOLT, 12, 12, 0.34)] },
	downstacker: { back: ['M12 13L5.5 6H10V1h4v5h4.5z', box(1, 14.5, 22, 3.6), box(1, 19.6, 22, 3.6)] },
	plain_edge: { back: ['M1 4h16v11H9l-8-4z', { d: 'M15 5h8v4h-8z' }], cut: [dot(5, 7.4, 1.5)], front: [put(FLAME, 17.5, 17, 0.72)] },
	plain_creed: { back: [box(1, 3, 13, 5.2), box(15.6, 3, 7.4, 5.2), box(1, 9.8, 7.4, 5.2), box(10, 9.8, 13, 5.2), box(1, 16.6, 13, 5.2), box(15.6, 16.6, 7.4, 5.2)] },
	// Ward.
	counterweight: { back: [box(10.8, 2, 2.4, 19), box(6, 20, 12, 3), line(2.4, 'M3 5h18'), 'M0 14l4-9l4 9c0 4-8 4-8 0zM16 14l4-9l4 9c0 4-8 4-8 0z'], cut: ['M2.4 13L4 8.8L5.6 13zM18.4 13L20 8.8L21.6 13z'] },
	free_hand: { back: ['M7 23L2 14.5L4 12.5L7 15V4.5h2.8V11h.9V1.5h2.8V11h.9V3h2.8v9h.9V6.5h2.8V17l-3.5 6z'] },
	floor_sweep: { back: [line(2.8, 'M21.5 1.5L13 11'), 'M10 8l6.5 6l-2 2.5L7.5 10zM6.5 11l7 6.3L9 23L1 16z'], cut: [line(1.3, 'M8.5 14.5L4 20M11 16.5L6.5 22')] },
	cold_shoulder: { back: [put(SHIELD, 12, 11.5, 1.12)], cut: [put(FLAKE, 12, 11, 0.82)] },
	coolant: { back: ['M12 1C15 6 20 10 20 15.5A8 7.7 0 0 1 4 15.5C4 10 9 6 12 1z'], cut: ['M12 20.5L7 15h3.4V9h3.2v6H17z'] },
	sifter: { back: ['M1 3h22v4h-2.4C20 12 16.5 14 12 14S4 12 3.4 7H1z', box(5, 16.5, 2.8, 2.8), box(10.6, 16.5, 2.8, 2.8), box(16.2, 16.5, 2.8, 2.8), box(10.6, 20.8, 2.8, 2.8)], cut: [line(1.3, 'M8 7.5v7M12 7.5v7M16 7.5v7')] },
	// Hunt.
	first_blood: { back: [put(SWORD, 9, 10.8, 1, 0)], front: ['M18.5 9C20 12 22.5 14 22.5 17a4 4 0 0 1-8 0C14.5 14 17 12 18.5 9z'] },
	executioner: { back: [line(3, 'M4 23L17 5.5')], front: ['M9 1.5C14 1 21 5.5 23 13.5C20 11.5 17.5 11.3 15 12.5L9.5 8C10.3 5.6 10.2 3.5 9 1.5z'] },
	riposte: { back: ['M0 2l5-1.5L10 2v11c0 4-2.5 7-5 9.5C2.5 20 0 17 0 13z', line(3.2, 'M24 5.5h-5a4 4 0 0 0 0 8h.5'), 'M17.5 9l6.5 5.5l-6.5 5.5z'] },
	breaker: { back: [{ d: HAMMER, t: 'translate(14.5 9.5) rotate(38) scale(.98)' }, 'M1 13l6 3.5L3.5 17zM5 23l3-5l1 5zM12 23l-1.5-5l5 4zM2 8l5 4.5L3 11z'] },
	long_stun: { back: ['M4 1h16v3.4H4zM4 19.6h16V23H4zM6 5.6h12c0 4-3.6 5-3.6 6.4s3.6 2.4 3.6 6.4H6c0-4 3.6-5 3.6-6.4S6 9.6 6 5.6z'], cut: ['M8.6 17.4L12 14l3.4 3.4z'] },
	overkill: { back: ['M4 13h16v4l-3 2v4h-2.4v-2h-1.4v2h-2.4v-2H9.4v2H7v-4l-3-2z'], cut: [box(7, 14.8, 3, 2.6), box(14, 14.8, 3, 2.6)], front: [put(FLAME, 12, 7.4, 0.86)] },
	spark_rain: { back: ['M9 1L7 12L2.5 14z', 'M17 0L15 9L10.5 12z', 'M22.5 7L20 18L15.5 20z', put(SPARK, 4, 18, 0.5), put(SPARK, 12, 16, 0.42), put(SPARK, 14, 21.5, 0.3)] },
	heat_drain: { back: ['M1 10h22L15 17v6l-6-2.5V17z'], front: [put(FLAME, 12, 5, 0.62)] },
	last_stand: { back: [box(4, 18.5, 16, 4.5), box(6, 12.5, 12, 4.6), box(8, 7, 5, 4.2), line(2, 'M14.5 11V0'), 'M15 0l8 3l-8 3.4z'] },
	four_hammer: { back: [box(1, 10.5, 22, 2.3), box(1, 13.9, 22, 2.3), box(1, 17.3, 22, 2.3), box(1, 20.7, 22, 2.3)], front: [{ d: HAMMER, t: 'translate(13 7) rotate(-48) scale(.84)' }] },
	// --- Curses. ---
	wild_spins: { back: [{ d: 'M-6-4h12v8h-12zM-1.3 4h2.6v11h-2.6z', t: 'translate(9 7.6) rotate(-45)' }], front: [line(3, 'M2.5 15.5l7 7M9.5 15.5l-7 7')] },
	ring_walls: { back: [box(4.5, 1, 3, 22), box(16.5, 1, 3, 22)], front: ['M24 12l-6-5.5v3.7H6V6.5L0 12l6 5.5v-3.7h12v3.7z'] },
	crossed_wires: { back: [line(3, 'M2 19C10 19 13 5 18 5'), 'M17 0l6 5l-6 5z'], front: [line(3, 'M2 5C10 5 13 19 18 19'), 'M17 14l6 5l-6 5z'] },
	loose_ratchet: { back: [dot(12, 12, 7.5), ...[0, 45, 90, 135].map((a): Layer => ({ d: 'M10 0h4l1 5H9zM10 24h4l1-5H9z', t: `rotate(${a} 12 12)` }))], cut: [dot(12, 12, 3.4)] },
	sticky_tongs: { back: [line(3, 'M7 1C7 9 17 10 17 17l-3 1.5M17 1C17 9 7 10 7 17l3 1.5'), 'M12 18c1.4 1.8 2.2 2.4 2.2 3.8a2.2 2.2 0 0 1-4.4 0C9.8 20.4 10.6 19.8 12 18z'], cut: [dot(12, 9.4, 0.9)] },
	turning_rack: { back: ['M0 0h7v3H3v4H0zM24 0h-7v3h4v4h3zM0 24h7v-3H3v-4H0zM24 24h-7v-3h4v-4h3z', 'M8.5 4.5l4 5h-2.3v9.5H6.8V9.5H4.5zM15.5 19.5l4-5h-2.3V5h-3.4v9.5h-2.3z'] },
	// --- What a foe is about to do. ---
	strike: { back: [put(SWORD, 12, 12, 1.12, 135)] },
	barrage: { back: [2, 9, 16].map((x, i) => `M${x + 3} ${22 - i * 3}l-4-6h2.2V${4 - i * 1.5}h3.6v${12 - i * 1.5}h2.2z`) },
	seal: { back: [box(1, 1, 6, 22), box(17, 1, 6, 22), line(1.8, 'M9.5 5h5M9.5 12h5M9.5 19h5')], cut: [line(1.6, 'M0 9l8-6M0 16l8-6M0 23l8-6M16 9l8-6M16 16l8-6M16 23l8-6')] },
	dark: { back: ['M0 12C4 6 8 4 12 4s8 2 12 8c-4 6-8 8-12 8S4 18 0 12z'], cut: [dot(12, 12, 3.6)], front: [line(3, 'M3.5 21.5l17-19')] },
	fog: { back: ['M6 12.5a5 5 0 0 1 .6-9.9A6.4 6.4 0 0 1 18.5 5a4 4 0 0 1-.5 7.5z', line(2.6, 'M1 16.5h15M19 16.5h4M4 21.5h4M11 21.5h10')] },
	heavy: { back: ['M8.6 8a4.6 4.6 0 1 1 6.8 0H19l4 15H1L5 8zM12 2.6a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 1 0 0-4.6z'], cut: ['M12 21l-4.5-4.6h2.9V11h3.2v5.4h2.9z'] },
	chill: { back: [put(FLAKE, 12, 12, 1.5), put(FLAKE_ARMS, 12, 12, 1.5)] },
	steal: { back: [put(FLAME, 8, 9.4, 1.02)], front: ['M23.5 17.5l-7 6v-3.8H9v-4.4h7.5v-3.8z'] },
	bar: { back: ['M2 2h20v20H2zM5 5v14h14V5z'], front: [line(3.2, 'M7.2 7.2l9.6 9.6M16.8 7.2l-9.6 9.6')] },
	guard: { back: ['M3 1h18v13l-9 9l-9-9z'], cut: [line(1.8, 'M12 1v22M3 9h18')] },
	mend: { back: [{ d: 'M-3.6-11v5.4L0-3.4l3.6-2.2V-11C8-9 8.4-2.6 2.6-.4V11h-5.2V-.4C-8.4-2.6-8-9-3.6-11z', t: 'translate(12 12) rotate(45) scale(1.08)' }] },
	smash: { back: ['M12 0l2.8 5.6L20.5 2l-.8 6.4l4.3 2.2l-3.8 3.4l2.4 6l-6.4-1L12 24l-4.2-5l-6.4 1l2.4-6L0 10.6l4.3-2.2L3.5 2l5.7 3.6z'], cut: ['M10.2 6.5h3.6l-.6 7h-2.4z', dot(12, 16.3, 1.5)] },
	counter: { back: ['M12 1l9 3.4v7c0 6-3.8 9.8-9 11.6C6.800 21.200 3 17.400 3 11.400v-7z'], cut: ['M8 8.500h6.500a3 3 0 0 1 0 6H11v2.500L6.800 13l4.200-4v2.500h3.300'] },
	rage: { back: ['M12 0l2.600 4.600L20 3l-1.200 5.200L24 11l-4.500 3.200L21 20l-5.600-1.200L12 24l-3.400-5.200L3 20l1.500-5.800L0 11l5.200-2.800L4 3l5.400 1.600z'], cut: ['M6.800 9.200l4 1.800-.6 2.200-3-.8z', 'M17.200 9.200l-4 1.800.6 2.200 3-.8z', 'M8.500 17c2-2 5-2 7 0z'] },
	// --- What the cards leave on a foe, what they are about, how hard it burns. ---
	burn: { back: [{ d: FLAME, t: 'translate(12 14) scale(1.45)' }], cut: [put(FLAME, 12.4, 18, 0.55)] },
	crack: { back: ['M2 1h20v22H2z'], cut: [line(2.6, 'M14.5 0L9 8.5L14.5 12.5L9.5 24M9 8.500L1 6M14.500 12.500L23 16')] },
	hit: { back: ['M13 0l2.500 7L23 4.500L18.500 11L24 15.500L16.500 16L15 24L10.500 17.500L3 20.500L6 14L0 10L7 8.500L6 2L11.500 6z'] },
	rule: { back: [box(7.5, 1, 9, 9), box(1.5, 13, 9, 9), box(13.5, 13, 9, 9)] },
	blaze: { back: ['M11 0C15 4 17 6.500 16.500 10.500C18.200 9.500 19 8 19 5.500C22.500 9 23.500 12 22.500 16C21.300 21 17 24 12 24S2.700 21 1.500 16C.6 12 2 9.500 4.500 7C4.700 9.200 5.500 10.500 7.200 11C6.700 6.500 9.500 4 11 0z'], cut: [put(FLAME, 12.2, 17.6, 0.78)] },
	// --- What a climb is fought with, and a challenge with its seal on it. ---
	hammer: { back: [{ d: 'M-8-7l1.500-1.500h13L8-7v6l-1.500 1.500h-13L-8-1zM-1.900 1.600h3.800v13.400h-3.800z', t: 'translate(14 9.500) rotate(40) scale(.98)' }] },
	awl: { back: [{ d: 'M0-17L1.700-2h-3.400zM-3.200-.6h6.400l1.200 3.400-1.800 8.200h-5.200l-1.800-8.200z', t: 'translate(9.500 14.500) rotate(42) scale(.98)' }], cut: [{ d: 'M-3.600 4.200h7.200v1.500h-7.200z', t: 'translate(9.500 14.500) rotate(42)' }] },
	chain: { back: [{ d: 'M-6-3.800H6A3.800 3.800 0 0 1 6 3.800H-6A3.800 3.800 0 0 1-6-3.800zM-5.400-1.200a1.200 1.200 0 0 0 0 2.400H5.400a1.200 1.200 0 0 0 0-2.400z', t: 'translate(17.200 6.800) rotate(-45) scale(.8)' }, put(SPARK, 6.8, 17.2, 0.98, 45), dot(6.8, 17.2, 4.9)], front: [line(2.8, 'M9 15l5.500-5.500')] },
	torch: { back: ['M6.500 12.500h11l-1.500 4H8z', 'M9.700 17.600h4.600L13.300 24h-2.600z'], front: ['M12.500-.5C13 3 18.500 4.500 18 9C17.600 11 16 11.600 12 11.600S6.200 11 6 8.600C5.900 6.600 7 5.600 7.600 4C8.200 5 8.700 5.400 9.500 5.500C9.300 3 10.500 1 12.500-.5z'] },
	dare: { back: ['M0 4h24v17H0z'], cut: [line(1.7, 'M0 4.500L12 14L24 4.500')], front: [put(FLAME, 12, 13.6, 0.78)] },
	// --- The road. ---
	battle: { back: [put(SWORD, 12, 12, 1.1, 45)], front: [put(SWORD, 12, 12, 1.1, -45)] },
	boss: { back: ['M0 1c0 6 2 8 5 9v7l4 6h6l4-6v-7c3-1 5-3 5-9c-2 3-4 4-7 4H7C4 5 2 4 0 1z'], cut: ['M6.5 10.5l4.5 2v2.5H8zM17.5 10.5l-4.5 2v2.5H16z', box(9, 18.5, 6, 1.6)] },
	miniboss: { back: ['M4 3l4 3h8l4-3v13l-4 6h-3v-7h-2v7H8l-4-6z'], cut: ['M6 10h5v2.8H7.5zM18 10h-5v2.8h3.5z'] },
	forge: { back: [{ d: ANVIL, t: 'translate(0 2)' }], front: [put(SPARK, 13, 3.6, 0.5)] },
	event: { back: ['M12 0l12 12l-12 12L0 12z'], cut: [line(2.6, 'M8.6 9.4a3.4 3.4 0 1 1 5 3c-1.2.8-1.6 1.2-1.6 2.8'), dot(12, 18, 1.6)] },
	dig: { back: [{ d: 'M-4-11h8v2.6H1.5V1H5v5c0 3-3 4.5-5 6c-2-1.5-5-3-5-6V1h3.5v-9.4H-4z', t: 'translate(12 12) rotate(40)' }] },
	survive: { back: [put(SHIELD, 12, 11.5, 1.12)], cut: [line(2.2, 'M12 5v7l4 2.6')] },
	elite: { back: ['M0.5 5L6.5 10.5L12 1L17.5 10.5L23.5 5L21 18H3z', box(3, 19.6, 18, 3.4)], cut: [put(SPARK, 12, 13.6, 0.42)] },
	rush: { back: [0, 7.2, 14.4].map((x) => `M${x} 3h4.6l5 9l-5 9h-4.6l5-9z`) },
	bomb: { back: [dot(10.5, 14.5, 9), { d: 'M13.5 4h6v4.5h-6z', t: 'rotate(42 16.5 6.2)' }, line(2, 'M18 4.5q1.5-3 4-2')], cut: [line(2.4, 'M10.5 8.5v6.5l4 2.6')] },
	vault: { back: ['M4 1h16l3 3v16h-3v3.5h-5V20H9v3.5H4V20H1V4z'], cut: [dot(12, 10.5, 6.6)], front: [dot(12, 10.5, 2.4), line(1.8, 'M12 5.5v10M7 10.5h10')] },
	// What a room does to the fight in it. The dark, the weight and the bellows are drawn already.
	'rule.spin': { back: TURN_CW, front: ['M8 9.5h8v3.2h-2.4v3.1h-3.2v-3.1H8z'] },
	'rule.quad': { back: [1.5, 7, 12.5, 18].map((y) => box(0.5, y, 14.5, 4.3)), front: ['M17.5 0.5h5.5v23h-5.5z'] },
	'rule.combo': { back: [0, 7.6, 15.2].map((y) => `M12 ${y}l11 6.2v4l-11-5.4l-11 5.4v-4z`) },
	'rule.tide': { back: [line(2.8, 'M0 17q3-3.6 6 0t6 0t6 0t6 0M0 22.3q3-3.6 6 0t6 0t6 0t6 0')], front: [put(UP, 12, 7, 1.05)] },
	'rule.glass': { back: ['M4.5 0.5h15l-1.3 9c-.5 3.2-2.2 4.8-4.5 5.4V20h4.8v3.5h-13V20h4.8v-5.1c-2.3-.6-4-2.2-4.5-5.4z'], cut: [line(1.8, 'M14.5 0l-3.5 4.5l3.5 2.5l-3.5 5')] },
	'rule.brittle': { back: ['M0 9h10.5l-2.8 4.6l3.4 2.2L8.3 22H0zM24 9H13.7l-2.6 4l3.5 2.3L11.7 22H24z'], front: ['M12 7.5l-2-6.5h4zM7.5 7L3 2.5l3-1.3zM16.5 7L21 2.5l-3-1.3z'] },
	'rule.nohold': { back: ['M1 1h8v3H4v5H1zM23 1h-8v3h5v5h3zM1 23h8v-3H4v-5H1zM23 23h-8v-3h5v-5h3z'], front: [line(3.6, 'M4.5 4.5l15 15M19.5 4.5l-15 15')] },
	// What the three places do of their own accord.
	lightning: { back: ['M5.5 13a5.3 5.3 0 0 1 .6-10.5A6.6 6.6 0 0 1 18.7 4.5a4.4 4.4 0 0 1-.5 8.5z'], front: [put(BOLT, 12, 15.5, 0.76)] },
	crucible: { back: [{ d: 'M-8.5-6.5h17v3h-1.5l-1.5 7l-3 3.5h-5l-3-3.5l-1.5-7h-1.5z', t: 'translate(9 9.5) rotate(42) scale(.92)' }, 'M15.6 16.4L19 14v6l4 3.5H11.5l4.1-3.5z'] },
	heart: { back: [put(HEART, 12, 12, 1.12)], cut: [line(2.2, 'M0 12h7l2.5-4.5l4 9l2.5-4.5h8')] },
	// --- Coins. ---
	ember: { back: ['M12 0l8 6l3 9l-6 8H7l-6-8l3-9z'], cut: [put(FLAME, 12, 13.4, 0.86)] },
	slag: { back: ['M7 5h10l3 7H4zM3.4 13.6h17.2L24 21.5H0z'] },
	life: { back: [put(HEART, 12, 12, 1.12)] },
	star: { back: [put(STAR, 12, 12.5, 1.15)] },
	card: { back: ['M2 4h12l2 2v14H2zM17.5 8 22 9.5 18 22l-3-1h2.5z'] },
	oil: { back: [FLASK], cut: ['M12 10.5c2 2.7 3.3 4.3 3.3 6a3.3 3.3 0 0 1-6.6 0c0-1.7 1.3-3.3 3.3-6z'] },
	// --- The Anvil. ---
	wick: { back: ['M7.5 13h9l-1.2 3h-6.6zM9 17.3h6L13.5 24h-3z'], front: [put(FLAME, 12, 6.7, 0.8)] },
	bank: { back: ['M1 23V9l5-7h12l5 7v14h-4.5V13L16 9.5H8L5.5 13v10z'], front: [put(FLAME, 12, 18.5, 0.72)] },
	sense: { back: ['M0 12C4 6 8 4 12 4s8 2 12 8c-4 6-8 8-12 8S4 18 0 12z'], cut: [put(FLAME, 12, 12.8, 0.8)] },
	preheat: { back: ['M4 1h16v22H4z'], cut: [put(FLAME, 12, 13, 0.95)] },
	lifeblood: { back: [put(HEART, 12, 12, 1.12)], cut: ['M10.2 6h3.6v3.8h3.8v3.6h-3.8v3.8h-3.6v-3.8H6.4V9.8h3.8z'] },
	warchest: { back: ['M2 10c0-5 2-7 5-7h10c3 0 5 2 5 7zM2 11.6h7.5v3h5v-3H22V22H2z', box(11, 10, 2, 3.2)] },
	tool_shear: { back: [line(2.6, 'M8 15.5L18 1M16 15.5L6 1'), 'M5.5 14a4.5 4.5 0 1 0 .01 0zM5.5 16.8a1.7 1.7 0 1 1-.01 0zM18.5 14a4.5 4.5 0 1 0 .01 0zM18.5 16.8a1.7 1.7 0 1 1-.01 0z'] },
	tool_cull: { back: [box(3, 2, 18, 3.4), box(3, 7.5, 18, 3.4), box(3, 13, 18, 3.4), box(3, 18.5, 18, 3.4)], front: [line(3, 'M1 21L23 3')] },
	tool_flare: { back: [line(3, 'M2 22L11.5 12.5')], front: [put(FLAME, 15, 9, 1, 25)] },
	// --- Quick play. ---
	sprint: { back: [dot(14, 14, 9), box(12, 1, 4, 3), line(2.4, 'M0 9h5M0 14h3.5M0 19h5')], cut: [line(2.4, 'M14 14.5l3.5-5')] },
	endless: { back: [line(3.6, 'M12 12C9 7.5 7.5 7 6 7a5 5 0 0 0 0 10c1.5 0 3-.5 6-5s4.5-5 6-5a5 5 0 0 1 0 10c-1.5 0-3-.5-6-5z')] },
	rising: { back: ['M12 0l7.5 8H14.5v6h-5V8H4.5z', box(1, 16, 9, 3.2), box(14, 16, 9, 3.2), box(1, 20.5, 15, 3.2), box(20, 20.5, 3, 3.2)] },
	bunker: { back: ['M1 19C1 9 5 5 12 5s11 4 11 14z', box(0, 20.5, 24, 3)], cut: [box(5.5, 11, 13, 3)] },
	duel: { back: ['M0 3h7v18H0zM24 3h-7v18h7z', put(BOLT, 12, 12, 0.72)], cut: [box(2.2, 6, 2.6, 5), box(19.2, 13, 2.6, 5)] },
	daily: { back: ['M2 4h20v19H2z', box(5.5, 0.5, 3.2, 5), box(15.3, 0.5, 3.2, 5)], cut: [box(2, 7.3, 20, 1.5), put(STAR, 12, 16, 0.56)] },
	// --- Oils and strangers. ---
	hot: { back: [FLASK], cut: [put(FLAME, 12, 16.2, 0.62)] },
	frost: { back: [FLASK], cut: [put(FLAKE, 12, 16, 0.56)] },
	scrap_dealer: { back: ['M0 5h4l2 4h17l-3 8H6L3 7.5H0z', dot(8.5, 20.5, 2.7), dot(17.5, 20.5, 2.7), { d: box(9, 1.5, 5, 5), t: 'rotate(15 11 4)' }, { d: box(15.5, 2.5, 4.5, 4.5), t: 'rotate(-12 18 5)' }] },
	tithe: { back: ['M1 11h22v12H1z'], cut: [box(5, 14, 14, 3)], front: [dot(12, 6, 5.5)] },
	stray_spark: { back: [put(SPARK, 16, 8, 1.12), line(2.2, 'M1 22c1-5 3-6 4.5-2.5M7.5 19.5c1-4 2.5-5 4-3.5')] },
	quench_trough: { back: ['M0 13h24l-3 10H3z', { d: 'M7 0h9v11.5H7z', t: 'rotate(10 12 6)' }], cut: [line(1.7, 'M3 17.5q2.25-2.6 4.5 0t4.5 0t4.5 0t4.5 0')] },
	// --- The interface. ---
	back: { back: ['M11 2v6h12v8H11v6L1 12z'] },
	close: { back: [line(4.2, 'M3.5 3.5l17 17M20.5 3.5l-17 17')] },
	settings: { back: [line(2.8, 'M1 5h22M1 12h22M1 19h22')], front: [box(14, 2, 4.5, 6), box(5, 9, 4.5, 6), box(12, 16, 4.5, 6)] },
	records: { back: ['M1 13h6.5v10H1zM8.8 5h6.4v18H8.8zM16.5 16H23v7h-6.5z'] },
	play: { back: ['M4 1.5L22 12L4 22.5z'] },
	pause: { back: [box(4, 2, 6, 20), box(14, 2, 6, 20)] },
	retry: { back: [line(3.4, 'M5.5 6.5A9 9 0 1 1 3 13'), 'M1.5 1v9.5H11z'] },
	home: { back: ['M12 1l12 11h-3.5v11H14v-7h-4v7H3.5V12H0z'] },
	sound: { back: ['M0 8h5l7-6v20l-7-6H0z', line(2.6, 'M15 8a5.5 5.5 0 0 1 0 8M18 4a11 11 0 0 1 0 16')] },
	music: { back: ['M8 3l14-3v5L11 7.4V19H8z', dot(7, 19.5, 4), box(19, 2, 3, 14), dot(18, 16.5, 4)] },
	touch: { back: ['M8 23L2.5 15.5L4.5 13.5L8 15.5V7h3.4v6l8.6 2v4l-2 4z', line(2, 'M4.5 8.5a5.3 5.3 0 1 1 10.4 0')] },
	keyboard: { back: ['M0 5h24v15H0z'], cut: [box(3, 8, 3, 3), box(8, 8, 3, 3), box(13, 8, 3, 3), box(18, 8, 3, 3), box(6, 14, 12, 3)] },
	lock: { back: [LOCK, line(3, 'M7.5 11V7a4.5 4.5 0 0 1 9 0v4')], cut: [dot(12, 15.5, 1.9), box(11, 16, 2, 3.5)] },
	check: { back: [line(4.4, 'M2 12.5l7 7L22 4.5')] },
	plus: { back: [box(9.8, 2, 4.4, 20), box(2, 9.8, 20, 4.4)] },
	minus: { back: [box(2, 9.8, 20, 4.4)] },
	'arrow-up': { back: [put(UP, 12, 12, 1.7)] },
	'arrow-right': { back: [put(UP, 12, 12, 1.7, 90)] },
	'arrow-down': { back: [put(UP, 12, 12, 1.7, 180)] },
	'arrow-left': { back: [put(UP, 12, 12, 1.7, 270)] },
	'rotate-cw': { back: TURN_CW },
	'rotate-ccw': { back: TURN_CW.map(mirror) },
	flip: { back: [line(3, 'M6 20V9a5.5 5.5 0 0 1 11 0v4'), 'M10.5 12h13L17 20.5z', box(2, 20, 8, 3)] },
	hold: { back: ['M1 1h8v3H4v5H1zM23 1h-8v3h5v5h3zM1 23h8v-3H4v-5H1zM23 23h-8v-3h5v-5h3z', 'M6.5 12.2h3.7V8.5h3.7v3.7h3.7v3.7H6.5z'] },
	drop: { back: ['M12 17.5L4 9h5V1h6v8h5z', box(2, 19.5, 20, 3.5)] },
	target: { back: [`${dot(12, 12, 9)}${dot(12, 12, 6)}`, dot(12, 12, 2.6), box(10.7, 0, 2.6, 5), box(10.7, 19, 2.6, 5), box(0, 10.7, 5, 2.6), box(19, 10.7, 5, 2.6)] },
	share: { back: [line(2.6, 'M18 5L6 12l12 7'), dot(18.5, 4.5, 4), dot(5, 12, 4), dot(18.5, 19.5, 4)] },
	globe: { back: [dot(12, 12, 11)], cut: [line(1.7, 'M0 12h24M12 0v24M12 1C4 7 4 17 12 23M12 1c8 6 8 16 0 22')] },
	trophy: { back: ['M5 1h14v8c0 4-3 6.5-5 7v3h4v4H6v-4h4v-3c-2-.5-5-3-5-7z', line(2.4, 'M5.5 4H1.8c0 5 1.7 7 5 7.5M18.5 4h3.7c0 5-1.7 7-5 7.5')] },
	skull: { back: [put(SKULL, 12, 12.5, 1.15)] },
	shield: { back: [put(SHIELD, 12, 11.5, 1.12)], cut: ['M12 4v16c3.6-2 6.5-4.4 6.5-8.4V6.2z'] },
	bolt: { back: [put(BOLT, 12, 12, 1.05)] },
	clock: { back: [dot(12, 12, 11)], cut: [line(2.6, 'M12 5v8h5.5')] },
};

const same: Record<string, string> = {
	drive: 'bolt', break: 'breaker', fight: 'battle', score: 'trophy', lines: 'tool_cull',
	'rule.dark': 'dark', 'rule.heavy': 'heavy', 'rule.bellows': 'bellows',
};
for (const [name, as] of Object.entries(same)) drawings[name] = drawings[as]!;
