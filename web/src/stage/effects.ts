import { Container, type Geometry } from 'pixi.js';
import { FX_FRAGMENT, type FxKind } from './effects.glsl';
import { makeQuad, place, type Quad } from './quad';

interface FxUniforms {
	uKind: number;
	uSize: Float32Array;
	uT: number;
	uSeed: number;
	uPar: Float32Array;
	uPx: number;
}

interface Slot {
	quad: Quad;
	u: FxUniforms;
	age: number;
	span: number; // 0 when free.
}

export function makeFxQuad(square: Geometry): Quad {
	return makeQuad(square, 'effect', FX_FRAGMENT, {
		uKind: { value: 0, type: 'f32' },
		uSize: { value: new Float32Array(2), type: 'vec2<f32>' },
		uT: { value: 0, type: 'f32' },
		uSeed: { value: 0, type: 'f32' },
		uPar: { value: new Float32Array(4), type: 'vec4<f32>' },
		uPx: { value: 1, type: 'f32' },
	});
}

export function setFx(quad: Quad, kind: FxKind, x: number, y: number, w: number, h: number): FxUniforms {
	const u = quad.shader!.resources.u.uniforms as FxUniforms;
	place(quad, x, y, w, h);
	u.uKind = kind;
	u.uSize[0] = w;
	u.uSize[1] = h;
	return u;
}

export class Effects {
	readonly view = new Container();
	private readonly slots: Slot[] = [];

	constructor(square: Geometry, count: number) {
		for (let i = 0; i < count; i++) {
			const quad = makeFxQuad(square);
			quad.visible = false;
			this.view.addChild(quad);
			this.slots.push({ quad, u: quad.shader!.resources.u.uniforms as FxUniforms, age: 0, span: 0 });
		}
	}

	spawn(kind: FxKind, x: number, y: number, w: number, h: number, span: number, seed: number, a = 0, b = 0): void {
		// Full pool: the one nearest its end gives up its place.
		let best = this.slots[0]!;
		for (const slot of this.slots) {
			if (slot.span === 0) {
				best = slot;
				break;
			}
			if (slot.age / slot.span > best.age / best.span) best = slot;
		}
		setFx(best.quad, kind, x, y, w, h);
		best.age = 0;
		best.span = span;
		best.u.uT = 0;
		best.u.uSeed = seed;
		best.u.uPar[0] = a;
		best.u.uPar[1] = b;
		best.quad.visible = true;
	}

	step(dt: number): void {
		for (const slot of this.slots) {
			if (slot.span === 0) continue;
			slot.age += dt;
			if (slot.age >= slot.span) {
				slot.span = 0;
				slot.quad.visible = false;
			} else slot.u.uT = slot.age / slot.span;
		}
	}

	clear(): void {
		for (const slot of this.slots) {
			slot.span = 0;
			slot.quad.visible = false;
		}
	}

	destroy(): void {
		for (const slot of this.slots) slot.quad.shader?.destroy();
		this.view.destroy({ children: true });
	}
}
