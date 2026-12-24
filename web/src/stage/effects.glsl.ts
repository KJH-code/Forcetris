import { COLORS, NOISE } from './glsl';

// One shader for every one-off effect, so the pool needs a single program and
// the canvas in front of the page can run the very same code.
export const FX = {
	pillar: 0,
	spin: 1,
	tear: 2,
	trail: 3,
	impact: 4,
	crack: 5,
	blast: 6,
	hit: 7,
	ring: 8,
	smoke: 9,
	bars: 10,
	pour: 11,
	claw: 12,
	fade: 13,
	gather: 14,
} as const;
export type FxKind = (typeof FX)[keyof typeof FX];

// Colour comes out premultiplied. Alpha 0 with colour adds light, alpha 1
// covers, so one blend mode does both.
export const FX_FRAGMENT = `#version 300 es
in vec2 vUV;
out vec4 finalColor;
uniform float uKind;
uniform vec2 uSize;
uniform float uT; // 0..1 through its life.
uniform float uSeed;
uniform vec4 uPar;
uniform float uPx;
${COLORS}
${NOISE}
const float PI = 3.14159265;
float out3(float t) { float u = 1.0 - t; return 1.0 - u * u * u; }
vec4 heatOut(float temp, float solid) {
	temp = clamp(temp, 0.0, 1.15);
	float a = smoothstep(0.02, 0.5, temp) * solid;
	return vec4(ramp(temp) * smoothstep(0.0, 0.12, temp), a);
}
// A crack: a jagged ray, its own length, sharp all the way along.
float cracks(vec2 p, float count, float reach, float width) {
	float r = length(p);
	float a = atan(p.y, p.x) / (2.0 * PI) * count;
	float lane = mod(floor(a), count);
	a += (jag(r * 6.5 + lane * 3.7, uSeed) - 0.5) * 0.62 + (jag(r * 19.0 + lane * 1.3, uSeed + 4.0) - 0.5) * 0.20;
	float id = mod(floor(a), count);
	float side = abs(fract(a) - 0.5 - 0.3 * (hash1(vec2(id, uSeed)) - 0.5)) / count * 2.0 * PI * r;
	float len = reach * (0.45 + 0.55 * hash1(vec2(id, uSeed + 1.0)));
	float w = width * (1.0 - smoothstep(0.0, len, r));
	return smoothstep(w, w * 0.35, side) * step(r, len);
}
void main() {
	vec2 uv = vUV;
	vec2 p = uv * 2.0 - 1.0;
	float t = uT;
	int kind = int(uKind + 0.5);
	vec4 o = vec4(0.0);
	float soft = smoothstep(1.0, 0.82, max(abs(p.x), abs(p.y)));

	if (kind == ${FX.pillar}) {
		// uPar.x: half width of the bore, as a share of the quad.
		float along = uv.y * uSize.y / uSize.x;
		float n = fbm4(vec2(p.x * 5.0 + uSeed, along * 1.5 + t * 6.0));
		float open = out3(min(t * 7.0, 1.0)) * (1.0 - smoothstep(0.12, 0.95, t));
		float w = uPar.x * open;
		float x = abs(p.x) + (n - 0.5) * 0.30 * (0.35 + t);
		float strand = vnoise(vec2(p.x * 17.0 + uSeed, along * 0.55 + t * 8.0));
		float in_ = 1.0 - x / max(w, 0.001);
		// White only down the middle; the rest is flame torn into ropes.
		float temp = 0.40 + 0.62 * clamp(in_, 0.0, 1.0) + 0.55 * (strand - 0.55) - 0.30 * t;
		float body = smoothstep(-0.02, 0.10, in_);
		float halo = exp(-max(x - w, 0.0) * 6.5) * open * (1.0 - body);
		o = heatOut(temp, 0.96) * body;
		o.rgb += ramp(0.34 * halo * (0.5 + strand)) * halo;
		o *= smoothstep(1.0, 0.9, abs(p.x)) * smoothstep(1.0, 0.985, uv.y);
	} else if (kind == ${FX.spin}) {
		float r = length(p);
		float big = 0.30 + 0.60 * out3(t);
		float a = atan(p.y, p.x) + (1.0 - t) * 7.0 * (1.0 - r) + t * 5.0;
		float rough = fbm3(vec2(a * 1.6 + uSeed, r * 5.0 - t * 4.0)) - 0.5;
		float blade = pow(0.5 + 0.5 * cos(a * 3.0 + r * 9.0), 3.0);
		float body = smoothstep(0.26, 0.0, abs(r - big * 0.82) + 0.16 * rough);
		float rim = smoothstep(0.045, 0.0, abs(r - big + 0.07 * rough));
		float live = 1.0 - smoothstep(0.35, 1.0, t);
		o = heatOut((body * (0.25 + 0.95 * blade) + rim * 0.75) * live * smoothstep(1.0, 0.9, r), 0.75 * body * blade);
	} else if (kind == ${FX.tear}) {
		// uPar: x how much of the quad is well, y rows.
		float rows = uPar.y;
		float x = abs(p.x);
		float well = uPar.x;
		float gone = smoothstep(0.20, 1.0, t);
		float gap = out3(gone) * 1.25;
		float jag = (vnoise(vec2(uv.y * rows * 5.0, uSeed + sign(p.x) * 3.0)) - 0.5) * 0.26 + (vnoise(vec2(uv.y * rows * 17.0, uSeed)) - 0.5) * 0.08;
		float inner = smoothstep(gap - 0.012, gap + 0.012, x + jag * min(1.0, gone * 6.0) + step(gone, 0.0));
		float end = well + (1.0 - well) * out3(gone);
		float outer = smoothstep(end, end - 0.05 - 0.22 * gone, x + jag * gone);
		float v = abs(fract(uv.y) * 2.0 - 1.0);
		float thin = 1.0 - 0.75 * gone * smoothstep(well * 0.4, 1.0, x);
		float body = smoothstep(thin, thin - 0.10 - 0.5 * gone, v + 0.4 * gone * (vnoise(vec2(p.x * 13.0 - sign(p.x) * t * 22.0, uv.y * rows * 3.0)) - 0.3));
		float temp = mix(0.55 + 0.50 * smoothstep(0.0, 0.16, t), 0.42, gone);
		temp += 0.30 * gone * (vnoise(vec2(p.x * 9.0, uv.y * rows * 6.0 + uSeed)) - 0.4);
		temp -= 0.22 * v * v;
		temp += 0.35 * smoothstep(0.16, 0.0, x - gap) * step(0.001, gone);
		float shape = inner * outer * body;
		o = heatOut(temp, 1.0) * shape;
		o.a *= 1.0 - 0.6 * gone;
		o.rgb += ramp(0.5) * exp(-v * 2.4) * outer * soft * (1.0 - gone) * 0.35 * smoothstep(0.0, 0.1, t);
	} else if (kind == ${FX.trail}) {
		float n = vnoise(vec2(uv.x * uPar.x * 5.0 + uSeed, uv.y * 1.6 - t * 2.0));
		float fine = vnoise(vec2(uv.x * uPar.x * 14.0 + uSeed, 1.0));
		float tail = smoothstep(t * 1.05, 1.0, uv.y);
		float temp = tail * tail * (0.22 + 0.62 * n * fine + 0.12) * (1.0 - t);
		o = vec4(ramp(temp) * smoothstep(0.0, 0.15, temp), 0.0) * smoothstep(0.0, 0.05, uv.x) * smoothstep(1.0, 0.95, uv.x);
	} else if (kind == ${FX.impact}) {
		float x = abs(p.x);
		float reach = 0.35 + 0.65 * out3(t);
		float sheet = exp(-abs(p.y) * (7.0 + 34.0 * t)) * smoothstep(reach, reach * 0.35, x);
		float dust = fbm3(vec2(p.x * 5.0 - sign(p.x) * t * 4.0 + uSeed, p.y * 3.0));
		float temp = sheet * (1.15 - t) * (0.55 + 0.9 * dust) * uPar.x;
		o = vec4(ramp(temp) * smoothstep(0.0, 0.1, temp), 0.0) * soft;
	} else if (kind == ${FX.crack}) {
		float r = length(p);
		float grow = out3(min(t * 5.0, 1.0));
		float live = 1.0 - smoothstep(0.45, 1.0, t);
		float big = cracks(p, 9.0, 0.98 * grow, 0.050 * live + 0.004);
		float small = cracks(p * 1.05 + 0.01, 21.0, 0.62 * grow, 0.020 * live);
		float line = max(big, small * 0.8);
		float flash = (1.0 - smoothstep(0.0, 0.22, t));
		float disc = smoothstep(0.62 * grow + 0.02, 0.0, r + 0.12 * vnoise(p * 7.0));
		float bleed = exp(-r * 3.4) * live * 0.42;
		o = heatOut(line * (0.55 + 0.6 * live) + flash * disc * 1.1, 0.95 * max(line, flash * disc));
		o.rgb += ramp(0.5) * bleed * (1.0 - line) * 0.7 * smoothstep(1.0, 0.7, r);
	} else if (kind == ${FX.blast}) {
		float r = length(p);
		float grow = 0.20 + 0.62 * out3(t);
		float n = fbm4(p * 2.6 / (0.4 + t) + uSeed + vec2(0.0, t * 1.5));
		float edge = r - grow * (0.62 + 0.75 * n);
		float ball = smoothstep(0.03, -0.10, edge);
		float hole = smoothstep(0.15, 0.95, t) * 1.15;
		float left = smoothstep(hole - 0.18, hole + 0.02, n + 0.25 * r);
		float temp = (1.18 - 1.25 * t) - 0.55 * smoothstep(-0.30, 0.0, edge) * (0.4 + t) + 0.5 * (n - 0.5);
		vec3 smoke = mix(SOOT8, SOOT6, n) * 1.1;
		float hot = smoothstep(0.05, 0.42, temp);
		o = vec4(mix(smoke, ramp(temp), hot), 1.0) * ball * left * (1.0 - smoothstep(0.75, 1.0, t));
		float ring = smoothstep(0.035 * (1.0 - t), 0.0, abs(r - 0.98 * out3(t) + 0.20 * (n - 0.5))) * (1.0 - t);
		float spike = cracks(p, 13.0, 0.95 * out3(min(1.0, t * 4.0)), 0.06 * (1.0 - smoothstep(0.0, 0.4, t))) * (1.0 - smoothstep(0.12, 0.3, t));
		o = max(o, heatOut(max(ring * 0.9, spike), 0.9));
	} else if (kind == ${FX.hit}) {
		// uPar.x: tier 0..3, uPar.y: 1 when a shield ate it.
		float tier = uPar.x;
		float r = length(p);
		float a = atan(p.y, p.x) + uSeed;
		// Splinters of light: no two the same length, width or spacing.
		float n = 7.0 + tier * 4.0;
		float turn = (a / (2.0 * PI)) * n;
		float id = mod(floor(turn), n);
		float off = abs(fract(turn) - 0.5 - 0.5 * (hash1(vec2(id, uSeed)) - 0.5));
		float len = 0.25 + 0.75 * pow(hash1(vec2(id, uSeed + 2.0)), 1.6);
		float grow = out3(min(1.0, t * 3.5));
		float live = 1.0 - smoothstep(0.12, 0.8, t);
		float far = r / (grow * len);
		float needle = smoothstep(0.34 * live * (1.0 - far) + 0.001, 0.0, off * min(1.0, r * 3.0)) * step(far, 1.0);
		float heart = smoothstep((0.24 + 0.07 * tier) * grow * live + 0.001, 0.0, r + 0.08 * (vnoise(p * 9.0 + uSeed) - 0.5));
		float spike = max(needle * live * 0.55, heart * 0.6);
		float temp = spike * 2.2 * (1.0 - 0.5 * t);
		o = heatOut(min(temp, 1.1), 0.85);
		if (uPar.y > 0.5) {
			float shell = smoothstep(0.10, 0.0, abs(r - 0.62)) * smoothstep(-0.2, 0.5, -p.x) + 0.7 * spike;
			vec3 cool = mix(QUENCH, FROST, shell);
			o = vec4(cool, 0.7) * shell * (1.0 - t);
		}
		o *= smoothstep(1.0, 0.9, r);
	} else if (kind == ${FX.ring}) {
		float r = length(p);
		float at = out3(t);
		float a = atan(p.y, p.x);
		float n = fbm3(vec2(cos(a), sin(a)) * 3.5 + uSeed + r) - 0.5;
		float wide = uPar.x * (1.0 - t) + 0.004;
		float d = r - at + n * wide * 3.0;
		// A crisp leading edge that drags its light behind it, torn open where
		// the air held.
		float torn = smoothstep(-0.16, 0.10, fbm3(vec2(cos(a), sin(a)) * 2.2 + uSeed * 3.0) - 0.42);
		float front = smoothstep(wide * 0.25, 0.0, d) * exp(min(d, 0.0) / wide) * torn;
		float temp = front * (1.1 - 0.75 * t);
		o = heatOut(temp, 0.6) * smoothstep(1.0, 0.94, r);
		if (uPar.y > 0.5) o = vec4(mix(QUENCH, FROST, front), 0.4) * front * (1.0 - t) * smoothstep(1.0, 0.94, r);
	} else if (kind == ${FX.smoke}) {
		vec2 s = uv * uSize / 46.0;
		float n = fbm4(s + vec2(uSeed * 0.08, -uSeed * 0.16) + 1.6 * fbm3(s * 0.8 + uSeed * 0.05));
		vec2 e = min(uv, 1.0 - uv) * uSize / min(uSize.x, uSize.y);
		// Thick right up to the rim: a corner of a piece would give it away.
		float a = smoothstep(0.0, 0.035, min(e.x, e.y) - 0.012 * n) * uPar.x;
		vec3 puff = mix(SOOT8, SOOT6 * 1.7, smoothstep(0.30, 0.70, n));
		puff = mix(puff, ASH5 * 0.8, smoothstep(0.62, 0.85, n));
		o = vec4(puff, 1.0) * a;
	} else if (kind == ${FX.bars}) {
		float k = uSize.x / max(uSize.y, 1.0);
		float n = max(3.0, floor(k * 3.0 + 0.5));
		float x = fract(uv.x * n) - 0.5;
		float drop = uPar.x * 1.02;
		float shade = 1.0 - abs(x + 0.10) * 4.2;
		float bar = smoothstep(0.19, 0.17, abs(x)) * step(uv.y, drop);
		float under = smoothstep(0.42, 0.18, abs(x - 0.10)) * 0.5 * step(uv.y, drop);
		float tie = smoothstep(0.045, 0.04, abs(uv.y - 0.5)) * step(uv.y, drop);
		vec3 iron = mix(SOOT7 * 0.7, ASH5 * 0.95, clamp(shade, 0.0, 1.0) * (0.75 + 0.4 * vnoise(uv * uSize * 0.2)));
		iron = mix(iron, mix(SOOT6, ASH5, 0.6 * smoothstep(0.52, 0.46, uv.y)), tie);
		float a = max(bar, tie);
		o = vec4(iron * a, max(a, under));
	} else if (kind == ${FX.pour}) {
		// t 0..1 covers from the floor up, 1..2 drains out through the top.
		float unit = min(uSize.x, uSize.y);
		vec2 s = uv * uSize / unit;
		float n = fbm3(vec2(s.x * 2.6, uSeed)) - 0.5;
		float finger = vnoise(vec2(s.x * 7.5, uSeed + 5.0));
		float up = 1.0 - uv.y;
		float front = min(t, 1.0) * 1.55 - 0.25 + 0.42 * n + 0.15 * finger * finger;
		float tail = max(t - 1.0, 0.0) * 1.60 - 0.30 + 0.36 * n - 0.20 * finger * finger;
		if (t >= 1.0) front = 9.0;
		if (t <= 1.0) tail = -9.0;
		float lead = front - up;
		float rest = up - tail;
		float inside = smoothstep(0.0, 0.006, lead) * smoothstep(0.0, 0.006, rest);
		vec2 w = vec2(s.x * 2.2, s.y * 0.85 + t * 1.9);
		float bend = fbm3(w + 3.0);
		float flow = fbm4(w * vec2(1.5, 1.0) + 2.2 * bend);
		float temp = 0.56 + 0.75 * (flow - 0.46);
		temp += 0.50 * exp(-max(lead, 0.0) * 9.0) + 0.16 * smoothstep(0.62, 0.75, flow);
		temp -= 0.46 * exp(-max(rest, 0.0) * 7.0);
		o = vec4(ramp(max(temp, 0.16)), 1.0) * inside;
		// Light thrown ahead of the melt.
		o.rgb += ramp(0.45) * exp(lead * 9.0) * step(lead, 0.0) * 0.55 * step(t, 1.0);
	} else if (kind == ${FX.claw}) {
		// Three gouges, one after the other, across the whole well.
		float ang = 0.42;
		vec2 s = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * (p * vec2(uSize.x / uSize.y, 1.0));
		float cut = 0.0;
		for (int i = 0; i < 3; i++) {
			float at = (float(i) - 1.0) * 0.30 * uSize.x / uSize.y;
			float go = clamp(t * 6.0 - float(i) * 0.35, 0.0, 1.0);
			float along = (s.y + 0.8) / 1.6;
			float w = 0.055 * sin(PI * clamp(along, 0.0, 1.0)) * (1.0 - smoothstep(0.25, 1.0, t));
			float dx = abs(s.x - at - 0.05 * sin(along * 3.0) + 0.02 * (vnoise(vec2(along * 24.0, float(i))) - 0.5));
			cut = max(cut, smoothstep(w + 0.0001, w * 0.35, dx) * step(along, go) * step(0.0, along) * step(along, 1.0));
		}
		vec3 c = mix(ALARM, WHITEHOT, smoothstep(0.55, 1.0, cut) * (1.0 - t) * (1.0 - t));
		o = vec4(c, 0.9) * cut;
	} else if (kind == ${FX.fade}) {
		float a = t <= 1.0 ? t : 2.0 - t;
		o = vec4(SOOT9, 1.0) * a;
	} else if (kind == ${FX.gather}) {
		// Light drawn inwards: a foe mending or raising a shield.
		float r = length(p);
		float a = atan(p.y, p.x);
		float in_ = fract(vnoise(vec2(a * 5.0, uSeed)) + t * 1.4);
		float ray = smoothstep(0.62, 0.8, vnoise(vec2(a * 11.0, uSeed + 2.0)));
		float mote = ray * smoothstep(0.16, 0.0, abs(r - (1.0 - in_)));
		float shell = smoothstep(0.05, 0.0, abs(r - mix(0.95, 0.62, out3(t)))) * uPar.x;
		float g = max(mote, shell) * (1.0 - smoothstep(0.6, 1.0, t)) * smoothstep(1.0, 0.85, r);
		o = vec4(mix(QUENCH, FROST, g), 0.35) * g;
	}
	finalColor = o;
}
`;
