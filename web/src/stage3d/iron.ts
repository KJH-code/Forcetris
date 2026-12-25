import * as THREE from 'three';
import { COMMON, PALE, shared, VEIL } from './glsl';

export type IronKind = 'plain' | 'block' | 'foe' | 'shard' | 'floor' | 'tool';
type Uniforms = Record<string, { value: unknown }>;

interface Options {
	kind: IronKind;
	color?: THREE.ColorRepresentation;
	rough?: number;
	metal?: number;
	grain?: number; // How many times the grain repeats per unit.
	uniforms?: Uniforms;
	scars?: boolean;
}

const VERTEX_HEAD: Record<IronKind, string> = {
	plain: 'attribute vec4 aSurf; varying vec4 vSurf;',
	block: 'attribute vec4 aJoin; attribute vec3 aHeat; varying vec4 vJoin; varying vec3 vHeat; varying vec3 vCell;',
	foe: 'attribute vec4 aSurf; varying vec4 vSurf;',
	shard: 'attribute vec2 aHeat; varying vec2 vHeat;',
	floor: '',
	tool: 'attribute vec4 aSurf; attribute vec2 aHeat; varying vec4 vSurf; varying vec2 vHeat; varying vec4 vPage;',
};

// A block is stored as corner signs plus a bevel direction, so one mesh can
// close its bevels wherever the neighbour belongs to the same casting.
const BLOCK_NORMAL = /* glsl */ `
	vJoin = aJoin; vHeat = aHeat;
	vec2 shut = vec2(position.x > 0. ? aJoin.y : aJoin.w, position.y > 0. ? aJoin.x : aJoin.z);
	vec3 dir = normal; dir.xy *= 1. - shut;
	vec3 objectNormal = length(dir) > .01 ? normalize(dir) : vec3(0., 0., 1.);
`;
const BLOCK_BEGIN = /* glsl */ `
	vec3 transformed = position * (.485 - .085) + dir * .085;
	transformed.xy = mix(transformed.xy, position.xy * .5, shut);
	vCell = transformed;
	vObj = transformed + vec3(aHeat.y * 7.13, aHeat.y * 3.71, 0.);
`;

const FRAG_HEAD: Record<IronKind, string> = {
	plain: 'varying vec4 vSurf;',
	block: 'varying vec4 vJoin; varying vec3 vHeat; varying vec3 vCell;',
	foe: 'varying vec4 vSurf; uniform float uFire, uEyes, uSear, uTint, uSil, uSide, uWound, uFury, uCrack, uBeat, uBurn, uChill, uRage; uniform vec4 uHeart;',
	shard: 'varying vec2 vHeat;',
	floor: 'uniform vec4 uChannel; uniform vec3 uWet; uniform float uRain, uPale; uniform sampler2D uMirror; uniform float uMirrorOn; varying vec4 vMirror;',
	tool: 'varying vec4 vSurf; varying vec2 vHeat; varying vec4 vPage;',
};

// Some foes burn cold.
const TINTED = 'vec3 tinted(vec3 c) { return mix(c, c.bgr * vec3(.5, 1.25, 1.) + c.g * vec3(.1, .5, .3), max(step(.5, uTint) * step(uTint, 1.5), uChill)); }';

// Rings where the rain comes down, as a push on the normal.
const DROPS = /* glsl */ `
vec2 drops(vec2 p) {
	vec2 sum = vec2(0.);
	for (int i = 0; i < 2; i++) {
		vec2 at = p * (i == 0 ? .62 : .94) + float(i) * 3.7;
		vec2 id = floor(at);
		float seed = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
		float age = fract(uTime * (.9 + seed * .5) + seed * 7.);
		vec2 off = at - id - .5 - (vec2(fract(seed * 13.7), fract(seed * 71.3)) - .5) * .5;
		float r = length(off);
		sum += off / max(r, .01) * sin((r - age * .42) * 46.) * smoothstep(.09, 0., abs(r - age * .42)) * (1. - age);
	}
	return sum * .5;
}`;

const ALBEDO: Record<IronKind, string> = {
	plain: 'diffuseColor.rgb *= mix(1., 2.4, vSurf.x * (.4 + nz.z)) * vSurf.y;',
	block: /* glsl */ `
		float ex = vCell.x > 0. ? mix(.5 - vCell.x, 1., vJoin.y) : mix(.5 + vCell.x, 1., vJoin.w);
		float ey = vCell.y > 0. ? mix(.5 - vCell.y, 1., vJoin.x) : mix(.5 + vCell.y, 1., vJoin.z);
		float rim = min(ex, ey);
		// The seam a joined cell still shows, so rows can be counted.
		vec2 g = abs(vCell.xy);
		float seam = smoothstep(.44, .5, max(g.x, g.y));
		float worn = 1. - smoothstep(.05, .13, rim);
		// What it is: 1 falling, 2 frozen, 3 out of use, 4 slag from below.
		float alive = step(.5, vHeat.z) * step(vHeat.z, 1.5);
		float ice = step(1.5, vHeat.z) * step(vHeat.z, 2.5);
		float slag = step(3.5, vHeat.z);
		float grey = max(step(2.5, vHeat.z) * step(vHeat.z, 3.5), uDead);
		vec3 own = mix(vColor.rgb, vec3(.42, .82, .95), ice * .72);
		own = mix(own, vec3(dot(own, vec3(.3, .5, .2)) * .3), grey);
		diffuseColor.rgb = own * mix(.74, 1.12, nz.z);
		diffuseColor.rgb = mix(diffuseColor.rgb * (1. - seam * .3 * step(.2, rim)), mix(own, vec3(1.), .3), worn * .7);
		diffuseColor.rgb *= mix(.45, 1., smoothstep(-.5, .34, vCell.z));
		diffuseColor.rgb *= mix(1., smoothstep(.13, .19, max(g.x, g.y)) * .9 + .1, slag);`,
	// Cracks run through the iron from where it was struck: `split` is how far
	// inside one this is, `lip` how near, and both are sunk into the plate.
	foe: /* glsl */ `
		diffuseColor.rgb *= mix(1., 2.6, vSurf.x * (.35 + nz.z)) * vSurf.y;
		float split = 0., deepIn = 0.;
		if (uCrack > .01 && vSurf.z < .01 && vSurf.w < .02) {
			vec2 cq = (vObj.xy + vObj.z * vec2(.73, .41)) * .052 + (nz2.xy - .5) * .016;
			float far = length(vObj.xy - uHeart.xy) / uHeart.z + (nz.z - .5) * .5;
			float left = clamp((uCrack * 1.25 - far) * 2.2, 0., 1.);
			float wide = .02 + .115 * left * (.35 + .65 * uCrack);
			float w = grain(cq).w;
			float under = grain(cq + normalize(vViewPosition).xy * .012).w;
			split = step(.001, left) * (1. - smoothstep(wide * .7, wide, w));
			deepIn = 1. - smoothstep(0., wide * 1.1, under);
			float lit = grain(cq + vec2(.006, -.006)).w - w;
			float lip = step(.001, left) * (1. - smoothstep(wide, wide * 2.4, w));
			diffuseColor.rgb *= 1. + lip * clamp(lit * 14., -.75, 1.6);
			diffuseColor.rgb *= 1. - split * .92;
		}
		diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .25, .34) * (.4 + nz.z * 1.1) * (1. + vSurf.x * 2.6), uChill * .75);
		diffuseColor.rgb *= 1. - uBurn * .45 * smoothstep(.35, .6, nz2.z);`,
	shard: '',
	floor: '',
	tool: 'if (veiled(vPage.xy / vPage.w) > .5) discard; diffuseColor.rgb *= mix(1., 2.2, vSurf.x * (.4 + nz.z)) * vSurf.y;',
};

const EMISSIVE: Record<IronKind, string> = {
	plain: 'if (vSurf.z > .01) totalEmissiveRadiance += ember(vSurf.z * (.62 + nz.z * .4) * (.8 + .2 * uDim) + uOver * .22 + uFlood * .2);',
	block: /* glsl */ `
		float core = smoothstep(.0, .42, rim);
		float crust = nz.z * .5 + nz2.z * .5;
		float top = smoothstep(-.5, .3, vCell.z);
		float heat = vHeat.x * mix(.7, 1.02, core) - (1. - vHeat.x) * crust * .5;
		// Never left to the lamps alone: a colour has to be told at a glance.
		totalEmissiveRadiance += own * mix(.34, .62, worn) * top * (1. - grey * .6) * (1. - slag * .5);
		totalEmissiveRadiance += ember(heat) * smoothstep(.0, .12, vHeat.x) * mix(.5, 1., top) * (1. - alive);
		diffuseColor.rgb *= 1. - smoothstep(.1, .7, vHeat.x) * .9 * (1. - alive);
		diffuseColor.rgb *= 1. - alive * .72;
		// Falling: its own colour, lit from inside, in a white-hot skin.
		totalEmissiveRadiance += alive * top * (own * own * (.34 + .3 * core) + own * .12 + ember(.74 + .1 * nz2.z) * worn * smoothstep(.16, .03, rim) * .7);`,
	foe: /* glsl */ `
		float lit = vSurf.z;
		if (vSurf.w > 1.5) {
			// The fire under the plates, seen where a piece has come away.
			float roil = molten(vObj.xy * 2.1 + vec2(0., -uTime * 1.6) + normalize(vViewPosition).xy * 4., 7.);
			totalEmissiveRadiance += tinted(ember(.16 + roil * .6 + uFury * .12)) * uWound * (.25 + uFire * .75);
			diffuseColor.rgb *= .3;
		} else if (vSurf.w > .02) {
			// A torn face, lit from behind by the same fire.
			float deep = smoothstep(.3, 1., vSurf.w + (nz2.z - .5) * .35);
			totalEmissiveRadiance += tinted(ember(.1 + deep * .58)) * deep * uWound * (.3 + uFire * .7);
		} else
		if (lit > .01) {
			// A furnace seen through a hole: the fire sits behind the plate.
			vec2 par = normalize(vViewPosition).xy * 1.1;
			float roil = molten(vec2(vObj.x * 1.7, vObj.y * 1.7 - uTime * 2.2) + par * 5., 9.);
			float power = lit > 1.5 ? uEyes : uFire;
			float heat = lit > 1.5 ? .8 + roil * .2 : .33 + roil * .52 + uFury * .17 + uRage * .12;
			vec3 glow = ember(heat * min(1., .35 + power * .65) + max(0., power - 1.) * .13);
			totalEmissiveRadiance += tinted(glow) * power * (lit > 1.5 ? 1.15 : 1.);
			diffuseColor.rgb *= .1;
		} else {
			// White light rolling over the plates that face the board.
			float skin = pow(clamp(dot(normal, normalize(vec3(uSide * -.8, -.35, .5))), 0., 1.), 2.5);
			totalEmissiveRadiance += ember(uSear * (.3 + skin * .62) * (.75 + nz.z * .4)) * uSear * skin * 1.1;
			float edge = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
			// Each time it turns, the iron round the heart is nearer to melting.
			float near = 1. - smoothstep(.1, 1.05, length(vObj.xy - uHeart.xy) / uHeart.z);
			float soak = uFury * near * (.35 + nz.z * .75) + uRage * (.2 + nz.z * .55 + nz2.z * .3) * (.8 + .2 * uBeat);
			totalEmissiveRadiance += tinted(ember(soak * .52)) * smoothstep(.06, .5, soak) * .8;
			totalEmissiveRadiance += vec3(2.2, .16, .05) * pow(edge, 3.) * uRage * (.5 + .5 * uBeat);
			// Lit by what is burning on it.
			totalEmissiveRadiance += ember(.2 + .3 * uBurn * nz2.z) * uBurn * smoothstep(.4, .75, nz.z + uBurn * .12) * .8;
			// Shut tight, and cold to the touch.
			float sheen = smoothstep(.16, 0., abs(fract(vObj.y * .07 + vObj.x * .025 - uTime * .55) - .5));
			totalEmissiveRadiance += vec3(.16, .95, 1.5) * (pow(edge, 2.4) * 1.5 + .02 + vSurf.x * .35 + sheen * .4) * uChill;
			// What is in a crack is the player's own fire: never the foe's colour.
			totalEmissiveRadiance += mix(vec3(2.4, .55, .06), vec3(8.5, 6.2, 2.9), deepIn * (.45 + .55 * uBeat)) * split * (.55 + .75 * uBeat);
		}
		diffuseColor.rgb *= 1. - uSil * .8;`,
	shard: 'totalEmissiveRadiance += ember(vHeat.x * (.72 + nz.z * .4)) * smoothstep(0., .1, vHeat.x); diffuseColor.rgb *= 1. - vHeat.x * .8;',
	floor: /* glsl */ `
		float wob = (grain(vWPos.xz * .021).z - .5) * 3.6;
		float dl = abs(vWPos.x - uChannel.x + wob + sin(vWPos.z * .11) * 1.1);
		float dr = abs(vWPos.x - uChannel.y + wob - sin(vWPos.z * .09 + 1.) * 1.3);
		float dc = abs(vWPos.z - uChannel.w + wob * .7);
		float wide = uChannel.z * (1. + uOver * 1.7 + uFlood * .8);
		float river = min(min(dl, dr), dc) - wide;
		river += (grain(vWPos.xz * .09).z - .5) * .8;
		float melt = 1. - smoothstep(-.12, .1, river);
		float flow = molten(vWPos.xz * vec2(2.2, 1.2) + vec2(0., uTime * .8), 3.);
		float skin = smoothstep(.1, .5, grain(vWPos.xz * .055 + vec2(uTime * .004, uTime * .012)).w);
		float heat = clamp(flow * mix(1.05, .62, skin * (1. - uOver * .7)) + uFlood * .25 + uOver * .12, 0., .93);
		totalEmissiveRadiance += mix(ember(heat), pale(heat + .12) * 1.5, uPale) * melt * mix(.6, 1., uDim);
		// The bank next to the metal is warm too.
		float bank = .52 * exp(-max(river, 0.) * 1.15);
		totalEmissiveRadiance += mix(ember(bank), pale(bank * .9) * bank, uPale) * (1. - melt) * .8;
		if (uPale > .01) {
			// Nothing here ever quite cools: it shows in every crack of the floor.
			float split = grain(vWPos.xz * .021 + .4).w + (nz2.z - .5) * .13 + smoothstep(.62, .36, grain(vWPos.xz * .0113).z) * .2;
			totalEmissiveRadiance += pale(.86 - split * 3.4) * smoothstep(.17, .02, split) * (1. - melt) * uPale * mix(.3, .8, uDim) * (.4 + nz.z * .8);
		}
		diffuseColor.rgb *= 1. - melt;`,
	// Straight out of the fire: scale on it, and darker where it turns away.
	tool: /* glsl */ `
		float hot = vHeat.x * vSurf.z;
		float turned = .5 + .5 * clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
		totalEmissiveRadiance += ember(hot * (.8 + nz.z * .26) - smoothstep(.45, .7, nz2.z) * .2 * (1.15 - hot)) * smoothstep(0., .1, hot) * turned;
		diffuseColor.rgb *= 1. - smoothstep(.1, .7, hot) * .8;`,
};

// Where something hot went in: all along the way it took through. Only for a
// foe that such things are thrown at.
const SCARS = /* glsl */ `
		if (vSurf.z < .01 && vSurf.w < .02) for (int i = 0; i < 2; i++) {
			if (uScar[i].w < .01) continue;
			vec3 off = vObj - uScar[i].xyz;
			off -= uScarTo[i].xyz * dot(off, uScarTo[i].xyz);
			float burnt = uScar[i].w * (1. - smoothstep(.1, 1., length(off) / uScarTo[i].w + (nz.z - .5) * .7));
			totalEmissiveRadiance += ember(burnt * (.74 + nz2.z * .3)) * smoothstep(0., .16, burnt);
		}`;

export function iron({ kind, color = '#ffffff', rough = 0.5, metal = 0.75, grain = 0.11, uniforms = {}, scars = false }: Options): THREE.MeshStandardMaterial {
	const mat = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: kind === 'plain' || kind === 'foe' || kind === 'tool' });
	mat.customProgramCacheKey = () => `iron-${kind}${scars ? '-scars' : ''}`;
	const uGrain = { value: grain };
	mat.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, shared, uniforms, { uGrain });
		let v = shader.vertexShader.replace(
			'#include <common>',
			`#include <common>\nvarying vec3 vObj, vWPos; ${VERTEX_HEAD[kind]} ${kind === 'floor' ? 'uniform mat4 uMirrorMat; varying vec4 vMirror;' : ''}`,
		);
		if (kind === 'block') {
			v = v.replace('#include <beginnormal_vertex>', BLOCK_NORMAL).replace('#include <begin_vertex>', BLOCK_BEGIN);
		} else {
			const surf = kind === 'plain' || kind === 'foe' ? 'vSurf = aSurf;' : kind === 'shard' ? 'vHeat = aHeat;' : kind === 'tool' ? 'vSurf = aSurf; vHeat = aHeat; vObj += aHeat.y * vec3(5.3, 2.9, 0.);' : '';
			v = v.replace('#include <begin_vertex>', `#include <begin_vertex>\nvObj = transformed; ${surf}`);
		}
		v = v.replace(
			'#include <project_vertex>',
			`#include <project_vertex>
			vec4 wp = vec4(transformed, 1.);
			#ifdef USE_INSTANCING
				wp = instanceMatrix * wp;
			#endif
			wp = modelMatrix * wp;
			vWPos = wp.xyz;
			${kind === 'floor' ? 'vMirror = uMirrorMat * wp;' : kind === 'tool' ? 'vPage = gl_Position;' : ''}`,
		);
		shader.vertexShader = v;
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${COMMON}\nvarying vec3 vObj, vWPos; uniform float uGrain; ${FRAG_HEAD[kind]} ${scars ? 'uniform vec4 uScar[2], uScarTo[2];' : ''} ${kind === 'foe' ? TINTED : kind === 'floor' ? PALE + DROPS : kind === 'tool' ? VEIL : ''}`)
			.replace(
				'#include <color_fragment>',
				`#include <color_fragment>
				vec2 q = (${kind === 'floor' ? 'vWPos.xz' : 'vObj.xy + vObj.z * vec2(.73, .41)'}) * uGrain;
				vec4 nz = grain(q); vec4 nz2 = grain(q * 3.7 + .37);
				diffuseColor.rgb *= mix(.55, 1.3, nz.z) * mix(.85, 1.12, nz2.z);
				${ALBEDO[kind]}`,
			)
			.replace(
				'#include <roughnessmap_fragment>',
				`float roughnessFactor = clamp(roughness * mix(.6, 1.45, nz2.z) * mix(1.2, .8, nz.z), .12, 1.);
				${kind === 'floor' ? 'float wet = smoothstep(uWet.x, uWet.y, nz.z); roughnessFactor = mix(roughnessFactor * 1.3, .14, wet);' : ''}`,
			)
			.replace(
				'#include <normal_fragment_maps>',
				`vec2 bump = (nz.xy - .5) * .9 + (nz2.xy - .5) * .55;
				${
					kind === 'floor'
						? 'bump *= mix(.5, .1, wet); if (uRain > .01) bump += drops(vWPos.xz) * uRain * (.35 + wet); normal = normalize(normal + (viewMatrix * vec4(bump.x, 0., bump.y, 0.)).xyz);'
						: `normal = normalize(normal + (viewMatrix * vec4(bump, 0., 0.)).xyz * ${kind === 'plain' || kind === 'tool' ? '.55' : '.42'});`
				}`,
			)
			.replace('#include <emissivemap_fragment>', scars ? EMISSIVE[kind] + SCARS : EMISSIVE[kind])
			.replace(
				'#include <opaque_fragment>',
				`${
					kind === 'floor'
						? `if (uMirrorOn > .5) {
							vec2 mv = vMirror.xy / vMirror.w + bump * .05;
							vec3 mir = texture2D(uMirror, mv).rgb * .4 + texture2D(uMirror, mv + vec2(0., .012)).rgb * .35 + texture2D(uMirror, mv - vec2(.006, .02)).rgb * .25;
							outgoingLight += min(mir, vec3(6.)) * mix(.12, uWet.z, wet) * (1. - melt);
						}`
						: ''
				}
				${kind === 'block' ? 'if (uDark > .001 && abs(vWPos.x) < 5.6 && vWPos.y < 22.) outgoingLight *= mix(1., max(alive, .012 + smoothstep(4.3, 2.4, length(vWPos.xy - uLamp))), uDark);' : ''}
				#include <opaque_fragment>`,
			)
			.replace('#include <fog_fragment>', 'gl_FragColor.rgb = haze(gl_FragColor.rgb, vWPos);');
	};
	return mat;
}
