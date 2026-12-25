import * as THREE from 'three';
import { COMMON, PALE, shared } from './glsl';
import { iron } from './iron';
import { Dice } from './math';
import { bar } from './solid';

// What the places are painted with: skies, fires, falling metal, rain. Every
// one of them is a program, and a program is slow to make, so `swatches` keeps
// one of each in use from the start. A place can then be put up at a door.

const HEARTH_VERT = /* glsl */ `
varying vec2 vP; varying vec3 vWPos;
void main() { vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.); vWPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

// The fire inside a hearth, looked at through its mouth.
const HEARTH_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos;
uniform float uOpen, uSize;
void main() {
	vec2 p = vP / uSize;
	vec2 par = (cameraPosition.xy - vWPos.xy) * .006;
	float up = p.y * .5 + .5;
	float lick = grain(vec2(vP.x * .034 + par.x, vP.y * .017 - uTime * .19)).z;
	float fine = grain(vec2(vP.x * .09 - par.x, vP.y * .04 - uTime * .37) + lick * .16).z;
	float bed = grain(vP * .06 + vec2(uTime * .01, 0.)).w;
	float t = .34 + lick * .42 + fine * .3 - up * .42 + smoothstep(.35, 0., up) * bed * .3;
	t *= 1. - .35 * dot(p, p);
	t = t * mix(.72, 1.06, uOpen) + uFlood * .2;
	vec3 col = ember(t) * mix(.45, 1.5, uOpen) * mix(.6, 1., uDim);
	gl_FragColor = vec4(haze(col, vWPos), 1.);
}`;

const GLOW_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos;
uniform vec3 uTone; uniform float uPower; uniform vec2 uHalf; uniform float uShaft;
void main() {
	vec2 p = vP / uHalf;
	float smoke = grain(vWPos.xy * .012 + vec2(uTime * .006, -uTime * .014)).z * .7 + grain(vWPos.xy * .03 + vec2(-uTime * .01, -uTime * .02)).z * .45;
	float body = uShaft > .5
		? pow(max(0., 1. - abs(p.x)), 1.6) * smoothstep(-1., .3, p.y) * smoothstep(1., .5, p.y)
		: pow(max(0., 1. - dot(p, p)), 2.2);
	gl_FragColor = vec4(uTone * uPower * body * smoke, 1.);
}`;

type Value = { value: unknown };
const paint = (fragmentShader: string, uniforms: Record<string, Value>, more: THREE.ShaderMaterialParameters = {}, vertexShader = HEARTH_VERT) =>
	new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...shared, ...uniforms }, ...more });
const ADD: THREE.ShaderMaterialParameters = { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true };
// Covers what is behind it as far as it is there, and shines for the rest.
const OVER: THREE.ShaderMaterialParameters = { depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export const fire = (open: { value: number }, size: number) => paint(HEARTH_FRAG, { uOpen: open, uSize: { value: size } });

export function glow(tone: readonly [number, number, number], x: number, y: number, shaft = false): { mesh: THREE.Mesh; power: { value: number } } {
	const power = { value: 0 };
	const mat = paint(GLOW_FRAG, { uTone: { value: new THREE.Color(...tone) }, uPower: power, uHalf: { value: new THREE.Vector2(x, y) }, uShaft: { value: shaft ? 1 : 0 } }, ADD);
	return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(x * 2, y * 2), mat), power };
}

// --- The night over the yard. ---

const SKY_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos;
uniform vec3 uMoon; // Where, and how big.
uniform vec3 uStorm; // Where it is brewing, and how much.
void main() {
	vec2 p = vWPos.xy;
	float low = grain(p * vec2(.0026, .0054) + vec2(uTime * .0021, 0.)).z;
	float mid = grain(p * vec2(.0071, .0137) + vec2(uTime * .0045, -low * .16)).z;
	float fine = grain(p * vec2(.019, .034) + vec2(uTime * .009, mid * .2)).z;
	float cloud = low * .48 + mid * .38 + fine * .2;
	float thick = smoothstep(.4, .68, cloud);
	float lining = thick * (1. - thick) * 4.;
	float d = length(p - uMoon.xy) / uMoon.z;
	float halo = exp(-max(d - 1., 0.) * .42);
	float high = clamp((p.y - uFloor) / 80., 0., 1.);
	vec3 col = mix(vec3(.02, .058, .068), vec3(.007, .02, .029), high);
	col += vec3(.045, .13, .15) * thick * (.35 + fine) * (.4 + halo * 2.4);
	col += vec3(.25, .62, .68) * lining * (.05 + halo * .8);
	col += vec3(.16, .4, .45) * halo * halo * (1. - thick * .6);
	float seas = grain((p - uMoon.xy) * .021 + .2).z;
	col += vec3(1.5, 2.3, 2.35) * smoothstep(1., .965, d) * (.42 + seas * .8) * (1. - thick * .86);
	// Every furnace in the city, from underneath.
	float low2 = exp(-max(p.y - uFloor, 0.) * .062);
	col += vec3(.4, .1, .022) * low2 * (.45 + thick * .9) * (1. + uOver * 3. + uFlood * 3.);
	float near = length((p - uStorm.xy) * vec2(1., 1.35));
	col += vec3(.62, 1.05, 1.35) * uStorm.z * exp(-near * .05) * (.1 + thick * fine * 2.4 + lining * .5);
	col += vec3(.5, .74, .86) * uBolt * (.35 + thick * .8);
	gl_FragColor = vec4(col * mix(.4, 1., uDim), 1.);
}`;
export const sky = (moon: THREE.Vector3, storm: THREE.Vector3) => paint(SKY_FRAG, { uMoon: { value: moon }, uStorm: { value: storm } });

// --- Rain, and where it lands. ---

const RAIN_VERT = /* glsl */ `
${COMMON}
attribute vec4 iR; varying vec2 vUv; varying vec3 vLit; varying float vRing;
uniform vec4 uBox; // Middle, half as wide, how high, how far the eye is.
const vec3 FALL = vec3(-.17, -1., 0.);
vec2 page(vec3 p) { vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.); return c.xy / c.w; }
void main() {
	vUv = position.xy;
	float z = mix(-36., 16., abs(iR.z));
	float half_ = uBox.y * (uBox.w - z) / uBox.w;
	vec3 at; float gone;
	if (iR.z >= 0.) {
		float speed = 58. + iR.w * 30.;
		float y = uBox.z - mod(iR.y * uBox.z + uTime * speed, uBox.z);
		vec3 mid = vec3(uBox.x + (iR.x * 2. - 1.) * half_ + (y - uBox.z * .5) * .17, y + uFloor, z);
		vec3 end = FALL * speed * .021;
		at = mid + end * position.y + vec3(position.x * (.03 + .0016 * max(z, 0.)) * (uBox.w - z) / 46., 0., 0.);
		// Nothing falls between the eye and the board.
		gone = z > -1.6 ? max(reading(page(mid - end)), max(reading(page(mid + end)), reading(page(mid)))) : 0.;
		vRing = -1.;
		vLit = vec3(.3, .58, .64) * (.55 + .5 * iR.w);
	} else {
		float clock = uTime * (1.7 + iR.w) + iR.y * 9.; float turn = floor(clock); vRing = clock - turn;
		vec2 hop = fract(sin(vec2(iR.x, iR.y) * 91.7 + turn * vec2(12.99, 78.23)) * 43758.5) * 2. - 1.;
		vec3 mid = vec3(uBox.x + hop.x * half_, uFloor + .02, clamp(z + hop.y * 3., -30., 15.));
		at = mid + vec3(position.x * .42, (position.y * .5 + .5) * .5, 0.);
		gone = mid.z > -1.6 ? reading(page(at)) : 0.;
		vLit = vec3(.4, .66, .7) * .5;
	}
	// The fire is down there.
	vLit += vec3(1., .3, .06) * exp(-(at.y - uFloor) * .28) * exp(-abs(at.x - uFoeX) * .05) * .32;
	vLit *= (1. - gone) * mix(.5, 1., uDim) * (1. + uBolt * 5.) * exp(-max(0., -z - 5.) * .018);
	gl_Position = gone > .98 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(at, 1.);
}`;
const RAIN_FRAG = /* glsl */ `
varying vec2 vUv; varying vec3 vLit; varying float vRing;
void main() {
	float a;
	if (vRing < 0.) a = (1. - abs(vUv.x)) * smoothstep(1., -.6, vUv.y) * smoothstep(-1., -.8, vUv.y);
	else {
		// A crown thrown up, wider as it goes.
		vec2 q = vec2(vUv.x, vUv.y * .5 + .5);
		float r = length(q * vec2(1., .8 + vRing));
		a = smoothstep(.16, 0., abs(r - .2 - vRing * .75)) * (1. - vRing) * step(.02, q.y) * (.5 + .5 * abs(sin(atan(q.y, q.x) * 6.)));
	}
	gl_FragColor = vec4(vLit * a, 1.);
}`;
const DROPS = 1100;
// Falling first and landing second in every part of it, so that less of it is
// still both.
export function rain(box: THREE.Vector4): { mesh: THREE.Mesh; share(k: number): void } {
	const dice = new Dice(12);
	const { geo, set } = many(DROPS, 'iR');
	for (let i = 0; i < DROPS; i++) set(i, dice.next(), dice.next(), i % 4 ? dice.next() : -Math.max(0.02, dice.next()), dice.next());
	const mesh = new THREE.Mesh(geo, paint(RAIN_FRAG, { uBox: { value: box } }, { ...ADD, side: THREE.DoubleSide }, RAIN_VERT));
	mesh.frustumCulled = false;
	mesh.renderOrder = 4;
	return { mesh, share: (k) => (geo.instanceCount = Math.ceil(DROPS * k)) };
}
function many(count: number, name: string) {
	const geo = new THREE.InstancedBufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
	geo.setIndex([0, 1, 2, 0, 2, 3]);
	const data = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
	geo.setAttribute(name, data);
	geo.instanceCount = count;
	return { geo, set: (i: number, a: number, b: number, c: number, d: number) => void data.setXYZW(i, a, b, c, d) };
}

// --- A fire in the open: on a drum, over a pit. ---

const TORCH_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos; uniform vec2 uHalf; uniform float uPower;
void main() {
	vec2 p = vP / uHalf; float y = p.y * .5 + .5;
	float a = grain(vec2(vP.x * .05 + vWPos.z, vP.y * .035 - uTime * .42)).z;
	float b = grain(vec2(vP.x * .14, vP.y * .08 - uTime * .8) + a * .2).z;
	float x = abs(p.x + (a - .5) * 1.3 * y);
	float d = smoothstep(mix(.8, .16, y), 0., x) * (1.25 - y) + (b - .62) * (.5 + y) + (uPower - 1.) * .2;
	float body = smoothstep(.02, .2, d) * smoothstep(0., .12, y) * smoothstep(1., .8, y);
	gl_FragColor = vec4(haze(ember(clamp(.34 + d * .62, 0., .92)) * uPower, vWPos) * body, body * .7);
}`;
export const torch = (w: number, h: number, power: { value: number }) =>
	new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), paint(TORCH_FRAG, { uHalf: { value: new THREE.Vector2(w, h) }, uPower: power }, OVER));

// --- Metal on its way down. ---

const POUR_FRAG = /* glsl */ `
${COMMON}
varying vec2 vP; varying vec3 vWPos;
uniform vec4 uPour; // Half as wide, how long, how far its head has got and its tail, 0..1.
void main() {
	float down = -vP.y;
	float par = (cameraPosition.x - vWPos.x) * .004;
	// Quicker the further it has come.
	float fall = sqrt(down * uPour.y + 1.);
	float rope = grain(vec2(vP.x * uPour.x * .045 + par, fall * .13 - uTime * .5)).z;
	float fine = grain(vec2(vP.x * uPour.x * .16, fall * .3 - uTime * 1.05) + rope * .1).z;
	// It draws together as it falls, and frays.
	float wide = mix(1., .66, smoothstep(0., .35, down)) + smoothstep(.85, 1., down) * .3;
	float x = abs(vP.x) / wide + (rope - .5) * .5 * smoothstep(.02, .3, down);
	float body = smoothstep(1., .78, x) * smoothstep(uPour.z, uPour.z - .05, down + (fine - .5) * .1) * smoothstep(uPour.w - .02, uPour.w + .06, down + (rope - .5) * .12);
	float heat = .5 + rope * .3 + fine * .3 - x * x * .16;
	vec3 col = haze(ember(clamp(heat, 0., .97)) * mix(.62, 1., uDim), vWPos);
	gl_FragColor = vec4(col * body, body);
}`;
// Hung from its top edge, and as big as its scale says.
export function pour(shape: THREE.Vector4): THREE.Mesh {
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1).translate(0, -0.5, 0), paint(POUR_FRAG, { uPour: { value: shape } }, OVER));
	mesh.scale.set(shape.x, shape.y, 1);
	return mesh;
}

// --- Inside the heart. ---

const DAWN_FRAG = /* glsl */ `
${COMMON}
${PALE}
varying vec2 vP; varying vec3 vWPos;
uniform vec4 uHeart; // Where it is and how big; how hard it is beating.
void main() {
	vec2 p = vWPos.xy - uHeart.xy;
	float d = length(p * vec2(1., 1.08)) / uHeart.z;
	float slow = grain(vWPos.xy * .0052 + vec2(0., -uTime * .006)).z;
	float veil = grain(vWPos.xy * vec2(.013, .008) + vec2(slow * .2, -uTime * .017)).z;
	// Beams of it, through whatever is in the way.
	float a = atan(p.y, p.x);
	float rays = grain(vec2(a * .31, uTime * .004 + .3)).z * .6 + grain(vec2(a * .95, .7 - uTime * .007)).z * .4;
	float light = exp(-d * .8) * (1.05 + uHeart.w * .3) + exp(-d * .42) * (rays - .44) * .62;
	light += (slow * .55 + veil * .45 - .5) * .42 * (.35 + light);
	vec3 col = pale(light * mix(.5, 1., uDim) + uOver * .1 + uFlood * .05) * mix(.5, 1., uDim);
	gl_FragColor = vec4(col, 1.);
}`;
export const dawn = (heart: THREE.Vector4) => paint(DAWN_FRAG, { uHeart: { value: heart } });

const HEART_VERT = /* glsl */ `
uniform vec2 uBeat; // The upper half of it, and the lower.
varying vec3 vObj, vWPos, vE;
void main() {
	float low = smoothstep(.35, -.35, position.y);
	vec3 p = position * (1. + mix(uBeat.x, uBeat.y, low));
	vObj = position; vec4 w = modelMatrix * vec4(p, 1.); vWPos = w.xyz;
	vec4 e = viewMatrix * w; vE = e.xyz; gl_Position = projectionMatrix * e;
}`;
const HEART_FRAG = /* glsl */ `
${COMMON}
${PALE}
varying vec3 vObj, vWPos, vE; uniform vec2 uBeat; uniform float uHot;
void main() {
	vec3 n = normalize(cross(dFdx(vE), dFdy(vE)));
	float face = clamp(dot(n, normalize(-vE)), 0., 1.);
	vec2 q = (vObj.xy + vObj.z * vec2(.73, .41)) * .84;
	float w = grain(q * .72).w, fine = grain(q * 1.9 + .2).w, soft = grain(q * 1.7 + .3).z;
	float roil = grain(q * .5 + vec2(uTime * .012, -uTime * .02)).z;
	// Some of it has crusted over, and some of it never will.
	float crust = smoothstep(.34, .62, roil + (soft - .5) * .3);
	float open = min(w + (soft - .5) * .26, fine + .1 + crust * .4) + crust * .05 - uBeat.y * .8 - uHot * .2;
	float vein = smoothstep(.17, .02, open), near = smoothstep(.75, .05, open);
	// White where it is open, and a skin of gold set over the rest.
	float t = .4 - crust * .34 + n.y * .16 + near * .3 + uHot * .3 + uBeat.y * .7;
	vec3 col = pale(t) * mix(.3, 1., face);
	col = mix(col, vec3(2.9, 2.5, 1.8) * (1. + uHot * .4), vein);
	col += vec3(1.5, .8, .28) * pow(1. - face, 2.2) * (.5 + uHot);
	gl_FragColor = vec4(col * mix(.5, 1., uDim), 1.);
}`;
export const heart = (beat: THREE.Vector2, hot: { value: number }) => paint(HEART_FRAG, { uBeat: { value: beat }, uHot: hot }, {}, HEART_VERT);

const ASH_VERT = /* glsl */ `
${COMMON}
attribute vec4 iR; varying vec2 vUv; varying float vHot, vGone, vFlat; varying vec3 vWPos;
uniform vec4 uBox; uniform float uLift;
void main() {
	float z = mix(-42., 13., iR.z);
	float half_ = uBox.y * (uBox.w - z) / uBox.w;
	float y = mod(iR.y * uBox.z + uTime * (1.6 + iR.w * 2.6) + uLift * (.5 + iR.w), uBox.z);
	float s = iR.x * 40.;
	vec3 mid = vec3(uBox.x + (iR.x * 2. - 1.) * half_ + sin(uTime * (.4 + iR.w * .5) + s) * 1.3, y + uFloor, z);
	// Over and over, like a leaf.
	float turn = uTime * (.7 + iR.w * 1.7) + s;
	float spin = s + uTime * (iR.w - .5);
	vec2 at = position.xy * vec2(1., cos(turn)) * mix(.05, .17, iR.w * iR.w);
	at = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * at;
	vWPos = mid + vec3(at, 0.); vUv = position.xy; vFlat = abs(cos(turn));
	vHot = step(.82, fract(iR.x * 17.3));
	gl_Position = projectionMatrix * viewMatrix * vec4(vWPos, 1.);
	vGone = z > -1.6 ? reading(gl_Position.xy / gl_Position.w) : 0.;
}`;
const ASH_FRAG = /* glsl */ `
${COMMON}
varying vec2 vUv; varying float vHot, vGone, vFlat; varying vec3 vWPos;
void main() {
	float torn = max(abs(vUv.x) * .8 + abs(vUv.y) * .55, abs(vUv.y)) + (grain(vUv * .06 + vWPos.z * .1).z - .5) * .5;
	float a = step(torn, .72) * (1. - vGone);
	if (a < .01) discard;
	vec3 col = haze(mix(vec3(.022, .017, .015) + vFlat * .02, vec3(2.2, 1.2, .4) * (.6 + .4 * vFlat), vHot), vWPos);
	gl_FragColor = vec4(col * a, a * (1. - vHot * .6));
}`;
const FLAKES = 420;
export function ash(box: THREE.Vector4, lift: { value: number }): { mesh: THREE.Mesh; share(k: number): void } {
	const dice = new Dice(27);
	const { geo, set } = many(FLAKES, 'iR');
	for (let i = 0; i < FLAKES; i++) set(i, dice.next(), dice.next(), dice.next(), dice.next());
	const mesh = new THREE.Mesh(geo, paint(ASH_FRAG, { uBox: { value: box }, uLift: lift }, { ...OVER, side: THREE.DoubleSide }, ASH_VERT));
	mesh.frustumCulled = false;
	mesh.renderOrder = 4;
	return { mesh, share: (k) => (geo.instanceCount = Math.ceil(FLAKES * k)) };
}

// --- Lightning. ---

const BOLT_FRAG = /* glsl */ `
varying vec2 vP; varying vec3 vWPos; uniform float uPower;
void main() {
	float x = abs(vP.x);
	float core = smoothstep(.2, .06, x), skin = pow(max(0., 1. - x), 2.6);
	gl_FragColor = vec4((vec3(9., 11., 12.) * core + vec3(.5, 1.7, 2.6) * skin) * uPower, 1.);
}`;
const BOLT_VERT = 'attribute vec2 aSide; varying vec2 vP; varying vec3 vWPos; void main() { vP = aSide; vWPos = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }';
export const spark = (power: { value: number }) => paint(BOLT_FRAG, { uPower: power }, { ...ADD, side: THREE.DoubleSide }, BOLT_VERT);

// One of each, too small to see.
export function swatches(): THREE.Group {
	const group = new THREE.Group();
	const speck = () => new THREE.PlaneGeometry(0.01, 0.01);
	const none = { value: 0 };
	const four = new THREE.Vector4(1, 1, 1, 1);
	for (const mat of [fire(none, 1), sky(new THREE.Vector3(0, 0, 1), new THREE.Vector3()), dawn(four), heart(new THREE.Vector2(), none)]) group.add(new THREE.Mesh(speck(), mat));
	const bolt = speck();
	bolt.setAttribute('aSide', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
	group.add(glow([0, 0, 0], 0.01, 0.01).mesh, torch(0.01, 0.01, none), pour(new THREE.Vector4(0.01, 0.01, 1, 0)), new THREE.Mesh(bolt, spark(none)), rain(four).mesh, ash(four, none).mesh);
	// The floor and whatever hangs in links are the places' own as well.
	const metal = iron({ kind: 'plain' });
	const link = new THREE.InstancedMesh(bar(0.01, 0.01, 0.01, 0.001), metal, 1);
	group.add(link, new THREE.Mesh(speck(), iron({ kind: 'floor', uniforms: { uChannel: { value: four }, uWet: { value: new THREE.Vector3(0, 1, 0) }, uMirror: none, uMirrorOn: none, uMirrorMat: { value: new THREE.Matrix4() }, uRain: none, uPale: none } })));
	group.position.set(0, 0, -30);
	group.visible = false;
	return group;
}
