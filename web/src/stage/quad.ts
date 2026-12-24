import { Geometry, GlProgram, Mesh, Shader, UniformGroup } from 'pixi.js';
import { QUAD_VERTEX } from './glsl';

export type Quad = Mesh<Geometry, Shader>;
type Uniforms = ConstructorParameters<typeof UniformGroup>[0];

export function makeSquare(): Geometry {
	return new Geometry({
		attributes: { aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' } },
		indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3]),
	});
}

export function makeQuad(
	square: Geometry,
	name: string,
	fragment: string,
	uniforms: Uniforms | UniformGroup,
	textures: Record<string, unknown> = {},
): Quad {
	// Half precision on phones breaks the cut lines into steps.
	const glProgram = GlProgram.from({ name, vertex: QUAD_VERTEX, fragment, preferredFragmentPrecision: 'highp' });
	const shader = new Shader({ glProgram, resources: { u: uniforms, ...textures } });
	return new Mesh<Geometry, Shader>({ geometry: square, shader });
}

export function place(quad: Quad, x: number, y: number, w: number, h: number): void {
	quad.position.set(x, y);
	quad.scale.set(w, h);
}
