import * as THREE from 'three';
import { Dice } from './math';

// What every surface in the hall shares: the clock, the grain, and how lit
// the air is. One object, so one write reaches every material.
export const shared = {
	uTime: { value: 0 },
	uNoise: { value: null as THREE.Texture | null },
	uFloor: { value: -1.4 },
	uFlood: { value: 0 }, // A quad: the whole hall is lit for a moment.
	uOver: { value: 0 }, // Overdrive, eased.
	uDim: { value: 1 }, // The room holding its breath while the foe winds up.
	uFoeX: { value: 0 },
	uDark: { value: 0 }, // Only what is near the piece can be seen,
	uLamp: { value: new THREE.Vector2(0, 16) }, // and this is where it is.
	uDead: { value: 0 }, // The run is over: the colour leaves the stack.
	uBoard: { value: new THREE.Vector4(-9, -9, -9, -9) }, // The well on the screen: nothing may linger over it.
	uNext: { value: new THREE.Vector4(-9, -9, -9, -9) }, // Nor over what stands beside it.
	uHold: { value: new THREE.Vector4(-9, -9, -9, -9) },
	// The air of the place (see place.ts): near the floor, up high, round the foe.
	uAirLow: { value: new THREE.Vector3(0.105, 0.026, 0.008) },
	uAirHigh: { value: new THREE.Vector3(0.011, 0.017, 0.026) },
	uAirFoe: { value: new THREE.Vector3(0.12, 0.028, 0.006) },
	uAir: { value: new THREE.Vector3(0.024, 0.085, 1) }, // How thick, how soon the low air ends, how much a blaze lights it.
	uBolt: { value: 0 }, // Lightning: the whole yard, for a moment.
	uPulse: { value: new THREE.Vector4(0, 0, 0, 0) }, // A beat of the heart going through the room: from where, and how far it is.
	uPulseK: { value: 0 },
};

export const COMMON = /* glsl */ `
uniform float uTime, uFloor, uFlood, uOver, uDim, uFoeX, uDark, uDead;
uniform vec2 uLamp;
uniform vec4 uBoard, uNext, uHold, uPulse;
uniform vec3 uAirLow, uAirHigh, uAirFoe, uAir;
uniform float uBolt, uPulseK;
float within(vec2 at, vec4 box) {
	vec2 k = smoothstep(vec2(0.), vec2(.025), at - box.xy) * smoothstep(vec2(0.), vec2(.025), box.zw - at);
	return k.x * k.y;
}
// How much of it, 0..1, is something the player has to read.
float reading(vec2 at) { return max(within(at, uBoard), max(within(at, uNext), within(at, uHold))); }
uniform sampler2D uNoise;
vec4 grain(vec2 p) { return texture2D(uNoise, p); }
// Colour of hot iron, dark red to white, in linear light well past 1.
vec3 ember(float t) {
	t = clamp(t, 0., 1.);
	vec3 c = mix(vec3(.004,.0006,.0003), vec3(.42,.022,.004), smoothstep(0.,.3,t));
	c = mix(c, vec3(1.9,.27,.022), smoothstep(.26,.56,t));
	c = mix(c, vec3(4.2,1.35,.16), smoothstep(.52,.8,t));
	return mix(c, vec3(7.5,4.9,2.1), smoothstep(.78,1.,t));
}
float molten(vec2 p, float speed) {
	float a = grain(p * .045 + vec2(uTime * .013, -uTime * .021) * speed).z;
	float b = grain(p * .11 + vec2(-uTime * .03, uTime * .017) * speed + a * .22).z;
	return a * .55 + b * .6;
}
// Air. One colour near the floor, another up high, thicker with distance.
vec3 haze(vec3 col, vec3 w) {
	float d = max(0., -w.z - 5.);
	float f = 1. - exp(-d * uAir.x);
	float up = clamp(exp(-(w.y - uFloor) * uAir.y), 0., 1.);
	vec3 low = uAirLow * (1. + (uOver * 3.2 + uFlood * 5.) * uAir.z);
	vec3 air = mix(uAirHigh, low, up) * mix(.55, 1., uDim);
	air += uAirFoe * exp(-abs(w.x - uFoeX) * .09) * (.35 + uOver * 1.8 * uAir.z + (1. - uDim) * 1.2) * f;
	air += vec3(.42, .62, .72) * uBolt;
	col = mix(col, air, f);
	// It goes round the board, not over it.
	if (uPulseK > .001 && (w.z < -1.5 || w.y < -.9)) {
		float off = (distance(w, uPulse.xyz) - uPulse.w) * (w.y < -.9 ? .3 : .16);
		col += vec3(1.5, 1.05, .52) * uPulseK * exp(-off * off);
	}
	return col;
}
`;

// What is thrown over at a foe goes round everything that has to be read: the
// board, the two rows over it where a piece is born, and what stands beside.
export const VEIL = /* glsl */ `
float veiled(vec2 at) {
	vec4 well = uBoard; well.w += (well.w - well.y) * .1;
	return max(within(at, well), max(within(at, uNext), within(at, uHold)));
}
`;

// The heart's own fire: gold where it is coolest, and white.
export const PALE = /* glsl */ `
vec3 pale(float t) {
	t = clamp(t, 0., 1.);
	vec3 c = mix(vec3(.04,.01,.003), vec3(.55,.17,.03), smoothstep(0., .4, t));
	c = mix(c, vec3(1.45,.78,.25), smoothstep(.32, .68, t));
	return mix(c, vec3(2.5,2.05,1.35), smoothstep(.62, 1., t));
}
`;

// Tileable noise baked once: a slope in xy, soft clouds in z, cracks in w.
export function bakeNoise(size = 256): THREE.DataTexture {
	const dice = new Dice(77);
	const clouds = new Float32Array(size * size);
	const fine = new Float32Array(size * size);
	const layer = (out: Float32Array, cells: number, gain: number) => {
		const g = Float32Array.from({ length: cells * cells }, () => dice.next());
		for (let y = 0; y < size; y++) {
			const fy = (y / size) * cells;
			const y0 = Math.floor(fy);
			let ty = fy - y0;
			ty = ty * ty * (3 - 2 * ty);
			for (let x = 0; x < size; x++) {
				const fx = (x / size) * cells;
				const x0 = Math.floor(fx);
				let tx = fx - x0;
				tx = tx * tx * (3 - 2 * tx);
				const x1 = (x0 + 1) % cells;
				const y1 = ((y0 + 1) % cells) * cells;
				const a = g[y0 * cells + x0]! * (1 - tx) + g[y0 * cells + x1]! * tx;
				const b = g[y1 + x0]! * (1 - tx) + g[y1 + x1]! * tx;
				out[y * size + x]! += (a * (1 - ty) + b * ty) * gain;
			}
		}
	};
	for (const [n, g] of [[4, 0.42], [8, 0.27], [16, 0.16], [32, 0.1], [64, 0.05]] as const) layer(clouds, n, g);
	for (const [n, g] of [[16, 0.4], [32, 0.3], [64, 0.2], [128, 0.1]] as const) layer(fine, n, g);
	const seeds = Array.from({ length: 40 }, () => [dice.next() * size, dice.next() * size] as const);
	const data = new Uint8Array(size * size * 4);
	const at = (x: number, y: number) => fine[((y + size) % size) * size + ((x + size) % size)]!;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			let first = 1e9;
			let second = 1e9;
			for (const [sx, sy] of seeds) {
				const dx = Math.min(Math.abs(x - sx), size - Math.abs(x - sx));
				const dy = Math.min(Math.abs(y - sy), size - Math.abs(y - sy));
				const d = Math.hypot(dx, dy);
				if (d < first) [first, second] = [d, first];
				else if (d < second) second = d;
			}
			const i = (y * size + x) * 4;
			data[i] = 127.5 + Math.max(-1, Math.min(1, (at(x + 1, y) - at(x - 1, y)) * 7)) * 127;
			data[i + 1] = 127.5 + Math.max(-1, Math.min(1, (at(x, y + 1) - at(x, y - 1)) * 7)) * 127;
			data[i + 2] = Math.max(0, Math.min(1, (clouds[y * size + x]! - 0.5) * 1.9 + 0.5)) * 255;
			data[i + 3] = Math.min(1, (second - first) / 22) * 255;
		}
	}
	const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.magFilter = THREE.LinearFilter;
	tex.minFilter = THREE.LinearMipmapLinearFilter;
	tex.generateMipmaps = true;
	tex.anisotropy = 4;
	tex.needsUpdate = true;
	return tex;
}
