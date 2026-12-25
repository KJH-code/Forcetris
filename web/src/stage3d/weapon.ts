import * as THREE from 'three';
import type { Foe } from './foe';
import type { Sparks } from './fx';
import { iron } from './iron';
import { Dice } from './math';

// One hit on its way over, or just in.
export interface Blow {
	readonly event: object; // What the sim said: the page tells by it that it lands.
	readonly foe: Foe;
	readonly tier: number;
	readonly spin: number;
	readonly combo: number;
	readonly from: THREE.Vector3; // On the edge of the well, where the row gave it up.
	readonly gate: THREE.Vector3 | null; // The way round what has to be read, on a tall screen.
	readonly size: number; // Of the foe, in cells.
	readonly eta: number;
}
export interface Flight extends Blow {
	age: number;
	late: number;
	landed: boolean;
	blocked: boolean;
	tied: boolean; // Still about that foe. Not once it has come apart.
	readonly local: THREE.Vector3; // Where it is hit, on its own bones,
	readonly to: THREE.Vector3; // and where that is by now.
	readonly way: THREE.Vector3; // From the well to there.
}

const MISSED = 0.12; // Seconds after which it lands without being told to.

// What a cleared row is made into. There is one in a room, made at its door
// and gone with it.
export abstract class Weapon<F extends Flight = Flight> {
	readonly group = new THREE.Group();
	readonly lamp = new THREE.Vector4(); // The light it carries, and how much.
	calm = false; // Whoever is looking asked for less of it.
	tier = 0; // As pace.ts counts them.
	protected flights: F[] = [];
	protected abstract readonly most: number;
	protected readonly straight: boolean = false; // It does not go round corners.
	protected dice = new Dice(53);
	private shown = false; // The card has drawn it once: nothing left to build.

	constructor(protected readonly sparks: Sparks) {}

	protected abstract fit(flight: Flight): F;
	// False once there is nothing left of it. `dt` is how long since the last.
	protected abstract move(flight: F, dt: number): boolean;
	protected abstract write(): void;
	protected struck(_flight: F): void {}
	protected freed(_flight: F): void {}
	// Whatever hangs in the air of one that is being cut short.
	protected dropped(_flight: F): void {}
	abstract dispose(): void;

	send(blow: Blow): void {
		if (this.flights.length >= this.most) this.dropped(this.flights.shift()!);
		const { core, bones } = blow.foe.body;
		const { centre, half } = bones[core]!;
		// Just under the skin on its front, so that it is seen to go in.
		const local = new THREE.Vector3(centre.x, centre.y + half.y * 0.12, centre.z + half.z * 0.5);
		const flight: Flight = { ...blow, age: 0, late: 0, landed: false, blocked: false, tied: true, local, to: new THREE.Vector3(), way: new THREE.Vector3() };
		this.track(flight);
		this.flights.push(this.fit(flight));
	}
	// The page says it is there. Null for one that never was on its way.
	land(event: object, blocked = false): Flight | null {
		const flight = this.flights.find((one) => one.event === event);
		if (!flight || flight.landed) return null;
		this.arrive(flight, blocked);
		return flight;
	}
	// Which way a foe goes for it.
	pull(flight: Flight): THREE.Vector3 {
		return flight.way;
	}
	private arrive(flight: F, blocked: boolean): void {
		flight.landed = true;
		flight.blocked = blocked;
		flight.age = flight.eta;
		this.track(flight);
		this.struck(flight);
	}
	private track(flight: Flight): void {
		if (!flight.tied) return;
		flight.to.copy(flight.local).applyMatrix4(flight.foe.boneMatrix(flight.foe.body.core));
		flight.way.copy(flight.to).sub((this.straight ? null : flight.gate) ?? flight.from).normalize();
	}
	// A foe that is coming apart, or going: nothing holds on to it any longer.
	letGo(foe: Foe): void {
		for (const one of this.flights) {
			if (one.foe !== foe || !one.tied) continue;
			one.tied = false;
			this.freed(one);
		}
	}

	// `wall` keeps what is on its way on time; `dt` is the room's.
	step(wall: number, dt: number): void {
		this.lamp.w = 0;
		for (let i = 0; i < this.flights.length; i++) {
			const one = this.flights[i]!;
			const h = one.landed ? dt : wall;
			one.age += h;
			if (!one.landed && one.age > one.eta) {
				one.late += one.age - one.eta;
				one.age = one.eta;
				if (one.late > MISSED) this.arrive(one, false);
			}
			this.track(one);
			if (!this.move(one, h)) this.flights.splice(i--, 1);
		}
		this.group.visible = this.busy || !this.shown;
		if (this.busy) this.write();
	}
	// The brightest of them has the lamp. Between the board and the next pieces
	// it is turned down: they are read by their colours.
	protected shine({ gate }: Flight, { x, y, z }: THREE.Vector3, off: number, power: number): void {
		if (gate && y < gate.y) power *= 0.3;
		if (power > this.lamp.w) this.lamp.set(x, y, z + off, power);
	}
	// How many of a thing that comes `rate` times a second there are in `dt`.
	protected some(rate: number, dt: number): number {
		return dt > 0 ? Math.floor(rate * dt + this.dice.next()) : 0;
	}
	protected get busy(): boolean {
		return this.flights.length > 0;
	}
	// A picture with it in it has gone to the card.
	drawn(): void {
		this.shown = true;
	}
	clear(): void {
		this.flights = [];
		this.group.visible = !this.shown;
	}
}

// Hot iron, many of one thing in one draw.
export class Cast {
	readonly mesh: THREE.InstancedMesh;
	private warm: THREE.InstancedBufferAttribute;
	private n = 0;
	constructor(geometry: THREE.BufferGeometry, readonly most: number, grain: number) {
		this.warm = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(THREE.DynamicDrawUsage);
		geometry.setAttribute('aHeat', this.warm);
		this.mesh = new THREE.InstancedMesh(geometry, iron({ kind: 'tool', rough: 0.42, metal: 0.7, grain }), most);
		this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		this.mesh.frustumCulled = false;
		this.mesh.castShadow = true;
		// One of them, of no size: enough for the card to have seen it.
		this.mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
		this.mesh.count = 1;
	}
	begin(): void {
		this.n = 0;
	}
	put(at: THREE.Matrix4, heat: number, seed: number): void {
		if (this.n >= this.most) return;
		this.mesh.setMatrixAt(this.n, at);
		this.warm.setXY(this.n++, heat, seed);
	}
	end(): void {
		this.mesh.count = this.n;
		this.mesh.visible = this.n > 0;
		this.mesh.instanceMatrix.needsUpdate = this.warm.needsUpdate = true;
	}
	dispose(): void {
		this.mesh.dispose();
		this.mesh.geometry.dispose();
		(this.mesh.material as THREE.Material).dispose();
	}
}
