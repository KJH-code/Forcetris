import * as THREE from 'three';
import type { Rect } from '../stage/types';
import { anatomy, Foe } from './foe';
import { Shards, Sparks } from './fx';
import { bakeNoise, shared } from './glsl';
import { bakeRoom, Hall } from './hall';
import { chase, clamp, Dice, mix, smooth, Spring } from './math';
import { Post } from './post';
import { H, Jet, W, Well } from './well';

const FOV = 30;
const STEP = 1 / 60;
const V = new THREE.Vector3();
const U = new THREE.Vector3();

export interface Place {
	w: number;
	h: number;
	dpr: number;
	board: Rect;
	foe: Rect;
}

export interface Pop {
	text: string;
	age: number;
	x: number;
	y: number;
	tier: number;
}

export interface Hud {
	id: string;
	hp: number;
	late: number; // The part of the bar that has not caught up yet.
	hurt: number;
	gauge: number; // -1 when it is not winding up.
	broken: number;
	x: number;
	y: number;
	pops: Pop[];
}

export class Look {
	readonly renderer: THREE.WebGLRenderer;
	readonly scene = new THREE.Scene();
	readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 220);
	readonly well = new Well();
	readonly hud: Hud = { id: '', hp: 1, late: 1, hurt: 0, gauge: -1, broken: 0, x: 0, y: 0, pops: Array.from({ length: 5 }, () => ({ text: '', age: 9, x: 0, y: 0, tier: 0 })) };
	foe!: Foe;
	time = 0;
	stats = { calls: 0, triangles: 0 };

	private hall: Hall;
	private jet = new Jet();
	private sparks = new Sparks();
	private shards = new Shards(this.sparks);
	private post: Post;
	private mirror: THREE.WebGLRenderTarget;
	private mirrorCam = new THREE.PerspectiveCamera();
	private key = new THREE.DirectionalLight('#a8c6f0', 2.1);
	private river = new THREE.PointLight('#ff6a1c', 0, 0, 2);
	private piece = new THREE.PointLight('#ff9a3d', 0, 0, 2);
	private inner = new THREE.PointLight('#ff5a14', 0, 0, 2);
	private flash = new THREE.PointLight('#ffd9a0', 0, 0, 2);
	private flashPower = 0;
	private flashFade = 6;
	private place!: Place;
	private wide = true;
	private D = 45;
	private mid = new THREE.Vector2();
	private view = new THREE.Vector2();
	private foeScale = 0.7;
	private foeHome = new THREE.Vector3();
	private foeSeed = 1;
	private camX = new Spring(13, 0.3);
	private camY = new Spring(13, 0.3);
	private camZ = new Spring(9, 0.36);
	private roll = new Spring(12, 0.26);
	private trauma = 0;
	private hold = 0;
	private slow = 0;
	private owed = 0;
	private over = 0;
	private over2 = new Spring(7, 0.7);
	private flood = 0;
	private ringAge = 9;
	private ringAt = new THREE.Vector2(0.5, 0.5);
	private ringFrom = new THREE.Vector2();
	private ringForce = 0;
	private queue: { at: number; run: () => void }[] = [];
	private volley: { amount: number; tier: number; kill: boolean; breaks: boolean } | null = null;
	private dice = new Dice(3);
	private hp = 1;
	private tier = 0;
	private frames = 0;
	private slowFrames = 0;

	constructor(canvas: HTMLCanvasElement, private readonly steady = false) {
		this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
		const { renderer, scene } = this;
		renderer.setClearColor('#050406');
		renderer.info.autoReset = false;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFShadowMap;
		renderer.shadowMap.autoUpdate = false;
		shared.uNoise.value = bakeNoise();
		scene.environment = bakeRoom(renderer);
		this.post = new Post(4);
		this.mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
		this.hall = new Hall();
		this.hall.floorUniforms.uMirror.value = this.mirror.texture;
		this.well.group.add(this.jet.mesh);
		scene.add(this.hall.group, this.hall.near, this.well.group, this.sparks.mesh, this.shards.mesh);
		this.key.castShadow = true;
		this.key.shadow.mapSize.set(1024, 1024);
		this.key.shadow.bias = -0.0015;
		this.key.shadow.normalBias = 0.05;
		this.key.shadow.radius = 2.5;
		scene.add(this.key, this.key.target, this.river, this.piece, this.inner, this.flash);
		// Layer 1 is what the wet floor is allowed to see.
		for (const o of [this.key, this.river, this.piece, this.inner, this.flash, this.well.group, this.sparks.mesh, this.shards.mesh]) o.traverse((c) => c.layers.enable(1));
		this.mirrorCam.layers.set(1);
		this.shards.arrive = (at, v) => this.arrive(at, v);
	}

	dispose(): void {
		this.post.dispose();
		this.mirror.dispose();
		this.renderer.dispose();
	}

	layout(place: Place): void {
		this.place = place;
		const { w, h, board, foe } = place;
		const cell = board.w / W;
		this.wide = w > h;
		this.view.set(w / cell, h / cell);
		this.D = this.view.y / 2 / Math.tan((FOV * Math.PI) / 360);
		// Board bottom-centre is the origin; one cell is one unit; z = 0 is the page.
		this.mid.set((w / 2 - board.x - board.w / 2) / cell, (board.y + board.h - h / 2) / cell);
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
		const fz = this.wide ? -2 : -2.4;
		const deep = (this.D - fz) / this.D;
		const floor = shared.uFloor.value;
		const px = (foe.x + foe.w / 2 - w / 2) / cell;
		const foot = this.wide ? floor : this.mid.y + ((h / 2 - foe.y - foe.h) / cell) * deep;
		this.foeHome.set(this.mid.x + px * deep, foot, fz);
		this.foeScale = (Math.min(foe.w, foe.h) / cell) * deep;
		this.hall.plan({ wide: this.wide, foeX: this.foeHome.x, foeY: foot + this.foeScale * 0.45, foeFloor: foot, camY: this.mid.y, camD: this.D, halfW: this.view.x / 2, camX: this.mid.x });
		this.sparks.area(this.mid.x, this.view.x * 0.7, floor, this.mid.y + this.view.y * 0.6);
		if (this.foe) this.seat();
		const spread = this.wide ? 21 : 17;
		const cam = this.key.shadow.camera;
		cam.left = -spread;
		cam.right = spread;
		cam.top = 18;
		cam.bottom = -18;
		cam.near = 5;
		cam.far = 90;
		cam.updateProjectionMatrix();
		const cx = this.wide ? this.foeHome.x * 0.5 : 0;
		const cy = this.wide ? 9 : 14;
		this.key.position.set(cx - 11, cy + 30, 24);
		this.key.target.position.set(cx, cy, -2);
		this.scale();
	}
	private scale(): void {
		const { w, h } = this.place;
		const dpr = this.tier >= 3 ? Math.min(1, this.place.dpr) : this.place.dpr;
		this.renderer.setPixelRatio(dpr);
		this.renderer.setSize(w, h, false);
		this.post.size(Math.round(w * dpr), Math.round(h * dpr), this.tier >= 1 ? 4 : 2);
		this.mirror.setSize(Math.round((w * dpr) / 3), Math.round((h * dpr) / 3));
		this.renderer.shadowMap.enabled = this.tier < 2;
		this.key.castShadow = this.tier < 2;
		this.hall.floorUniforms.uMirrorOn.value = this.tier < 3 ? 1 : 0;
	}

	// The drawings are not all one size; each fills the space it was given.
	private seat(): void {
		const { width, height } = this.foe.body;
		const s = this.foeScale / Math.max(height, width * (this.wide ? 0.93 : 1));
		this.foe.place(this.foeHome, s, V.set(0, H / 2, 0));
		this.sparks.bounce.value = this.wide ? shared.uFloor.value : -40;
	}

	setFoe(id: string, enter: boolean): void {
		if (this.foe) {
			this.scene.remove(this.foe.mesh);
			this.foe.dispose();
		}
		this.foe = new Foe(id, this.foeSeed++);
		this.foe.mesh.layers.enable(1);
		this.scene.add(this.foe.mesh);
		this.seat();
		this.shards.aim(this.foe);
		this.hp = 1;
		Object.assign(this.hud, { id, hp: 1, late: 1, hurt: 0, gauge: -1, broken: 0 });
		this.foe.onThud = (at, force) => {
			this.sparks.burst(at.x, this.foeHome.y + 0.1, at.z, 5, 7 * force, 0.5, 0.75);
			this.sparks.dust(at.x, this.foeHome.y, at.z, 2, 3, 0.9, 0.6);
		};
		if (enter) {
			this.foe.enter();
			this.foe.onLand = () => {
				const { x, y, z } = this.foeHome;
				this.shake(0.75);
				this.camY.v -= 13;
				this.hold = 0.05;
				this.sparks.dust(x, y, z + 2, 22, 13, 2, 1);
				this.sparks.burst(x, y + 0.3, z + 2.5, 50, 17, 0.5);
				this.light(x, y + 2, z + 5, 260, 5);
				this.well.kick(0, -4, 0, this.wide ? -0.35 : 0.1, 0);
				this.hall.blow(1.2);
				this.ring(x, y + 1, 0.02);
			};
		} else this.foe.stand();
	}

	after(seconds: number, run: () => void): void {
		this.queue.push({ at: this.time + seconds, run });
	}
	clearQueue(): void {
		this.queue.length = 0;
		this.volley = null;
	}

	private shake(force: number): void {
		this.trauma = Math.min(1, this.trauma + force);
	}
	private light(x: number, y: number, z: number, power: number, fade: number): void {
		if (power < this.flashPower) return;
		this.flash.position.set(x, y, z);
		this.flashPower = power;
		this.flashFade = fade;
	}
	private toScreen(x: number, y: number, z: number, out: THREE.Vector2): THREE.Vector2 {
		U.set(x, y, z).project(this.camera);
		return out.set(U.x * 0.5 + 0.5, U.y * 0.5 + 0.5);
	}
	private ring(x: number, y: number, force: number): void {
		this.ringFrom.set(x, y);
		this.ringAge = 0;
		this.ringForce = force;
	}

	// ---- What the game says. ----

	drop(cells: readonly number[], form: number): void {
		let low = 99;
		let x = 0;
		for (let i = 0; i < 8; i += 2) {
			low = Math.min(low, cells[i + 1]!);
			x += (cells[i]! - W / 2 + 0.5) / 4;
		}
		const from = this.well.pieceAt.y;
		this.well.lock(cells, form);
		this.well.kick(0, -5.4, 0, -x * 0.09, 0.12);
		this.camY.v -= 3.2;
		this.camZ.v -= 6;
		this.shake(0.22);
		this.hold = Math.max(this.hold, 0.035);
		this.light(x, low + 1.5, 4.5, 230, 9);
		for (let i = 0; i < 8; i += 2) {
			if (cells[i + 1] !== low) continue;
			const cx = cells[i]! - W / 2 + 0.5;
			this.sparks.jetOut(cx, low + 0.1, 0.35, 0, 7, 5, 7, 7);
			this.sparks.dust(cx, low, 0.6, 2, 4, 0.8, 0.55);
		}
		// The air it came down through, still lit.
		for (let y = low + 1; y < from; y += 0.55) this.sparks.jetOut(x + this.dice.jit(1.1), y, 0.2, 0, -5, 0, 2, 0.7, 0.7);
		this.sparks.blow(0, 3);
		this.foe.startle(1, V.set(x, low, 0));
	}

	// Rows that are full: burn, burst, fly. `amount` is what the foe will feel.
	clear(amount: number, tier: number, { breaks = false, kill = false } = {}): void {
		const rows = this.well.fullRows();
		if (!rows.length) return;
		const quad = tier >= 3;
		const mid = rows.reduce((a, b) => a + b, 0) / rows.length + 0.5;
		this.well.ignite(rows);
		this.hold = Math.max(this.hold, quad ? 0.09 : 0.05);
		this.light(0, mid, 6, 180 + rows.length * 70, 3.6);
		this.camZ.v -= 8 + tier * 5;
		this.after(0.05, () => this.foe.scorch(0.55 + tier * 0.15, quad ? 0.42 : 0.24));
		if (quad) {
			this.after(0.09, () => {
				this.jet.fire(this.wide ? 27 : 20);
				this.flood = 1;
				this.camZ.v += 74;
				this.shake(0.8);
				this.hall.blow(2.6);
				this.ring(0, 3, 0.018);
				this.sparks.blow(0, 26, 8);
				for (let i = 0; i < 16; i++) this.sparks.jetOut(this.dice.jit(4.4), this.dice.span(0, 12), 0.8, this.dice.jit(8), 34, 7, 14, 6, 1);
			});
		}
		this.after(0.15, () => {
			const each = quad ? 3 : rows.length > 1 ? 3 : 4;
			this.volley = { amount, tier, kill, breaks };
			for (const r of rows) {
				for (let x = 0; x < W; x++) {
					for (let i = 0; i < each; i++) this.shards.throwOut(x - W / 2 + 0.5, r + 0.5, 0.4, 13 + tier * 4, i < each - 1 || (x & 1) === 0, quad ? 0.2 : 0.08, i ? 0.62 : 1);
				}
				this.sparks.burst(-2.5, r + 0.5, 0.6, 16, 19, 0.3);
				this.sparks.burst(2.5, r + 0.5, 0.6, 16, 19, 0.3);
			}
			this.well.cut();
			this.well.kick(0, quad ? 9 : 4, 0, 0, quad ? -0.6 : -0.25);
			this.shake(0.25 + tier * 0.1);
			this.after(0.17, () => this.well.kick(0, -6 - tier, 0));
			if (!quad) this.ring(0, mid, 0.008);
			this.sparks.blow(this.foeHome.x > 5 ? 14 : 0, this.foeHome.x > 5 ? 2 : 14);
		});
	}

	private arrive(at: THREE.Vector3, v: THREE.Vector3): void {
		this.sparks.jetOut(at.x, at.y, at.z + 0.3, -v.x * 0.16, -v.y * 0.16 + 4, 9, 6, 8);
		if (!this.volley) {
			this.foe.hit(at, 0.09);
			return;
		}
		const { amount, tier, kill, breaks } = this.volley;
		this.volley = null;
		this.strike(at, amount, tier, kill, breaks);
	}

	strike(at: THREE.Vector3, amount: number, tier: number, kill = false, breaks = false): void {
		const power = [0.45, 0.75, 0.95, 1.5][tier] ?? 1;
		this.hp = kill ? 0 : Math.max(0.04, this.hp - amount / 330);
		this.hud.hp = this.hp;
		this.hud.hurt = 1;
		this.foe.hit(at, power);
		this.foe.setHp(this.hp);
		this.foe.middle(V);
		this.sparks.burst(at.x, at.y, at.z + 1, 30 + tier * 28, 17 + tier * 6, 0.35);
		this.light(at.x, at.y, at.z + 4, 170 + tier * 140, 5.5);
		this.hold = Math.max(this.hold, 0.04 + tier * 0.022);
		this.shake(0.2 + tier * 0.16);
		this.camX.v += (this.wide ? 6 : 0) * power;
		this.camY.v += (this.wide ? 0 : 6) * power;
		this.camZ.v -= 12 * power;
		this.ring(at.x, at.y, 0.007 + tier * 0.004);
		this.hall.blow(0.4 * power);
		this.pop(String(amount), tier);
		if (kill) this.after(0.05, () => this.kill());
		else if (breaks) this.after(0.09, () => this.shatter());
	}
	private pop(text: string, tier: number): void {
		const slot = this.hud.pops.reduce((a, b) => (b.age > a.age ? b : a));
		slot.text = text;
		slot.age = 0;
		slot.tier = tier;
		slot.x = this.dice.jit(0.02);
		slot.y = this.dice.jit(0.015);
	}

	windup(seconds: number): void {
		this.foe.windup(seconds);
		this.hud.gauge = 0;
	}
	shatter(): void {
		this.foe.shatter(2.4);
		this.hud.gauge = -1;
		this.hud.broken = 1;
		this.hold = Math.max(this.hold, 0.11);
		this.shake(0.6);
		this.foe.middle(V);
		this.sparks.burst(V.x, V.y, V.z + 3, 120, 30, 0.25);
		this.sparks.dust(this.foeHome.x, this.foeHome.y, this.foeHome.z + 2, 14, 10, 2, 0.8);
		this.light(V.x, V.y, V.z + 5, 560, 6);
		this.ring(V.x, V.y, 0.014);
	}
	attack(): void {
		this.hud.gauge = -1;
		const s = this.foeScale;
		if (this.wide) V.set(W / 2 + s * 0.4, 4.5, 4.5);
		else V.set(0.6, H - s * 0.66, 9);
		this.foe.attack(V);
		this.camZ.v += 10;
		this.foe.onLand = () => {
			const x = this.wide ? W / 2 : 0;
			const y = this.wide ? 9 : H;
			this.hold = 0.1;
			this.shake(1);
			this.well.kick(this.wide ? -44 : 3, this.wide ? -8 : -40, -16, this.wide ? 2.1 : -0.5, this.wide ? 0 : -1.6, this.wide ? -2.4 : 0);
			this.camX.v -= this.wide ? 34 : 0;
			this.camY.v -= this.wide ? 6 : 34;
			this.camZ.v += 34;
			this.roll.v += this.wide ? 0.55 : 0.3;
			this.sparks.burst(x, y, 2, 130, 30, 0.3);
			this.sparks.dust(x, y - 2, 2, 12, 9, 1.8, 0.8);
			this.light(x, y, 6, 480, 7);
			this.ring(x, y, 0.012);
			this.hall.blow(-2.4);
			this.sparks.blow(this.wide ? -30 : 0, this.wide ? 4 : -24);
			this.after(0.12, () => this.well.rise(1, 9));
		};
	}
	overdrive(on: boolean): void {
		this.over = on ? 1 : 0;
		if (!on) return;
		this.flood = Math.max(this.flood, 0.85);
		this.camZ.v += 40;
		this.shake(0.55);
		this.hall.blow(1.8);
		this.sparks.blow(0, 30, 10);
		this.ring(this.foeHome.x, this.foeHome.y + 6, 0.03);
		this.foe.scorch(1.2, 0.35);
	}
	kill(): void {
		this.hp = this.hud.hp = 0;
		this.hud.gauge = -1;
		this.foe.setHp(0);
		this.foe.die();
		this.shards.letGo();
		this.hold = Math.max(this.hold, 0.15);
		this.slow = 0.5;
		this.shake(0.9);
		this.flood = Math.max(this.flood, 0.5);
		this.foe.middle(V);
		this.light(V.x, V.y, V.z + 5, 900, 3.5);
		for (let i = 0; i < 5; i++) this.sparks.burst(V.x + this.dice.jit(3), V.y + this.dice.jit(3), V.z + 2, 70, 34, 0.35);
		this.sparks.dust(V.x, this.foeHome.y, V.z, 20, 12, 2.4, 1);
		this.ring(V.x, V.y, 0.02);
		this.camZ.v += 30;
		this.hall.blow(2.2);
	}
	poke(px: number, py: number): void {
		const cell = this.place.board.w / W;
		const x = this.mid.x + (px - this.place.w / 2) / cell;
		const y = this.mid.y - (py - this.place.h / 2) / cell;
		this.sparks.burst(x, y, 1.5, 46, 17, 0.4);
		this.light(x, y, 4, 130, 7);
		this.ring(x, y, 0.006);
		this.sparks.blow(0, 5);
		if (Math.abs(x - this.foeHome.x) < this.foeScale * 0.55 && y > this.foeHome.y && y < this.foeHome.y + this.foeScale) this.foe.hit(V.set(x, y, 2), 0.5);
		else this.foe.startle(0.5, V.set(x, y, 0));
	}

	// ---- Time. ----

	advance(seconds: number): void {
		this.owed += Math.min(seconds, 0.1);
		while (this.owed >= STEP - 1e-6) {
			this.owed -= STEP;
			this.tick(STEP);
		}
	}

	// `wall` is a real sixtieth of a second; the scene may live through less.
	private tick(wall: number): void {
		let dt = wall;
		if (this.hold > 0) {
			this.hold -= wall;
			dt = wall * 0.04;
		} else if (this.slow > 0) {
			this.slow -= wall;
			dt = wall * 0.32;
		}
		this.time += dt;
		const t = this.time;
		shared.uTime.value = t;
		for (let i = 0; i < this.queue.length; i++) {
			if (this.queue[i]!.at > t) continue;
			const [due] = this.queue.splice(i--, 1);
			due!.run();
		}

		const winding = this.foe.state === 'windup';
		this.over2.to = this.over;
		shared.uOver.value = clamp(this.over2.step(dt), 0, 1.2);
		this.flood = chase(this.flood, 0, 2.6, dt);
		shared.uFlood.value = this.flood;
		shared.uDim.value = chase(shared.uDim.value, winding ? 0.34 : 1, winding ? 3 : 8, dt);

		this.well.step(dt);
		this.jet.step(dt);
		this.foe.step(dt, { piece: this.well.pieceAt, over: this.over, stack: this.well.height() });
		this.shards.step(dt, this.foe, this.wide ? shared.uFloor.value : this.foeHome.y);
		if (winding) {
			this.foe.mouthAt(V);
			this.sparks.well.set(V.x, V.y, V.z, chase(this.sparks.well.w, 1.6, 2, dt));
			this.hud.gauge = Math.min(1, this.hud.gauge + dt / 2.6);
		} else this.sparks.well.w = 0;
		this.sparks.step(dt, t);
		this.hall.step(dt, t);
		this.lights(dt, t);

		const { hud } = this;
		hud.late = chase(hud.late, hud.hp, hud.late > hud.hp ? 3.5 : 20, wall);
		hud.hurt = chase(hud.hurt, 0, 6, wall);
		hud.broken = this.foe.state === 'stun' ? 1 : chase(hud.broken, 0, 8, wall);
		for (const p of hud.pops) p.age += wall;

		// The camera is not held by the hit; it is what the hit moves.
		this.trauma = Math.max(0, this.trauma - wall * 1.7);
		const push = winding ? -2.2 : this.over ? 1.2 : 0;
		this.camZ.to = push;
		this.camX.step(wall);
		this.camY.step(wall);
		this.camZ.step(wall);
		this.roll.step(wall);
		this.ringAge += wall;
		this.frames++;
	}

	private lights(dt: number, t: number): void {
		const over = shared.uOver.value;
		const { flood } = this;
		const dim = shared.uDim.value;
		const flick = 1 + Math.sin(t * 9.1) * 0.05 + Math.sin(t * 14.7 + 1) * 0.05 + Math.sin(t * 5.3) * 0.08;
		this.scene.environmentIntensity = (0.75 + over * 0.65 + flood * 1.1) * mix(0.5, 1, dim);
		this.key.intensity = 3.9 * mix(0.4, 1, dim) * (1 - over * 0.45);
		this.river.position.set(this.wide ? 8.7 : 7, shared.uFloor.value + 1.4, 5.5);
		this.river.intensity = (this.wide ? 105 : 80) * flick * (1 + over * 2.2 + flood * 3) * mix(0.35, 1, dim);
		const falling = this.well.form >= 0;
		if (falling) this.piece.position.copy(this.well.pieceAt).setZ(1.5);
		this.piece.intensity = chase(this.piece.intensity, falling ? 27 * flick : 0, 16, dt);
		if (this.jet.power > 0) {
			this.piece.position.set(0, 9, 5);
			this.piece.intensity = 900 * this.jet.power;
		}
		this.foe.mouthAt(this.inner.position);
		this.inner.position.z += 1.5;
		this.inner.intensity = 26 * this.foe.fire ** 1.6 * (this.foe.state === 'windup' ? 1.7 : 1);
		// Shards carry the light with them on the way over.
		if (this.shards.flying > 3) {
			const want = Math.min(420, this.shards.flying * 11);
			if (want > this.flashPower) {
				this.flash.position.copy(this.shards.centre).z += 2.5;
				this.flashPower = want;
				this.flashFade = 7;
			}
		}
		this.flash.intensity = this.flashPower;
		this.flashPower *= Math.exp(-this.flashFade * dt);
	}

	private frame(): void {
		const t = this.time;
		const { camera, mid, D } = this;
		const s = this.trauma * this.trauma;
		const n = (k: number) => Math.sin(this.frames * k) * 0.6 + Math.sin(this.frames * k * 1.7 + 2) * 0.4;
		const a = Math.sin(t * 0.33) * 0.016 + this.camX.x * 0.004;
		const b = Math.sin(t * 0.27 + 1) * 0.01 + this.camY.x * 0.004;
		camera.position.set(mid.x + Math.sin(a) * D + this.camX.x * 0.35 + n(1.9) * s * 0.6, mid.y + Math.sin(b) * D + this.camY.x * 0.35 + n(2.3) * s * 0.6, D * Math.cos(a) + this.camZ.x + n(1.3) * s * 0.7);
		camera.lookAt(mid.x + this.camX.x * 0.35 + n(2.1) * s * 0.45, mid.y + this.camY.x * 0.35 + n(1.7) * s * 0.45, 0);
		camera.rotateZ(this.roll.x * 0.3 + n(1.5) * s * 0.012);
		camera.updateMatrixWorld();
	}

	render(): void {
		const { renderer, scene, camera, post, mirrorCam } = this;
		this.frame();
		this.well.write();
		this.shards.write();
		this.sparks.flush();
		renderer.info.reset();
		renderer.shadowMap.needsUpdate = this.tier < 2;

		if (this.tier < 3) {
			const F = shared.uFloor.value;
			mirrorCam.position.copy(camera.position).y = 2 * F - camera.position.y;
			camera.getWorldDirection(V);
			mirrorCam.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
			mirrorCam.up.y *= -1;
			mirrorCam.lookAt(U.copy(mirrorCam.position).add(V.setY(-V.y)));
			mirrorCam.updateMatrixWorld();
			mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
			mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
			this.hall.floorUniforms.uMirrorMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
			renderer.setRenderTarget(this.mirror);
			renderer.render(scene, mirrorCam);
		}
		renderer.setRenderTarget(post.scene);
		renderer.render(scene, camera);

		const over = shared.uOver.value;
		const { u } = post;
		u.uExposure.value = 1.12 + over * 0.42 + this.flood * 0.45;
		u.uBloom.value = 0.15 + over * 0.05 + this.flood * 0.06;
		u.uWarm.value = clamp(over + this.flood);
		u.uSplit.value = 0.004 + this.trauma * 0.016;
		u.uTick.value = (this.frames % 61) * 0.37;
		this.toScreen(this.ringFrom.x, this.ringFrom.y, 0, this.ringAt);
		u.uRing.value.set(this.ringAt.x, this.ringAt.y, this.ringAge * 1.5, this.ringForce * (1 - smooth(0, 0.42, this.ringAge)));
		post.run(renderer);
		this.stats.calls = renderer.info.render.calls;
		this.stats.triangles = renderer.info.render.triangles;

		this.foe.middle(U);
		if (this.foe.state === 'dead') U.set(this.foeHome.x, this.foeHome.y + this.foeScale * 0.5, 0);
		this.toScreen(this.foeHome.x, this.foeHome.y + this.foeScale * 0.55, 0, this.ringPoint);
		this.hud.x = this.ringPoint.x * this.place.w;
		this.hud.y = (1 - this.ringPoint.y) * this.place.h;
	}
	private ringPoint = new THREE.Vector2();

	// Too slow for too long: give something up, dearest first.
	pace(ms: number): void {
		if (this.steady || this.tier >= 3) return;
		this.slowFrames = ms > 22 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
		if (this.slowFrames < 45) return;
		this.slowFrames = 0;
		this.tier++;
		this.scale();
		this.scene.traverse((o) => {
			// Lights that stop casting change every program that used them.
			if (o instanceof THREE.Mesh && !(o.material instanceof THREE.ShaderMaterial)) (o.material as THREE.Material).needsUpdate = this.tier === 2 || (o.material as THREE.Material).needsUpdate;
		});
	}
	get quality(): number {
		return this.tier;
	}
}

export const warm = (ids: readonly string[]) => ids.forEach(anatomy);
