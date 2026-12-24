import { EDGE_HEX, SHADE_HEX } from './ink';
import { FORMS, HEAT } from './palette';

const channel = (hex: number, shift: number) => (((hex >> shift) & 255) / 255).toFixed(4);
const vec3 = (hex: number) => `vec3(${channel(hex, 16)}, ${channel(hex, 8)}, ${channel(hex, 0)})`;

// Built from the palette so a shader can never drift away from the tokens.
export const COLORS = `
const vec3 WHITEHOT = ${vec3(HEAT.whiteHot)};
const vec3 STRAW = ${vec3(HEAT.straw)};
const vec3 FLAME = ${vec3(HEAT.flame)};
const vec3 EMBER = ${vec3(HEAT.ember)};
const vec3 BLOOD = ${vec3(HEAT.blood)};
const vec3 IRON = ${vec3(HEAT.soot600)};
const vec3 EDGE = ${vec3(EDGE_HEX)};
const vec3 SHADE = ${vec3(SHADE_HEX)};
const vec3 SOOT7 = ${vec3(HEAT.soot700)};
const vec3 SOOT8 = ${vec3(HEAT.soot800)};
const vec3 SOOT9 = ${vec3(HEAT.soot900)};
const vec3 QUENCH = ${vec3(HEAT.quench)};
const vec3 FROST = ${vec3(HEAT.frost)};
vec3 formColor(int f) {
${FORMS.map((hex, at) => `	if (f == ${at}) return ${vec3(hex)};`).join('\n')}
	return IRON;
}
`;

// Every stage quad is the unit square stretched over its place.
export const QUAD_VERTEX = `#version 300 es
in vec2 aPosition;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
	vUV = aPosition;
	mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}
`;
