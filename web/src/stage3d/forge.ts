import * as THREE from 'three';
import { TRAVEL } from '../battle/fight';
import type { StageExtras } from '../battle/stagecraft';
import type { FrameView } from '../core/api';
import { type CoreEvent, HEIGHT, INTENTS, type IntentId, type Place, type RoomInfo } from '../core/types';
import { stopFor } from '../stage/stops';
import type { Exhibit, Lettering, Rect, Scene, Sitter, Stage, StageLayout, StageOptions } from '../stage/types';
import { arm } from './arms';
import { Bomb } from './bomb';
import { Crown } from './crown';
import { Core } from './heart';
import { Flames, perches } from './flames';
import { anatomy, Foe } from './foe';
import { Front } from './front';
import { Gallery } from './gallery';
import { Shards, Sparks } from './fx';
import { bakeNoise, shared } from './glsl';
import { Foundry } from './foundry';
import { Hall } from './hall';
import { chase, clamp, Dice, mix, smooth, Spring } from './math';
import { Maul } from './maul';
import { Melt } from './melt';
import { Backlog } from './backlog';
import { Pace } from './pace';
import { Baker, breathe, MOODS, type Walls } from './place';
import { Post } from './post';
import { Press } from './press';
import { Sign } from './sign';
import type { Grain } from './skin';
import { swatches } from './scenery';
import { H, Jet, W, Well } from './well';
import type { Weapon } from './weapon';
import { Yard } from './yard';

type Damage = Extract<CoreEvent, { t: 'damage' }>;

const FOV = 30;
const RATIO = 1.5; // Device pixels per CSS pixel: past this only the fan notices.
const FLIGHT = 0.34; // What a foe throws takes this long to come down.
const SWELL = 0.22; // How long a shell holds what is about to throw it off.
const SENT = 0.6; // What one blow did is told of this close together, in seconds.
const MISLAID = 1.5; // Seconds without word of a turn the sim says has happened.
const BURNS = 20; // As many stacks as there can be.
const V = new THREE.Vector3();
const U = new THREE.Vector3();
const T = new THREE.Vector3();

const lose = (root: THREE.Object3D) => root.traverse((o) => {
	if (!(o instanceof THREE.Mesh)) return;
	o.geometry.dispose();
	(o.material as THREE.Material).dispose();
});

// One place in the room and whoever is standing in it.
const NEAR = 1.8; // How far the one of a pack that is aimed at comes forward,
const FAR = 5; // and the others stand back.

interface Post3 {
	foe: Foe;
	home: THREE.Vector3;
	size: number;
	front: number; // 0 with the others, 1 stepped forward.
	spots: number[]; // In a pack on a wide screen: where it stands, by who is aimed at.
	aside: number; // How far it has gone to stand there.
	crown: Crown | null;
	first: Foe['body']; // What it came in with: its size is measured by that.
	phase: number;
	phases: number;
	turning: { left: number; phase: number } | null; // Its shell is going.
	strayed: number; // How long the sim has been a phase ahead of what was seen.
	charge: number; // Cracks that have met and not yet gone off, in seconds; -1 for none.
	spent: number; // Seconds since they last did.
	steam: number;
	blast: number; // A flash of fire over all of it, 0..1, whatever it burns with.
	flying: { left: number; event: Damage }[];
	down: boolean;
	met: boolean; // Seen since this stage was up.
	knees: boolean; // Broken, and to be down again as soon as it has stood up.
	guard: THREE.Mesh;
	shield: number;
	ring: number;
}

const GUARD_FRAG = /* glsl */ `
varying vec3 vN, vE; varying vec2 vP; uniform float uTime, uShow, uHit;
void main() {
	vec2 q = vP * 5.5; q.x *= 1.1547; q.y += mod(floor(q.x), 2.) * .5;
	vec2 f = abs(fract(q) - .5);
	float hex = abs(max(f.x * 1.5 + f.y, f.y * 2.) - 1.);
	float line = smoothstep(.12, .0, hex);
	float rim = pow(1. - abs(dot(normalize(vN), normalize(vE))), 2.2);
	float sweep = smoothstep(.12, .0, abs(fract(vP.y * .5 - uTime * .22) - .5));
	gl_FragColor = vec4(vec3(.12, .75, 1.05) * (rim * 1.5 + line * (.22 + sweep * .5 + uHit * 1.6) + uHit * .35) * uShow, 1.);
}`;

export class Forge implements Stage {
	readonly renderer: THREE.WebGLRenderer;
	readonly scene = new THREE.Scene();
	readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 220);
	readonly well = new Well();
	readonly stats = { calls: 0, triangles: 0 };
	readonly pace = new Pace();
	private readonly backlog: Backlog;
	posts: Post3[] = [];
	time = 0;

	private rival = new Well(true);
	private hall!: Walls;
	private baker: Baker;
	private swatches = swatches();
	private noise: THREE.DataTexture;
	private press = new Press();
	private melt = new Melt();
	private letters = new Sign();
	private front = new Front();
	private jet = new Jet(true);
	private wings = [new Jet(false), new Jet(false)];
	private sparks = new Sparks();
	private shards = new Shards(this.sparks);
	private post = new Post(4);
	private mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
	private mirrorCam = new THREE.PerspectiveCamera();
	private key = new THREE.DirectionalLight('#a8c6f0', 2.1);
	private rim = new THREE.DirectionalLight('#ffffff', 0);
	private river = new THREE.PointLight('#ff6a1c', 0, 0, 2);
	private piece = new THREE.PointLight('#ffc38a', 0, 0, 2);
	private inner = new THREE.PointLight('#ff5a14', 0, 0, 2);
	private flash = new THREE.PointLight('#ffd9a0', 0, 0, 2);
	private gallery: Gallery;
	private understudy: Foe; // Keeps the foes' programs alive between rooms.
	private guardShape = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(Math.PI / 2);
	private spareGuard: THREE.Mesh | null = null;
	private flames = new Flames(3);
	private maul = new Maul();
	private husks: { foe: Foe; age: number; crown?: Crown | null }[] = [];
	private bomb: Bomb | null = null;
	private weapon: Weapon | null = null; // None made for a hammer: it throws the row.
	private dealt = { spin: 0, combo: 0 }; // How the rows that went last went.
	private wave = 0; // Which of a rush is standing there.
	private clock = { left: -1, whole: 1 }; // The room's own, in seconds.
	private flashPower = 0;
	private flashFade = 6;
	private warned: number | null = null; // Seconds until the place does its thing.
	private sent = 9; // Seconds since rows were last seen leaving a foe.

	private layout: StageLayout | null = null;
	private at: Scene = 'home';
	private room: RoomInfo | null = null;
	private w = 1;
	private h = 1;
	private wide = true;
	private D = 45;
	private cell = 30;
	private mid = new THREE.Vector2();
	private view = new THREE.Vector2();
	private middle = new THREE.Vector3(12, 5, -2); // Where the other side stands.
	private reach = 8;
	private ledge = 0;
	private foot = -1.4;

	private camX = new Spring(13, 0.3);
	private camY = new Spring(13, 0.3);
	private camZ = new Spring(9, 0.36);
	private roll = new Spring(12, 0.26);
	private trauma = 0;
	private hold = 0;
	private slow = 0;
	private over = 0;
	private over2 = new Spring(7, 0.7);
	private flood = 0;
	private dark = 0;
	private dead = 0;
	// The well's back wall has seams in it. In the first hall there is nothing
	// bright enough behind them to matter.
	private backing = new THREE.Mesh(new THREE.PlaneGeometry(W, H + 0.4).translate(0, H / 2, -1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.005, 0.003) }));
	private bolt = 0;
	private alarm = 0;
	private alarmLeft = 0;
	private alarmFoe = -1;
	private ringAge = 9;
	private ringAt = new THREE.Vector2(0.5, 0.5);
	private ringFrom = new THREE.Vector2();
	private ringForce = 0;
	private queue: { left: number; run: () => void }[] = [];
	private dice = new Dice(3);
	private foesLeft = 0;
	private seed = 1;
	private target = 0;
	private cleared: number[] = []; // The rows that went last, as heights,
	private clearedAge = 9; //           and how long ago.
	private seen: FrameView | null = null;

	private stamp = 0;
	private turn = 0;
	private lost = false;
	private refused = false;
	private warmed = false;
	private stale = true;
	private shadows = true;
	private watcher: ResizeObserver;
	private readonly still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	private readonly canvas = document.createElement('canvas');

	constructor(private readonly host: HTMLElement, private options: StageOptions, private readonly extras: StageExtras = {}) {
		const { canvas } = this;
		canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
		canvas.setAttribute('aria-hidden', 'true');
		try {
			this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
		} catch (error) {
			this.front.destroy(); // Already in the page, and nobody else knows of it.
			throw error;
		}
		const { renderer, scene } = this;
		this.backlog = new Backlog(renderer.getContext() as WebGL2RenderingContext);
		renderer.setClearColor('#050406');
		renderer.info.autoReset = false;
		// Three only says so and goes on, with whatever it was missing.
		renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
			if (gl.isContextLost()) return;
			const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join(' ').trim();
			console.info('forcetris: a shader was refused.', log.slice(0, 400));
			this.refused = true;
			if (this.warmed) this.extras.worn?.('lost');
		};
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFShadowMap;
		renderer.shadowMap.autoUpdate = false;
		for (const u of [shared.uTime, shared.uFlood, shared.uOver, shared.uDark, shared.uDead]) u.value = 0;
		shared.uDim.value = 1;
		shared.uNoise.value = this.noise = bakeNoise();
		this.baker = new Baker(renderer);
		this.furnish(0);
		this.well.group.add(this.backing);
		this.jet.mesh.position.z = -0.98;
		this.well.group.add(this.jet.mesh);
		this.wings.forEach(({ mesh }, i) => {
			mesh.position.set((i ? 1 : -1) * 7.4, -0.5, -2.6);
			mesh.scale.set(0.42, 1, 0.8);
			this.well.group.add(mesh);
		});
		this.understudy = new Foe('c1s1', 1);
		this.understudy.stand();
		this.understudy.place(V.set(0, 0, 0), 0.01, U.set(0, 0, 0));
		scene.add(this.swatches, this.well.group, this.rival.group, this.press.group, this.sparks.mesh, this.shards.mesh, this.flames.mesh, this.maul.group, this.understudy.mesh);
		this.key.castShadow = true;
		this.key.shadow.mapSize.set(1024, 1024);
		this.key.shadow.bias = -0.0015;
		this.key.shadow.normalBias = 0.05;
		this.key.shadow.radius = 2.5;
		scene.add(this.key, this.key.target, this.rim, this.rim.target, this.river, this.piece, this.inner, this.flash);
		// Layer 1 is what the wet floor is allowed to see.
		for (const o of [this.key, this.rim, this.river, this.piece, this.inner, this.flash, this.well.group, this.rival.group, this.press.group, this.sparks.mesh, this.shards.mesh, this.flames.mesh, this.maul.group]) o.traverse((c) => c.layers.enable(1));
		this.mirrorCam.layers.set(1);
		this.gallery = new Gallery(renderer, scene, { key: this.key, rim: this.rim, river: this.river, inner: this.inner, others: [this.piece, this.flash] });
		this.letters.onLand = (x, y, strength) => this.melt.drop(x, y, strength);
		this.press.onBlow = (x, y, z, force) => this.blow(x, y, z, force);

		host.appendChild(canvas);
		canvas.addEventListener('webglcontextlost', this.contextLost);
		canvas.addEventListener('webglcontextrestored', this.contextBack);
		window.addEventListener('pointermove', this.pointer, { passive: true });
		window.addEventListener('pointerdown', this.pointer, { passive: true });
		this.still?.addEventListener('change', this.applyOptions);
		this.watcher = new ResizeObserver(this.resize);
		this.watcher.observe(host);
		this.applyOptions();
		this.resize();
	}

	// Every program there is, built and used once, before anybody is let in.
	async warm(): Promise<void> {
		const { renderer, scene, camera } = this;
		const some = { x: 0, y: 0, w: 100, h: 200 };
		this.well.fit(some, some, some);
		const hidden: THREE.Object3D[] = [];
		scene.traverse((o) => {
			if (!o.visible) {
				hidden.push(o);
				o.visible = true;
			}
		});
		// Kept, though never seen again: a program goes when its last user does.
		const guard = (this.spareGuard = this.makeGuard());
		scene.add(guard);
		renderer.setRenderTarget(this.post.scene);
		await renderer.compileAsync(scene, camera);
		if (!this.lost) {
			this.well.draw(null, 1, 0, false);
			this.rival.draw(null, 1, 0, false);
			this.picture();
			this.melt.render(renderer, 0);
			// Whatever was out of sight just now has not been looked at yet.
			for (const program of renderer.info.programs ?? []) program.getUniforms();
			if (this.refused) throw new Error('a shader was refused');
		}
		this.warmed = true;
		guard.removeFromParent();
		for (const o of hidden) o.visible = false;
		this.seat();
	}

	// The noise everything here is made rough with.
	get grain(): Grain {
		const { data, width } = this.noise.image;
		return { data: data as Uint8Array, size: width };
	}

	// --- The contract. --------------------------------------------------------

	setScene(scene: Scene, place?: Place): void {
		this.at = scene;
		if (scene !== 'home') this.letters.rest();
		// A room has said whose walls it is in. A menu that does not say is where
		// the last one was.
		if (place !== undefined && scene !== 'battle' && !this.room) this.furnish(place);
		this.stale = true;
		if (scene !== 'battle') this.over = 0;
		this.seat();
	}
	setLayout(layout: StageLayout | null): void {
		this.layout = layout;
		this.seat();
	}
	setOptions(options: StageOptions): void {
		this.options = options;
		this.applyOptions();
	}

	openRoom(room: RoomInfo): void {
		this.clearRoom();
		this.room = room;
		this.foesLeft = room.foes.length;
		this.furnish(room.place);
		if (room.goal !== 'duel') {
			this.foesLeft += room.queue.length;
			if (room.foes.length) this.take(room.weapon);
			room.foes.slice(0, 3).forEach(({ key, phases, traits }, i) => {
				const elite = traits.includes('crowned');
				const foe = new Foe(key, this.seed++, i, 0, elite ? 0.55 : 0, !!this.weapon);
				const crown = elite ? this.makeCrown() : null;
				const guard = this.makeGuard();
				guard.visible = false;
				this.posts.push({ foe, home: new THREE.Vector3(), size: 8, front: 0, crown, first: foe.body, spots: [], aside: 0, phase: 0, phases, turning: null, strayed: 0, charge: -1, spent: 9, steam: 0, blast: 0, flying: [], down: false, met: false, knees: false, guard, shield: 0, ring: 0 });
				perches(foe.body);
				this.add(foe);
				foe.mesh.visible = false; // Not here yet.
				this.scene.add(guard);
				const post = this.posts[i]!;
				this.after(i * 0.13, () => post.foe === foe && this.enter(foe));
			});
			// A boss has more than one body. Cut now, while the page is covered, not
			// when the shell comes off.
			room.foes.slice(0, 1).forEach(({ key, phases }) => {
				for (let p = 1; p < phases; p++) perches(anatomy(key, 0, p));
			});
			// And so are the ones who come in after the first.
			for (const { key } of room.queue) perches(anatomy(key));
			if (room.kind === 'bomb') {
				this.bomb = new Bomb(this.sparks);
				this.bomb.group.visible = false;
				this.scene.add(this.bomb.group);
			}
			this.build();
		}
		this.seat();
	}
	closeRoom(): void {
		this.clearRoom();
		this.seat();
	}

	// Both are the time since the last call, not a clock: `seconds` stops with
	// the room, `page` never does.
	render(view: FrameView | null, alpha: number, seconds: number, page = seconds): void {
		// One NaN in here would sit in every spring for good.
		const real = seconds > 0 ? Math.min(0.1, seconds) : 0;
		this.front.render(page > 0 ? Math.min(0.1, page) : 0);
		const gap = this.gap();
		if (this.lost) return;
		const owed = this.backlog.look();
		if (this.at !== 'battle') {
			this.pace.rest(gap);
			// Behind a menu nobody counts the pictures, but a battery does.
			this.owed += real;
			if (this.turn++ & 1 && !this.stale && !(this.at === 'home' && this.letters.falling)) return;
			this.stale = false;
			const dt = this.owed;
			this.owed = 0;
			if (this.at === 'home') {
				shared.uTime.value = this.time += dt;
				this.renderer.info.reset();
				this.melt.render(this.renderer, dt, this.letters.pane());
				this.letters.render(this.renderer, dt);
				return;
			}
			this.live(null, 1, dt);
			this.gallery.draw(dt, this.pace.tier < 2 ? 4 : 1);
			this.picture();
			return;
		}
		if (real && !this.extras.steady) this.govern(gap, owed);
		if (!real && !this.stale) return;
		this.stale = false;
		const from = performance.now();
		this.live(view, alpha, real);
		this.picture();
		this.backlog.sent();
		this.work = performance.now() - from;
	}
	readonly strain = { owed: 0, took: 0, tier: 0 };
	private work = 0; // ms the last picture kept this thread busy.
	private owed = 0;

	event(event: CoreEvent): number {
		this.play(event);
		const stop = stopFor(event, this.foesLeft, this.strength());
		this.hold = Math.max(this.hold, stop / 1000);
		return stop;
	}

	flare(x: number, y: number, strength: number): void {
		const k = clamp(strength, 0.15, 1.5);
		this.front.flare(x, y, k);
		this.melt.drop(x, y, k);
		if (this.at === 'home') return;
		this.toWorld(x, y, V);
		this.sparks.burst(V.x, V.y, 1.5, 34 * k, 15, 0.4);
		this.light(V.x, V.y, 4, 110 * k, 7);
	}

	portrait(canvas: HTMLCanvasElement, who: Sitter | Exhibit): () => void {
		this.stale = true;
		return this.gallery.sit(canvas, who);
	}
	sign(from: Element, words: Lettering[]): () => void {
		this.stale = true;
		return this.letters.hang(from, words);
	}

	pour(): Promise<void> {
		return this.front.pour();
	}

	destroy(): void {
		const { canvas, renderer } = this;
		canvas.removeEventListener('webglcontextlost', this.contextLost);
		canvas.removeEventListener('webglcontextrestored', this.contextBack);
		window.removeEventListener('pointermove', this.pointer);
		window.removeEventListener('pointerdown', this.pointer);
		this.still?.removeEventListener('change', this.applyOptions);
		this.watcher.disconnect();
		this.clearRoom();
		this.front.destroy();
		this.gallery.dispose();
		for (const part of [this.well, this.rival, this.press, this.melt, this.letters, this.sparks, this.shards, this.flames, this.maul, this.hall, this.baker, this.understudy, this.post, this.mirror, this.guardShape]) part.dispose();
		lose(this.swatches);
		lose(this.backing);
		(this.spareGuard?.material as THREE.Material | undefined)?.dispose();
		this.noise.dispose();
		this.backlog.dispose();
		renderer.dispose();
		renderer.forceContextLoss();
		canvas.remove();
	}

	// --- What the room is fought with. ----------------------------------------

	private take(id: RoomInfo['weapon']): void {
		this.weapon = arm(id, this.sparks);
		if (!this.weapon) return;
		this.weapon.group.traverse((o) => o.layers.enable(1));
		this.scene.add(this.weapon.group);
		this.temper();
	}
	// For the card, while the page is still covered: the first hit is no time to
	// wait for a program.
	private build(): void {
		const { renderer, scene, weapon, posts } = this;
		if (!weapon || this.lost) return;
		renderer.setRenderTarget(this.post.scene);
		for (const o of [weapon.group, ...posts.map(({ foe }) => foe.mesh)]) renderer.compile(o, this.camera, scene);
		renderer.setRenderTarget(null);
	}
	private temper(): void {
		if (!this.weapon) return;
		this.weapon.calm = !!this.still?.matches;
		this.weapon.tier = this.pace.tier;
	}

	// --- Housekeeping. --------------------------------------------------------

	private strength(): number {
		return this.still?.matches ? 0 : this.options.shake;
	}
	private applyOptions = () => {
		this.flames.amount = clamp(this.options.particles) * (this.still?.matches ? 0.4 : 1) * (this.pace.tier >= 2 ? 0.5 : 1);
		this.sparks.amount = clamp(this.options.particles, 0.1, 1) * (this.still?.matches ? 0.4 : 1);
		this.front.plain = !!this.still?.matches;
		this.hall.calm = !!this.still?.matches;
		this.hall.thin(this.pace.tier);
		this.gallery.still = this.letters.still = !!this.still?.matches;
		this.temper();
		this.stale = true;
		if (this.strength() > 0) return;
		for (const s of [this.camX, this.camY, this.camZ, this.roll]) s.set(0);
		this.trauma = 0;
	};
	private pointer = (event: PointerEvent) => {
		this.melt.touch(event.clientX, event.clientY);
		this.letters.touch(event.clientX, event.clientY);
		this.gallery.touch(event.clientX, event.clientY);
	};
	private contextLost = (event: Event) => {
		event.preventDefault();
		this.lost = true;
		this.backlog.lose();
		this.extras.worn?.('lost');
	};
	private contextBack = () => {
		this.lost = false;
		this.extras.back?.();
		// What was baked on the card went with it.
		this.baker.dispose();
		this.baker = new Baker(this.renderer);
		this.scene.environment = this.baker.bake(this.hall.place);
		this.stale = true;
	};

	private resize = () => {
		const w = Math.max(1, this.host.clientWidth);
		const h = Math.max(1, this.host.clientHeight);
		if (w === this.w && h === this.h) return;
		this.w = w;
		this.h = h;
		this.scale();
		this.seat();
	};
	private scale(): void {
		const { w, h } = this;
		const { tier, lean } = this.pace;
		const own = Math.min(this.extras.ratio ?? RATIO, window.devicePixelRatio || 1);
		const ratio = tier >= 3 || lean ? Math.min(1, own) : own;
		this.renderer.setPixelRatio(ratio);
		this.renderer.setSize(w, h, false);
		this.post.size(Math.round(w * ratio), Math.round(h * ratio), tier >= 1 || lean ? 4 : 2);
		this.mirror.setSize(Math.max(2, Math.round((w * ratio) / 3)), Math.max(2, Math.round((h * ratio) / 3)));
		this.hall.floorUniforms.uMirrorOn.value = tier < 3 ? 1 : 0;
		this.front.resize(w, h, Math.min(ratio, 1));
		this.melt.size(w, h);
		this.letters.size(w, h, ratio);
		this.stale = true;
	}

	// Between the last picture and this one, by the screen's clock: by any other
	// the work done before a picture would count as the picture being late.
	private gap(): number {
		const now = Number(document.timeline?.currentTime ?? performance.now());
		const gap = now - this.stamp;
		this.stamp = now;
		return gap;
	}
	private govern(gap: number, owed: number): void {
		const said = this.pace.feel(gap, this.work);
		const cut = this.pace.drag(gap, owed);
		this.strain.owed = owed;
		this.strain.took = this.backlog.took;
		this.strain.tier = this.pace.tier + (this.pace.lean ? 0.5 : 0);
		if (said === 'worn') this.extras.worn?.('slow');
		if (cut || said === 'changed') {
			this.scale();
			this.applyOptions();
		}
	}

	// The place in the room that is seen at `x` on the page, for a thing `z`
	// nearer than the page.
	private behind(x: number, z: number): number {
		return this.mid.x + (x - this.mid.x) * ((this.D - z) / this.D);
	}
	// Where the board and what belongs to it ends, in cells.
	private edge(share = 1): number {
		const { board, next } = this.layout!;
		return ((next ? next.x + next.w * share : board.x + board.w) - board.x - board.w / 2) / this.cell;
	}

	// A pack stands between the combo count, under the next pieces, and the end
	// of the page. Where each of them stands depends on which is aimed at: the
	// one in front is nearer and bigger, and the others get out from behind it.
	private pen(depth: number): void {
		const { posts } = this;
		const end = posts.length - 1;
		const near = depth + NEAR;
		const far = depth - FAR;
		const left = this.edge() + 0.3;
		const right = this.mid.x + this.view.x / 2 - 0.3;
		const half = ({ foe: { body }, size }: Post3, front: boolean) => (body.width * size * (front ? 1.12 : 0.88) * 0.54) / Math.max(body.height, body.width * 0.93);
		const a = posts[0]!;
		const b = posts[end]!;
		for (let tries = 0; ; tries++) {
			let tight = false;
			for (const post of posts) post.spots = [];
			for (let aim = 0; aim <= end; aim++) {
				const from = Math.max(a.home.x - (aim ? 2.4 : 0.7), this.behind(left, aim ? far : near) + half(a, !aim));
				const to = Math.min(b.home.x + (aim < end ? 1 : -0.7), this.behind(right, aim < end ? far : near) - half(b, aim === end));
				tight ||= to - from < b.size * 0.5 * end;
				posts.forEach((post, i) => {
					let k = i / end;
					if (i && i < end) k += Math.sign(i - aim) * 0.14;
					post.spots.push(mix(from, to, k));
				});
			}
			if (!tight || tries > 11) return;
			for (const post of posts) post.size *= 0.95;
		}
	}
	private add(foe: Foe): void {
		foe.mesh.layers.enable(1);
		foe.wall = (z, into = 0) => (this.wide && this.layout ? this.behind(this.edge(1 - into) + (into ? 0 : 0.3), z) : -1e3);
		foe.onThud = (at, force) => {
			this.sparks.burst(at.x, foe.home.y + 0.1, at.z, 5, 7 * force, 0.5, 0.75);
			this.sparks.dust(at.x, foe.home.y, at.z, 2, 3, 0.9, 0.6);
		};
		this.scene.add(foe.mesh);
	}
	private remove(foe: Foe): void {
		this.shards.drop(foe);
		this.weapon?.letGo(foe);
		foe.mesh.removeFromParent();
		foe.dispose();
	}
	private makeCrown(): Crown {
		const crown = new Crown(this.seed);
		crown.mesh.visible = false;
		crown.mesh.layers.enable(1);
		crown.onRing = (at, force) => {
			this.sparks.burst(at.x, at.y + 0.1, at.z, 12, 12 * force, 0.7, 1);
			this.sparks.dust(at.x, at.y, at.z, 3, 4, 0.8, 0.6);
		};
		this.scene.add(crown.mesh);
		return crown;
	}
	private lay(crown: Crown | null | undefined): void {
		crown?.mesh.removeFromParent();
		crown?.dispose();
	}
	private makeGuard(): THREE.Mesh {
		const guard = new THREE.Mesh(this.guardShape, new THREE.ShaderMaterial({
			vertexShader: 'varying vec3 vN, vE; varying vec2 vP; void main() { vP = position.xy; vN = normalMatrix * normal; vec4 e = modelViewMatrix * vec4(position, 1.); vE = -e.xyz; gl_Position = projectionMatrix * e; }',
			fragmentShader: GUARD_FRAG, uniforms: { uTime: shared.uTime, uShow: { value: 0 }, uHit: { value: 0 } }, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
		}));
		guard.renderOrder = 3;
		return guard;
	}

	// Another place: its walls, its air, and what its metal reflects. The old one
	// is let go of whole, once the new one stands.
	private furnish(place: Place): void {
		const old = this.hall as Walls | undefined;
		if (old?.place === place) return;
		const { scene, sparks } = this;
		this.hall = place === 1 ? new Yard(sparks) : place === 2 ? new Foundry(sparks) : place === 3 ? new Core(sparks) : new Hall(0, sparks);
		this.hall.floorUniforms.uMirror.value = this.mirror.texture;
		this.hall.floorUniforms.uMirrorOn.value = this.pace.tier < 3 ? 1 : 0;
		this.hall.calm = !!this.still?.matches;
		this.hall.thin(this.pace.tier);
		if (old) {
			old.group.removeFromParent();
			old.near.removeFromParent();
			old.dispose();
		}
		scene.add(this.hall.group, this.hall.near);
		scene.environment = this.baker.bake(place);
		breathe(place);
		const { key, rim, rimFrom, shade } = MOODS[place];
		this.key.color.set(key);
		this.rim.color.set(rim);
		this.rim.position.set(...rimFrom);
		this.post.u.uShade.value.set(...shade);
		this.backing.visible = place !== 0;
		this.bolt = shared.uBolt.value = 0;
		this.stale = true;
	}

	private clearRoom(): void {
		for (const { foe, guard, crown } of this.posts) {
			this.remove(foe);
			this.lay(crown);
			guard.removeFromParent();
			(guard.material as THREE.Material).dispose();
		}
		for (const { foe, crown } of this.husks) {
			this.remove(foe);
			this.lay(crown);
		}
		this.bomb?.group.removeFromParent();
		this.bomb?.dispose();
		this.bomb = null;
		this.weapon?.group.removeFromParent();
		this.weapon?.dispose();
		this.weapon = null;
		this.wave = 0;
		this.clock.left = -1;
		this.posts = [];
		this.husks = [];
		this.room = null;
		this.queue = [];
		this.well.reset();
		this.rival.reset();
		this.press.reset();
		this.sparks.clear();
		this.shards.clear();
		this.flames.clear();
		this.maul.clear();
		for (const jet of [this.jet, ...this.wings]) jet.stop();
		for (const s of [this.camX, this.camY, this.camZ, this.roll, this.over2]) s.set(0);
		this.trauma = this.hold = this.slow = this.over = this.flood = this.dark = this.dead = this.alarm = this.alarmLeft = this.flashPower = 0;
		this.alarmFoe = -1;
		this.clearedAge = this.ringAge = 9;
		this.target = 0;
		this.stale = true;
	}

	// --- Where everything stands. -----------------------------------------------

	private seat(): void {
		const { w, h, layout, at, room } = this;
		const wide = (this.wide = w > h * 1.05);
		const plain = Math.min((h * 0.8) / 20, (w * (wide ? 0.34 : 0.66)) / 10);
		const board = layout?.board ?? { x: w * (wide ? 0.31 : 0.5) - plain * 5, y: h * 0.92 - plain * 20, w: plain * 10, h: plain * 20 };
		const cell = (this.cell = board.w / W);
		this.stale = true;
		this.view.set(w / cell, h / cell);
		this.D = this.view.y / 2 / Math.tan((FOV * Math.PI) / 360);
		// Board bottom-centre is the origin; one cell is one unit; z = 0 is the page.
		this.mid.set((w / 2 - board.x - board.w / 2) / cell, (board.y + board.h - h / 2) / cell);
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
		const box = (v: number, size: number) => (v / size) * 2 - 1;
		for (const [seen, r] of [[shared.uBoard, layout?.board], [shared.uNext, layout?.next], [shared.uHold, layout?.hold]] as const) {
			if (r) seen.value.set(box(r.x, w), -box(r.y + r.h, h), box(r.x + r.w, w), -box(r.y, h));
			else seen.value.set(-9, -9, -9, -9);
		}

		const floor = shared.uFloor.value;
		const battle = at === 'battle' && !!layout;
		this.well.group.visible = battle;
		if (layout) this.well.fit(board, layout.hold, layout.next);

		const depth = wide ? -2 : -2.4;
		const deep = (this.D - depth) / this.D;
		const foes = layout?.foes ?? [];
		const mid = (r: Rect) => (r.x + r.w / 2 - w / 2) / cell;
		this.ledge = 21;
		const first = foes[0];
		if (!wide && first && this.posts.length) this.ledge = this.mid.y + ((h / 2 - first.y - first.h) / cell) * deep;
		this.foot = wide ? floor : this.ledge;
		this.reach = wide ? 11 : 6;
		this.middle.set(this.mid.x + (wide ? this.view.x * 0.24 : 0), this.foot, depth);

		this.posts.forEach((post, i) => {
			const rect = foes[i];
			if (!rect) return;
			post.home.set(this.mid.x + mid(rect) * deep, this.foot, depth);
			post.size = (Math.min(rect.w, rect.h) / cell) * deep * (post.foe.id === 'vault' ? 0.82 : 1);
			if (!i) this.middle.setX(post.home.x);
			this.reach = Math.max(4, post.size);
		});
		for (const post of this.posts) post.spots = [];
		if (this.posts.length > 1) {
			// Drawn flat they may stand in front of one another; cast, the one in
			// the middle would be gone behind the one being aimed at.
			const middle = this.posts.reduce((sum, { home }) => sum + home.x, 0) / this.posts.length;
			if (wide) {
				for (const post of this.posts) {
					post.home.x = middle + (post.home.x - middle) * 1.16;
					post.size *= 0.95;
				}
				if (layout) this.pen(depth);
			}
			this.middle.setX(this.posts.reduce((sum, { home }) => sum + home.x, 0) / this.posts.length);
			this.reach *= 1.6;
		}

		const duel = layout?.duel;
		this.rival.group.visible = battle && !!duel;
		if (duel) {
			const k = duel.w / W / cell;
			this.rival.group.scale.setScalar(k);
			this.rival.home.set((duel.x + duel.w / 2 - board.x - board.w / 2) / cell, (board.y + board.h - duel.y - duel.h) / cell, 0);
			this.rival.fit(duel, null, null);
			this.middle.setX(this.rival.home.x);
			this.reach = 20 * k;
		}

		// Nobody there: the press has the floor to itself.
		const alone = battle && !!room && !room.foes.length;
		this.press.group.visible = alone;
		if (alone) {
			const right = layout?.next ? layout.next.x + layout.next.w : board.x + board.w;
			const free = wide ? (w - right) / cell : this.view.x;
			const tall = wide ? 12.5 : (this.mid.y + this.view.y / 2 - this.ledge) * 1.2;
			const k = Math.min((free * 0.8) / this.press.width, tall / this.press.height) * deep;
			const x = wide ? this.mid.x + ((right + w) / 2 - w / 2) / cell : this.view.x / 2 - (this.press.width * k) / 2 - 0.5;
			this.press.group.position.set(x * deep, this.foot, depth - 0.6);
			this.press.group.scale.setScalar(k);
			this.middle.setX(x * deep);
			this.reach = this.press.height * k;
		}

		this.place(0);
		const { hall } = this;
		hall.plan({ wide, ledge: !wide && battle, foeX: this.middle.x, foeY: this.foot + this.reach * 0.45, foeSize: this.reach, foeFloor: this.foot, camY: this.mid.y, camD: this.D, halfW: this.view.x / 2, camX: this.mid.x });
		this.sparks.bounce.value = wide ? floor : -40;
		this.sparks.area(this.mid.x, this.view.x * 0.7, floor, this.mid.y + this.view.y * 0.6);
		const spread = wide ? 23 : 17;
		const cam = this.key.shadow.camera;
		cam.left = -spread;
		cam.right = spread;
		cam.top = 18;
		cam.bottom = -18;
		cam.near = 5;
		cam.far = 90;
		cam.updateProjectionMatrix();
		const cx = wide ? this.middle.x * 0.5 : 0;
		const cy = wide ? 9 : 14;
		this.key.position.set(cx - 11, cy + 30, 24);
		this.key.target.position.set(cx, cy, -2);
	}

	// A foe stands where the page keeps room for it. In a pack the one being
	// aimed at comes forward and the others give it room.
	private place(dt: number): void {
		const many = this.posts.length > 1;
		this.posts.forEach((post, i) => {
			const { foe, home, size, first } = post;
			const want = many && i === this.target && !post.down ? 1 : 0;
			post.front = dt ? chase(post.front, want, 7, dt) : post.front;
			const spot = this.wide ? post.spots[this.target] : undefined;
			const room = spot === undefined ? 0 : spot - home.x;
			post.aside = dt ? chase(post.aside, room, 7, dt) : post.aside;
			const { width, height } = foe.body;
			// What it grew sticks out of the place it was given rather than making
			// all of it smaller: a foe that turns is never less than it was.
			const flat = this.wide ? 0.93 : 1;
			const own = Math.max(height, width * flat);
			const s = size / Math.max(own / 1.17, Math.min(own, Math.max(first.height, first.width * flat)));
			const k = many ? mix(0.88, 1.12, post.front) : 1;
			foe.place(V.copy(home).setX(home.x + post.aside).setZ(home.z + (many ? mix(this.wide ? -FAR : -2.2, NEAR, post.front) : 0)), s * k, U.set(0, H / 2, 0));
		});
	}
	private toWorld(x: number, y: number, out: THREE.Vector3): THREE.Vector3 {
		return out.set(this.mid.x + (x - this.w / 2) / this.cell, this.mid.y - (y - this.h / 2) / this.cell, 0);
	}

	// --- What moves the room. ----------------------------------------------------

	// Runs in the room's own real time, which a held breath does not stop.
	private after(seconds: number, run: () => void): void {
		this.queue.push({ left: seconds, run });
	}
	private shake(force: number): void {
		this.trauma = Math.min(1, this.trauma + force * this.strength());
	}
	private push(x: number, y: number, z: number, turn = 0): void {
		const k = this.strength();
		this.camX.v += x * k;
		this.camY.v += y * k;
		this.camZ.v += z * k;
		this.roll.v += turn * k;
	}
	private kick(x: number, y: number, z = 0, twist = 0, tip = 0, yaw = 0): void {
		const k = this.strength();
		if (k) this.well.kick(x * k, y * k, z * k, twist * k, tip * k, yaw * k);
	}
	private light(x: number, y: number, z: number, power: number, fade: number, colour = '#ffd9a0'): void {
		if (power < this.flashPower) return;
		this.flash.color.set(colour);
		this.flash.position.set(x, y, z);
		this.flashPower = power;
		this.flashFade = fade;
	}
	private ring(x: number, y: number, force: number): void {
		this.ringFrom.set(x, y);
		this.ringAge = 0;
		this.ringForce = force * this.strength();
	}
	private blaze(k: number): void {
		this.flood = Math.max(this.flood, this.still?.matches ? k * 0.25 : k);
	}

	private enter(foe: Foe): void {
		if (foe.state === 'dead') return;
		foe.mesh.visible = true;
		foe.enter();
		foe.onLand = () => {
			const { x, y, z } = foe.home;
			this.shake(0.5);
			this.push(0, -9, 0);
			this.sparks.dust(x, y, z + 2, 16, 13, 2, 1);
			this.sparks.burst(x, y + 0.3, z + 2.5, 40, 17, 0.5);
			this.light(x, y + 2, z + 5, 220, 5);
			this.kick(0, -3);
			this.hall.blow(1);
			this.ring(x, y + 1, 0.014);
		};
	}

	// --- What happened. -----------------------------------------------------------

	private play(event: CoreEvent): void {
		const { well, sparks, posts } = this;
		// The state behind an event counts even while there is nowhere to draw.
		if (event.t === 'lock') well.model.lock(event.form, event.cells);
		else if (event.t === 'clear') well.model.clear(event.rows);
		else if (event.t === 'rise') well.model.rise(event.rows);
		else if (event.t === 'swept') well.model.sweep(event.rows);
		else if (event.t === 'down' && !posts[event.foe]?.down) this.foesLeft = Math.max(0, this.foesLeft - 1);
		if (!this.layout) return;
		switch (event.t) {
			case 'lock':
				return this.lock(event.cells, event.hard);
			case 'clear':
				return this.clear(event);
			case 'damage':
				return this.throwDamage(event);
			case 'windup':
				if (event.intent !== 'smash') return;
				this.alarmLeft = event.frames / 50;
				this.alarmFoe = event.foe;
				return;
			case 'act':
				return this.act(event.foe, event.intent);
			case 'broken': {
				const post = posts[event.foe];
				if (event.foe === this.alarmFoe) this.alarmLeft = 0;
				if (!post) return;
				this.settle(post);
				const { foe, home } = post;
				if (post.down) return;
				foe.shatter(event.frames / 50);
				foe.middle(V);
				const { x, y, z } = V;
				// Something in it snaps: white, a ring in the air, iron on the floor.
				this.freeze(0.05, 0.42);
				this.shake(0.85);
				this.push(this.wide ? 16 : 0, this.wide ? -4 : 14, 26, -0.16);
				this.blaze(0.42);
				sparks.burst(x, y, z + 3, 190, 38, 0.25);
				sparks.burst(x, y, z + 3, 40, 52, 0.1, 1, 0.1);
				this.spall(foe, 16, 24, 1.5);
				sparks.dust(home.x, home.y, home.z + 2, 12, 10, 2, 0.8);
				this.light(x, y, z + 5, 900, 5);
				this.ring(x, y, 0.024);
				this.hall.blow(2);
				this.after(0.34, () => {
					if (post.foe !== foe || foe.state !== 'stun') return;
					// Its knees.
					sparks.dust(home.x, home.y, home.z + 2.5, 14, 14, 2.2, 1);
					sparks.burst(home.x, home.y + 0.3, home.z + 2.5, 26, 13, 0.5);
					this.push(0, -7, 0);
					this.shake(0.3);
				});
				return;
			}
			case 'phase':
				return this.crack(event.foe, event.phase);
			case 'shatter': {
				const post = posts[event.foe];
				if (!post || post.down || post.spent < SENT) return;
				// It goes off when the blow that tells of it lands, and by itself if
				// none is on its way.
				post.charge = Math.max(0.12, ...post.flying.map((one) => one.left + 0.03));
				post.foe.swell(post.charge + 0.1);
				return;
			}
			case 'countered':
				return this.parried(event.foe, event.rows);
			case 'proc':
				if (event.what !== 'damage') return;
				if (event.card === 'heavy_hand') return this.hammer(event.foe);
				if (event.card === 'deep_bank') return this.eruption();
				return;
			case 'down':
				return this.fell(event.foe);
			case 'next':
				return this.follower(event.foe, event.at);
			case 'boom':
				return this.boom();
			case 'cancel':
				for (let i = 0; i < Math.min(10, event.rows); i++) {
					const y = Math.max(0, well.gauge - i - 0.5);
					sparks.jetOut(-W / 2 - 0.3, y, 1.4, -14, 5, 6, 8, 5);
				}
				this.kick(-4, 0, 0, 0, 0, 0.12);
				return;
			case 'incoming': {
				const post = posts[this.target] ?? posts[0];
				if (post) post.foe.mouthAt(V);
				else if (this.rival.group.visible) V.copy(this.rival.group.position).setY(this.rival.group.position.y + 6);
				else V.set(-W / 2 - 3, H + 4, 2);
				const n = Math.min(8, Math.max(1, event.rows));
				// Thrown back by a foe that is shut: they leave it as the blow gets there.
				const wait = post && post.foe.ails.counter === 1 ? Math.max(0, ...post.flying.map((one) => one.left)) : 0;
				const from = V.clone();
				// The ones a parry sent back have been seen leaving.
				if (this.sent > 0.08) this.after(wait, () => {
					for (let i = 0; i < n; i++) this.shards.lob(from, U.set(-W / 2 - 0.3, Math.min(H, well.gauge + i + 0.5), 1.3), FLIGHT - 0.04 + i * 0.03, 0.55, true);
				});
				this.sent = 0;
				well.await(wait + FLIGHT);
				return;
			}
			case 'rise': {
				const k = Math.min(1, 0.45 + event.rows * 0.12);
				well.drain(event.rows);
				this.kick(0, 11 * k, 0, 0, -0.2);
				this.push(0, 5 * k, 0);
				this.shake(0.2 * k);
				for (const s of [-1, 1]) sparks.jetOut(s * (W / 2 + 0.4), 0.4, 1.2, s * 9, 6, 6, 12 * k, 4);
				for (const { foe } of posts) foe.startle(0.35, V.set(0, 0, 0));
				return;
			}
			case 'swept':
				// Rubble shot out from under the stack, which drops onto the floor.
				for (let i = 0; i < 12; i++) sparks.jetOut((i / 11 - 0.5) * W, 0.4, 1.2, (i / 11 - 0.5) * 34, 6, 6, 5, 3);
				this.kick(0, -3, 0);
				return;
			case 'overdrive':
				this.over = event.on ? 1 : 0;
				if (!event.on) {
					// The fire goes out: ash off the floor, the last embers up the well.
					sparks.dust(0, 0.2, 1.4, 8, 9, 1.6, 0.7);
					for (const s of [-1, 1]) sparks.jetOut(s * (W / 2 + 0.6), 2, 1.4, s * 2, 16, 4, 14, 5, 0.7);
					return;
				}
				this.blaze(0.5);
				this.push(0, 0, 30);
				this.shake(0.45);
				this.hall.blow(1.8);
				sparks.blow(0, 30, 10);
				for (const s of [-1, 1]) sparks.jetOut(s * (W / 2 + 0.6), 0, 1.4, s * 5, 40, 5, 50, 6, 1);
				this.ring(this.middle.x, this.middle.y + this.reach * 0.4, 0.024);
				for (const { foe } of posts) foe.scorch(1.2, 0.35);
				return;
			case 'effect':
				if (!event.on) sparks.jetOut(0, H, 1.6, 0, 7, 4, 12, 8, 0.7);
				return;
			case 'tool':
				return this.tool(event.id, event.ok);
			case 'device':
				return this.device(event.foe);
			case 'round':
			case 'end':
				this.bomb?.snuff();
				// A vault nobody got to the bottom of: it shuts, and that was that.
				if (this.room?.kind === 'vault' && posts[0] && !posts[0].down) return this.close(posts[0]);
				if (!event.won) {
					this.push(0, -12, -14);
					for (const { foe } of posts) foe.startle(0.6, V.set(0, 10, 0));
					return;
				}
				for (const s of [-1, 1]) sparks.jetOut(s * (W / 2 + 0.7), 0, 1.4, s * 4, 38, 5, 60, 6, 1);
				return;
			default:
				return;
		}
	}

	private lock(cells: number[], hard: boolean): void {
		let low = 99;
		let x = 0;
		for (let i = 0; i + 1 < cells.length; i += 2) {
			low = Math.min(low, HEIGHT - 1 - cells[i + 1]!);
			x += (cells[i]! - W / 2 + 0.5) / 4;
		}
		if (low > HEIGHT) return;
		const k = hard ? 1 : 0.3;
		this.kick(0, -5.4 * k, 0, -x * 0.07 * k, 0.12 * k);
		this.push(0, -2.4 * k, -4 * k);
		this.shake(0.12 * k);
		this.light(x, low + 1.5, 4.5, 130 * k, 11);
		for (let i = 0; i + 1 < cells.length; i += 2) {
			if (HEIGHT - 1 - cells[i + 1]! !== low) continue;
			this.sparks.jetOut(cells[i]! - W / 2 + 0.5, low + 0.1, 0.35, 0, 7 * k, 5, 7 * k, 7);
		}
		if (hard) {
			for (let y = low + 1; y < this.well.pieceAt.y; y += 0.7) this.sparks.jetOut(x + this.dice.jit(1.1), y, 0.2, 0, -5, 0, 2, 0.7, 0.7);
			this.sparks.blow(0, 3);
			this.press.jolt(0.8);
		}
		for (const { foe } of this.posts) foe.startle(hard ? 0.85 : 0.22, V.set(x, low, 0));
	}

	private clear(event: Extract<CoreEvent, { t: 'clear' }>): void {
		const { sparks, well } = this;
		const n = event.rows.length;
		if (!n) return;
		const quad = event.lines >= 4;
		const loud = quad || event.perfect || event.spin === 2;
		this.cleared = event.rows.map((row) => HEIGHT - 1 - row);
		this.dealt = event;
		this.clearedAge = 0;
		const mid = this.cleared.reduce((sum, y) => sum + y, 0) / n + 0.5;
		well.burn(event.rows, event.cells);
		this.kick(0, loud ? 8 : 3, 0, 0, quad ? -0.5 : -0.2);
		this.after(0.15, () => this.kick(0, -5 - n, 0));
		this.push(0, 0, -6 - n * 4);
		this.shake(0.1 + n * 0.08);
		this.light(0, mid, 6, 90 + n * 50, 7);
		sparks.blow(this.middle.x > 5 ? 12 : 0, this.middle.x > 5 ? 2 : 12);
		for (const y of this.cleared) {
			for (const s of [-1, 1]) sparks.jetOut(s * (W / 2 + 0.1), y + 0.5, 0.9, s * 20, 6, 7, 10 + n * 2, 6);
			for (let i = 0; i < 2; i++) this.shards.launch(this.dice.jit(4.5), y + 0.5, 0.4, 14, null, 0, 0.7);
		}
		for (const { foe } of this.posts) if (n > 1) foe.scorch(0.4 + n * 0.12, quad ? 0.36 : 0.2);
		this.press.strike(Math.min(4, n));
		if (event.spin) {
			const { x, y } = well.pieceAt;
			for (let i = 0; i < 26 * event.spin; i++) {
				const a = this.dice.span(0, 6.283);
				// Thrown sideways off a wheel, not outwards from a point.
				sparks.jetOut(x + Math.cos(a) * 1.6, y + Math.sin(a) * 1.6, 1, Math.cos(a + 1.25) * 26, Math.sin(a + 1.25) * 26, 4, 1, 2);
			}
			this.kick(0, 0, 0, event.spin * 0.7);
			this.push(0, 0, 0, event.spin * 0.12);
		}
		if (quad) {
			this.jet.fire(27);
			for (const wing of this.wings) wing.fire(this.wide ? 26 : 22);
			this.blaze(0.62);
			this.push(0, 0, 52);
			this.shake(0.5);
			this.hall.blow(2.6);
			this.ring(0, 3, 0.012);
			sparks.blow(0, 26, 8);
		}
		if (event.perfect) {
			this.blaze(0.8);
			for (const wing of this.wings) wing.fire(28);
			for (let i = 0; i < 9; i++) sparks.jetOut((i - 4) * 1.6, 0, 1.6, this.dice.jit(6), 44, 6, 16, 6, 1);
			this.ring(0, H / 2, 0.03);
			this.hall.blow(3);
		}
	}

	private throwDamage(event: Damage): void {
		const post = this.posts[event.foe];
		// Told of before the one it is for has come in.
		if (post?.down && event.from === 'carry') this.after(0, () => !post.down && this.throwDamage(event));
		if (!post || post.down) return;
		const eta = TRAVEL[event.tier] / 1000;
		post.flying.push({ left: eta, event });
		// Fire, cracks and cards do their work over there: nothing leaves the board.
		if (event.from === 'shatter' && post.spent > SENT) {
			post.charge = eta + 0.03;
			post.foe.swell(eta + 0.1);
		}
		if (event.from === 'burn' || event.from === 'shatter' || event.from === 'card') return;
		if (event.from === 'carry') {
			// It never got to land. It comes up off the floor at whoever is next.
			for (let i = Math.ceil(16 * this.sparks.amount); i--; ) this.shards.launch(post.home.x + this.dice.jit(post.size * 0.4), post.home.y + 0.6, post.home.z + 2, 9, post.foe, eta + this.dice.span(0, 0.08), 0.8);
			return;
		}
		const fresh = event.from === 'clear' && this.clearedAge < 0.4 && this.cleared.length;
		if (this.weapon && event.from === 'clear') return this.wield(this.weapon, post, event, eta, !!fresh);
		const n = Math.max(3, Math.round([5, 13, 26, 44][event.tier]! * this.sparks.amount));
		for (let i = 0; i < n; i++) {
			const late = i ? this.dice.span(-0.02, 0.12) : 0;
			if (event.from === 'opening') this.shards.launch(post.home.x + this.dice.jit(4), this.mid.y + this.view.y / 2 + 2, 3, 3, post.foe, eta + late);
			else {
				const y = fresh ? this.cleared[i % this.cleared.length]! + 0.5 : this.dice.span(1, 9);
				// From the side it leaves by, so that it does not cross the board.
				const x = this.wide && this.middle.x > 0 ? this.dice.span(1, 5) : this.dice.jit(4.8);
				this.shards.launch(x, y, 0.6, 11 + event.tier * 3, post.foe, eta + late, 0.85);
			}
		}
	}

	// Out of the end of the row that went, on the side the foe is on, and clear
	// of everything that is being read.
	private wield(weapon: Weapon, { foe, size }: Post3, event: Damage, eta: number, fresh: boolean): void {
		const { board, next } = this.layout!;
		const row = fresh ? this.cleared.reduce((sum, y) => sum + y, 0) / this.cleared.length + 0.5 : this.dice.span(1, 5);
		const from = new THREE.Vector3(W / 2 + 0.3, row, 0.8);
		let gate: THREE.Vector3 | null = null;
		if (this.wide) {
			// Under the next pieces, not over them.
			const under = next ? (board.y + board.h - next.y - next.h) / this.cell - 1 : H;
			if (under > 1) from.y = Math.min(row, under);
		} else {
			from.set(W / 2 + 0.55, Math.min(row, H - 4), 1.4);
			gate = new THREE.Vector3(W / 2 + 0.55, H + 2.4, 1.2);
		}
		const { spin, combo } = fresh ? this.dealt : { spin: 0, combo: 0 };
		weapon.send({ event, foe, tier: event.tier, spin, combo, from, gate, size, eta });
		this.sparks.jetOut(from.x, from.y, from.z, this.wide ? 18 : 0, this.wide ? 4 : 22, 5, 10 + event.tier * 6, 6);
	}

	private strike(post: Post3, event: Damage): void {
		const { foe } = post;
		if (post.down) return;
		if (event.from === 'burn') {
			// Small and every second: a lick of flame and nothing more.
			foe.setHp(clamp(event.hp / Math.max(1, this.seen?.int('foeMaxHp', event.foe) ?? 1)));
			foe.spot(this.dice, T);
			T.applyMatrix4(foe.boneMatrix(foe.body.core));
			for (let i = Math.ceil(4 * this.sparks.amount); i--; ) this.sparks.waft(T.x + this.dice.jit(1.5), T.y + this.dice.jit(1), T.z + 1, 10, 0.95, 0.07);
			return;
		}
		if (event.from === 'shatter' && post.charge >= 0) this.goOff(post);
		const bone = foe.spot(this.dice, T);
		T.applyMatrix4(foe.boneMatrix(bone));
		const flight = this.weapon?.land(event, event.amount <= 0);
		if (flight) T.copy(flight.to);
		const { tier } = event;
		if (event.guarded > 0) {
			post.ring = 1;
			this.sparks.jetOut(T.x, T.y, T.z + 1, -10, 10, 8, 26, 12);
		}
		if (event.amount <= 0) {
			foe.startle(0.3, V.copy(T));
			return;
		}
		const power = [0.38, 0.7, 0.95, 1.4][tier]! * (event.weak ? 1.2 : 1);
		const way = flight ? this.weapon!.pull(flight) : undefined;
		foe.hit(T, power, way);
		foe.setHp(clamp(event.hp / Math.max(1, this.seen?.int('foeMaxHp', event.foe) ?? 1)));
		if (event.from === 'shatter') return;
		this.sparks.burst(T.x, T.y, T.z + 1, 20 + tier * 18, 17 + tier * 6, 0.35);
		this.light(T.x, T.y, T.z + 4, 150 + tier * 130, 5.5);
		this.shake(0.1 + tier * 0.15);
		if (this.room?.weapon === 'torch' && way) post.blast = Math.max(post.blast, 0.35 + tier * 0.15);
		if (way) this.push(way.x * 6 * power, way.y * 6 * power, -9 * power);
		else this.push(this.wide ? 6 * power : 0, this.wide ? 0 : 6 * power, -9 * power);
		if (tier) this.ring(T.x, T.y, 0.005 + tier * 0.004);
		this.hall.blow(0.4 * power);
	}
	// Whatever is still in the air lands now: what it did is about to be seen.
	private settle(post: Post3): void {
		for (const { event } of post.flying.splice(0)) this.strike(post, event);
	}

	private fell(index: number): void {
		const post = this.posts[index];
		if (index === this.alarmFoe) this.alarmLeft = 0;
		if (!post || post.down) return;
		this.settle(post);
		const last = this.foesLeft === 0;
		const { foe, home } = post;
		post.down = true;
		post.turning = null;
		post.charge = -1;
		foe.setHp(0);
		foe.die();
		this.shards.letGo(foe);
		this.weapon?.letGo(foe);
		if (foe.id === 'vault') this.spill(foe);
		if (last && this.strength() > 0) this.slow = 0.5;
		this.shake(last ? 0.9 : 0.5);
		this.blaze(last ? 0.5 : 0.25);
		foe.middle(V);
		this.light(V.x, V.y, V.z + 5, last ? 860 : 480, 3.5);
		for (let i = 0; i < (last ? 5 : 3); i++) this.sparks.burst(V.x + this.dice.jit(3), V.y + this.dice.jit(3), V.z + 2, 66, 34, 0.35);
		this.sparks.dust(V.x, home.y, V.z, 18, 12, 2.4, 1);
		this.ring(V.x, V.y, 0.018);
		this.push(0, 0, last ? 28 : 12);
		this.hall.blow(2.2);
	}

	// The next of a rush, into the place of the one that fell.
	private follower(index: number, at: number, seen = true): void {
		const post = this.posts[index];
		const next = this.room?.queue[at - 1];
		if (!post || !next) return;
		this.wave = at;
		const old = post.foe;
		const foe = new Foe(next.key, this.seed++, index, 0, 0, !!this.weapon);
		if (seen) this.husks.push({ foe: old, age: 1.35, crown: post.crown });
		else {
			this.remove(old);
			this.lay(post.crown);
		}
		Object.assign(post, { foe, crown: null, first: foe.body, phase: 0, phases: next.phases, turning: null, strayed: 0, charge: -1, spent: 9, blast: 0, down: false, knees: false, shield: 0, ring: 0 });
		this.add(foe);
		this.place(0);
		if (!seen) return foe.stand();
		this.enter(foe);
		const land = foe.onLand;
		foe.onLand = () => {
			land?.();
			// Whatever is left of the last one is blown out from under it.
			for (const husk of this.husks) husk.foe.sweep(24);
			this.sparks.dust(foe.home.x, foe.home.y, foe.home.z + 2, 10, 18, 2, 1);
		};
	}

	// --- The things that are not foes. ---

	private boom(): void {
		const { bomb, sparks } = this;
		const post = this.posts[0];
		if (!bomb || !post) return;
		const { x, y, z } = bomb.at;
		const calm = !!this.still?.matches;
		bomb.burst();
		this.freeze(0.07, 0.2);
		this.blaze(0.7);
		sparks.burst(x, y, z + 1, 260, 46, 0.35);
		sparks.burst(x, y, z + 1, 80, 62, 0.2, 1, 0.13);
		sparks.dust(x, post.home.y, z, 22, 22, 2.8, 1);
		for (let i = 0; i < 8; i++) sparks.steam(x + this.dice.jit(2), y + this.dice.span(0, 4), z, this.dice.jit(12), 10, 2, 2.6);
		this.light(x, y + 1, z + 5, calm ? 500 : 1500, 4.5);
		this.ring(x, y, 0.042);
		this.shake(1);
		this.push(this.wide ? -20 : 0, this.wide ? 6 : -20, 30, 0.2);
		this.hall.blow(3.4);
		for (let i = Math.ceil(22 * sparks.amount); i--; ) this.shards.spall(V.set(x, y, z), 34, post.foe.wall && ((d: number) => post.foe.wall!(d)), 1.3);
		// Nobody is as surprised as the one who was holding it.
		if (!post.down) {
			post.foe.hit(V.set(x, y, z), 1.3);
			post.foe.scorch(1, 0.3);
			post.blast = 0.8;
		}
		// The wave gets to the well a moment after, and gets under it.
		this.after(0.1, () => {
			this.kick(this.wide ? -24 : 3, this.wide ? 6 : -22, -9, this.wide ? 1 : -0.3, 0, this.wide ? -1 : 0);
			sparks.blow(this.wide ? -30 : 0, this.wide ? 5 : -26);
			for (const s of [-1, 1]) sparks.jetOut(s * (W / 2 + 0.5), 0.2, 1.4, s * 10, 12, 6, 30, 7, 1);
		});
	}
	// The last layer of a vault, and everything that was in it.
	private spill(foe: Foe): void {
		const { sparks } = this;
		foe.middle(V);
		const { x, y, z } = V;
		for (const s of [-1, -0.4, 0.4, 1]) sparks.jetOut(x + s * 2, y, z + 2, s * 15, 40, 5, 60, 7, 1);
		sparks.burst(x, y, z + 2, 90, 30, 0.9, 1, 0.13);
		this.spall(foe, 24, 28, 1.2);
		this.blaze(0.55);
		this.light(x, y, z + 6, 1300, 2.6, '#ffe2b0');
		this.ring(x, y, 0.034);
		for (let i = 1; i < 5; i++) this.after(i * 0.11, () => sparks.jetOut(x + this.dice.jit(2), y - 1, z + 2, this.dice.jit(10), 34, 6, 34, 6, 1));
	}
	private close(post: Post3): void {
		this.settle(post);
		const { foe, home, size } = post;
		foe.shut = 1;
		foe.flatten();
		this.sparks.dust(home.x, home.y, home.z + 2, 14, 13, 2, 0.9);
		for (const s of [-1, 1]) this.sparks.steam(home.x + s * size * 0.3, home.y + size * 0.4, home.z + 1, s * 12, 3, 8, 1.5);
		this.shake(0.45);
		this.push(0, -11, 0);
	}

	// --- A foe that turns. ---

	// Its shell is done for. For a moment it still holds.
	private crack(index: number, phase: number): void {
		const post = this.posts[index];
		if (!post || post.down || post.phase >= phase) return;
		this.settle(post);
		if (post.turning) {
			post.turning.phase = Math.max(post.turning.phase, phase);
			return;
		}
		if (index === this.alarmFoe) this.alarmLeft = 0;
		post.turning = { left: SWELL, phase };
		post.foe.swell(SWELL + 0.2);
		post.foe.middle(V);
		this.light(V.x, V.y, V.z + 5, 360, 1.5);
		this.push(0, 0, 9);
		this.shake(0.25);
	}
	// Another body where that one stood, and nobody the wiser.
	private wear(post: Post3, index: number, phase: number): Foe {
		const old = post.foe;
		const foe = new Foe(old.id, this.seed++, index, phase, clamp(phase / Math.max(1, post.phases - 1)), !!this.weapon);
		post.foe = foe;
		post.phase = phase;
		post.turning = null;
		post.strayed = 0;
		this.add(foe);
		foe.mesh.visible = old.mesh.visible;
		return old;
	}
	// The shell goes, all of it at once, and what was in it stands up.
	private shed(post: Post3, index: number, phase: number): void {
		const old = this.wear(post, index, phase);
		post.knees = old.state === 'stun';
		const { foe, home } = post;
		const { sparks } = this;
		foe.mimic(old);
		foe.onLand = foe.onRoar = null;
		old.shed();
		this.shards.drop(old);
		this.weapon?.letGo(old);
		this.husks.push({ foe: old, age: 0 });
		this.place(0);
		foe.turn();
		if (foe.id !== 'vault') post.blast = 0.8;
		foe.step(1 / 60, { piece: this.well.pieceAt, over: this.over, stack: 0 });
		foe.burst(20);
		foe.middle(V);
		const { x, y, z } = V;
		this.freeze(0.08, 0.34);
		this.blaze(0.6);
		sparks.burst(x, y, z + 3, 260, 44, 0.3);
		sparks.burst(x, y, z + 3, 60, 60, 0.15, 1, 0.12);
		sparks.dust(home.x, home.y, home.z + 2, 18, 17, 2.4, 1);
		this.spall(foe, 26, 32, 1.35);
		this.light(x, y, z + 6, 1100, 5);
		this.ring(x, y, 0.034);
		this.shake(0.9);
		this.push(this.wide ? 10 : 0, this.wide ? 0 : 10, 34);
		this.kick(this.wide ? -7 : 0, this.wide ? 0 : -7);
		this.hall.blow(3);
		foe.onRoar = () => {
			foe.mouthAt(V);
			this.ring(V.x, V.y, 0.03);
			this.shake(0.75);
			this.push(0, 0, 20);
			this.hall.blow(2.6);
			this.light(V.x, V.y, V.z + 4, 420, 3);
			sparks.jetOut(V.x, V.y, V.z + 0.5, this.wide ? -16 : 0, 3, 30, 70, 14);
			for (const s of [-1, 1]) sparks.steam(foe.home.x + s * 3, V.y, V.z - 1, s * 11, 5, 7, 1.7);
			sparks.blow(this.wide ? -16 : 0, this.wide ? 2 : -12);
		};
	}

	// Bits of it, off the front and down on its own side.
	private spall(foe: Foe, count: number, force: number, size: number): void {
		const wall = foe.wall && ((z: number) => foe.wall!(z));
		for (let i = Math.ceil(count * this.sparks.amount); i--; ) {
			const bone = foe.spot(this.dice, T);
			this.shards.spall(T.applyMatrix4(foe.boneMatrix(bone)), force, wall, size);
		}
	}
	// The room holds still, then goes on slowly. The board is not in the room.
	private freeze(still: number, slow: number): void {
		if (this.strength() <= 0) return;
		this.hold = Math.max(this.hold, still);
		this.slow = Math.max(this.slow, slow);
	}

	// Every crack in it at once.
	private goOff(post: Post3): void {
		post.charge = -1;
		post.spent = 0;
		const { foe } = post;
		const { sparks } = this;
		foe.middle(V);
		foe.split(U.copy(V).setZ(V.z + 3));
		const { x, y, z } = V;
		this.freeze(0.06, 0.2);
		this.blaze(0.32);
		sparks.burst(x, y, z + 3, 170, 42, 0.2);
		sparks.burst(x, y, z + 3, 34, 58, 0.1, 1, 0.12);
		this.spall(foe, 22, 30, 1.25);
		this.light(x, y, z + 5, 980, 5);
		this.ring(x, y, 0.026);
		this.shake(0.6);
		this.push(this.wide ? 9 : 0, this.wide ? 0 : 9, 20);
		this.hall.blow(1.8);
	}

	// Hit while it was shut: the blow rings off it and comes back as rows.
	private parried(index: number, rows: number): void {
		const post = this.posts[index];
		if (!post || post.down) return;
		const wait = Math.max(0, ...post.flying.map((one) => one.left));
		const seen = this.sent < SENT; // The sim has told of these rows already.
		this.sent = 0;
		this.after(wait, () => {
			const { foe } = post;
			if (post.down) return;
			foe.parry();
			foe.middle(V);
			const { x, y, z } = V;
			for (let i = 0; i < 9; i++) {
				const a = (i / 9) * Math.PI * 2;
				this.sparks.jetOut(x + Math.cos(a) * 2, y + Math.sin(a) * 2, z + 3, Math.cos(a) * 30, Math.sin(a) * 30, 8, 9, 7, -1);
			}
			this.light(x, y, z + 5, 620, 7, '#8fe6ff');
			this.ring(x, y, 0.02);
			this.shake(0.35);
			this.push(this.wide ? -9 : 0, this.wide ? 0 : -9, 12);
			if (!seen) for (let i = 0; i < Math.min(8, Math.max(1, rows)); i++) this.shards.lob(V.set(x, y, z + 3), U.set(-W / 2 - 0.3, Math.min(H, this.well.gauge + i + 0.5), 1.3), FLIGHT + i * 0.03, 0.75, true);
			this.after(FLIGHT, () => this.kick(-5 - rows * 1.5, 0, 0, 0, 0, 0.14));
		});
	}

	// --- Two cards that can be seen from here. ---

	private hammer(index: number): void {
		const post = this.posts[index];
		if (!post || post.down) return;
		// With its own blow, if that is on its way.
		const lands = Math.max(0.2, ...post.flying.filter(({ event }) => event.from === 'card').map((one) => one.left)) || 0.34;
		const { foe, size } = post;
		foe.middle(V);
		V.y = foe.home.y + foe.body.height * foe.scale * 0.8;
		this.maul.swing(V, size, lands);
		this.after(lands, () => {
			const { x, y, z } = this.maul.group.position;
			foe.flatten();
			this.freeze(0.05, 0.12);
			foe.middle(V);
			this.sparks.burst(V.x, V.y + size * 0.3, V.z + 2, 120, 32, 0.25);
			this.sparks.dust(foe.home.x, foe.home.y, foe.home.z + 2, 14, 15, 1.9, 0.9);
			this.light(x, y, z + 5, 620, 6);
			this.ring(V.x, V.y + size * 0.3, 0.018);
			this.shake(0.55);
			this.push(0, this.wide ? -16 : -10, 8);
			this.kick(0, -4);
			this.spall(foe, 7, 22, 1);
		});
	}
	// The fire that was banked under the floor, under every one of them.
	private eruption(): void {
		const { sparks } = this;
		this.posts.forEach((post, i) => {
			if (post.down) return;
			this.after(0.05 + i * 0.07, () => {
				const { x, y, z } = post.foe.home;
				post.blast = 1;
				for (const s of [-1, 0, 1]) sparks.jetOut(x + s * post.size * 0.26, y, z + 2.6, s * 5, 46, 3, 80, 7, 1);
				sparks.burst(x, y + 0.5, z + 3, 60, 40, 1.1, 1, 0.12);
				sparks.burst(x, y + post.size * 0.3, z + 3, 90, 34, 0.7);
				sparks.dust(x, y, z + 2, 14, 15, 2.2, 1);
				this.light(x, y + 3, z + 5, 820, 4.5);
				this.ring(x, y + 2, 0.02);
				post.foe.startle(1.2, U.set(x, y, z));
				this.shake(0.5);
			});
		});
		this.blaze(0.5);
		this.push(0, 9, 16);
		this.hall.blow(2.4);
	}

	// The top of a foe: where things come down on it.
	private overhead(index: number, out: THREE.Vector3): void {
		const post = this.posts[index] ?? this.posts[0];
		if (!post) return void out.copy(this.middle).setY(this.middle.y + this.reach * 0.8);
		const { foe } = post;
		foe.middle(out).y = foe.home.y + foe.body.height * foe.scale * 0.84;
	}

	// The place itself takes a hand.
	private device(index: number): void {
		const { hall, sparks } = this;
		const post = this.posts[index];
		this.overhead(index, hall.mark);
		hall.strike();
		const { x, y, z } = hall.mark;
		const calm = !!this.still?.matches;
		if (hall.place === 1) {
			this.bolt = calm ? 0.12 : 1;
			this.light(x, y, z + 6, calm ? 300 : 1300, 6, '#bff2ff');
			sparks.burst(x, y, z + 2, 150, 36, 0.3, -1);
			sparks.burst(x, y, z + 2, 50, 26, 0.6);
			this.ring(x, y, 0.024);
			this.shake(0.85);
			this.push(0, -13, 22);
			this.freeze(0.05, 0.16);
		} else if (hall.place === 3) {
			this.shake(0.6);
			this.push(0, 0, 34);
			this.ring(x, y, 0.03);
			this.light(x, y, z - 6, calm ? 200 : 620, 3.5, '#ffe2b0');
			for (const { foe } of this.posts) foe.scorch(0.5, 0.2);
			this.beat();
		} else {
			this.light(x, y, z + 5, 760, 2.6);
			sparks.burst(x, y, z + 2, 120, 26, 0.5);
			sparks.dust(x, y, z + 1, 9, 9, 1.5, 0.9);
			this.shake(0.4);
			this.push(0, -11, 8);
			this.ring(x, y, 0.014);
		}
		if (!post || post.down || hall.place === 3) return;
		post.foe.hit(V.set(x, y, z), 0.8);
		if (hall.place !== 1) post.blast = 1;
	}
	// What the heart sent out has gone through the room, and ends up in the gauge.
	private beat(): void {
		const from = this.hall.mark.clone().setZ(-20);
		const to = this.wide ? V.set(-W / 2 - 3, 0, 1.4).clone() : V.set(-W / 4, -2.6, 1.4).clone();
		for (let i = Math.ceil(9 * this.sparks.amount); i--; ) this.after(i * 0.025, () => this.shards.lob(from, U.copy(to).setX(to.x + this.dice.jit(1.6)), 0.55, 0.6, this.wide));
		this.after(0.62, () => {
			this.sparks.jetOut(to.x, to.y, to.z, 0, 12, 4, 40, 6, 1);
			this.kick(-3, 5, 0);
			this.light(to.x, to.y - 1, 4, 110, 5, '#ffe2b0');
		});
	}

	// Whatever a foe does leaves its body and arrives somewhere.
	private act(index: number, intent: IntentId): void {
		const post = this.posts[index];
		const { well, sparks } = this;
		if (intent === 'smash') this.alarmLeft = 0;
		if (!post || post.down) return;
		const { foe, home } = post;
		if (intent === 'counter') {
			// It shuts, with a clang.
			foe.growlNow();
			foe.middle(V);
			for (const s of [-1, 1]) sparks.jetOut(V.x + s * 2, V.y, V.z + 3, s * 22, 6, 6, 26, 8, -1);
			this.light(V.x, V.y, V.z + 5, 420, 5, '#8fe6ff');
			this.ring(V.x, V.y, 0.012);
			this.shake(0.3);
			this.push(0, -7, 0);
			return;
		}
		if (intent === 'rage') {
			foe.growlNow();
			foe.burst(16);
			foe.mouthAt(V);
			this.light(V.x, V.y, V.z + 4, 620, 3);
			this.ring(V.x, V.y, 0.022);
			this.shake(0.6);
			this.push(0, 0, 18);
			this.hall.blow(2);
			sparks.jetOut(V.x, V.y, V.z + 0.5, this.wide ? -12 : 0, 4, 22, 40, 12);
			for (const s of [-1, 1]) sparks.steam(home.x + s * 2.6, V.y + 1, V.z - 1, s * 13, 9, 10, 1.9);
			return;
		}
		if (intent === 'guard' || intent === 'mend') {
			foe.growlNow();
			this.light(home.x, home.y + 4, 4, 160, 4);
			sparks.well.set(home.x, home.y + post.size * 0.4, home.z, 3);
			return;
		}
		if (intent === 'strike' || intent === 'barrage' || intent === 'smash') {
			const big = intent === 'smash';
			// It stops at the iron: at the last thing between it and the board on a
			// wide screen, over the lip of the well on a tall one. The next pieces
			// and the one being born are still to be read.
			if (this.wide) V.set(this.edge() + post.size * 0.46, 3.5, 2.5);
			else V.set(home.x * 0.7, home.y + 1.1, 2.6);
			foe.attack(V);
			foe.onLand = () => {
				const k = big ? 1.4 : intent === 'strike' ? 0.6 : 0.35;
				const x = this.wide ? this.edge(0.8) : 0;
				const y = this.wide ? 6 : H + 0.6;
				this.shake(0.75 * k);
				this.kick((this.wide ? -26 : 2) * k, (this.wide ? -5 : -26) * k, -10 * k, (this.wide ? 1.1 : -0.3) * k, this.wide ? 0 : -0.9 * k, this.wide ? -1.2 * k : 0);
				this.push((this.wide ? -24 : 0) * k, (this.wide ? -5 : -24) * k, 24 * k, 0.34 * k);
				sparks.burst(x, y, 2, 110 * k, 26, 0.3);
				sparks.dust(x, y - 1, 2, 9, 9, 1.6, 0.8);
				this.light(x, y, 6, 400 * k, 7);
				this.ring(x, y, 0.011 * k);
				this.hall.blow(-2 * k);
				sparks.blow(this.wide ? -26 * k : 0, this.wide ? 4 : -20 * k);
				if (!big) return;
				// The whole well is driven back, and comes back by itself: what is
				// in it goes along, so that it can still be read.
				this.alarm = 1.7;
				this.freeze(0.07, 0.12);
				this.blaze(0.3);
				for (const s of [-1, 1]) {
					sparks.jetOut(s * (W / 2 + 0.5), 0.3, 1.4, s * 16, 20, 7, 34, 8, 1);
					sparks.jetOut(s * (W / 2 + 0.5), H, 1.4, s * 16, 6, 7, 20, 8, 1);
				}
				for (let i = Math.ceil(12 * sparks.amount); i--; ) this.shards.launch(this.wide ? x + this.dice.jit(1) : this.dice.jit(6), y + this.dice.jit(4), 2.2, 20, null, 0, 1.1);
				this.after(0.09, () => this.kick(this.wide ? 12 : 0, this.wide ? 0 : 8, 5));
			};
			return;
		}
		// The rest it spits: a short lunge, and a gob of metal in the air.
		foe.attack(V.copy(home).add(U.set(this.wide ? -2.4 : 0, 1.6, 4)));
		foe.onLand = null;
		foe.mouthAt(V);
		const to = (rect: Rect | null | undefined, x: number, y: number) => {
			const { board } = this.layout!;
			if (rect) T.set((rect.x + rect.w / 2 - board.x - board.w / 2) / this.cell, (board.y + board.h - rect.y - rect.h / 2) / this.cell, 0.8);
			else T.set(x, y, 0.8);
			return T;
		};
		if (intent === 'steal') {
			for (let i = 0; i < 9; i++) this.after(i * 0.03, () => this.shards.launch(this.dice.jit(5), 0, 1.4, 5, post.foe, 0.42, 0.5));
			return;
		}
		if (intent === 'seal') for (const s of [-1, 1]) this.shards.lob(V, T.set(s * 4.5, H + 0.5, 0.8), FLIGHT);
		else this.shards.lob(V, to(intent === 'fog' ? this.layout?.next : intent === 'bar' ? this.layout?.hold : null, 0, H + 0.4), FLIGHT, 1.3);
		this.after(FLIGHT, () => {
			if (intent === 'seal') this.kick(0, -7, 0);
			else if (intent === 'heavy') this.kick(0, -14, 0);
			else if (intent === 'chill') for (const s of [-1, 1]) sparks.jetOut(s * 5, 1, 1.2, 0, 16, 4, 14, 4, 0.5);
			else this.kick(0, -3, 0);
			well.pour();
		});
	}

	private tool(id: string, ok: boolean): void {
		const { sparks } = this;
		if (!ok) {
			// Nothing in it: a cough of ash.
			sparks.dust(0, 0.4, 1.4, 9, 5, 1.4, 0.8);
			this.kick(3, 0, 0);
			return;
		}
		if (id.endsWith('shear')) {
			for (let i = 0; i < 20; i++) sparks.jetOut((i / 19 - 0.5) * W, 0.9, 1, 24, 10, 5, 3, 3);
			this.kick(9, 0, 0);
		} else if (id.endsWith('cull')) {
			for (let i = 0; i < 4; i++) sparks.jetOut(-W / 2 - 0.3, i + 0.5, 1.4, -24, 4, 6, 18, 6, 0.8);
			this.kick(-7, 0, 0);
		} else {
			for (const wing of this.wings) wing.fire(20);
			this.blaze(0.4);
			this.kick(0, 7, 0);
		}
	}

	private blow(x: number, y: number, z: number, force: number): void {
		this.sparks.burst(x, y, z + 0.6, 70 * force, 24, 0.12);
		this.sparks.dust(x, this.foot, z + 1, 7, 8, 1.6, 0.8);
		this.light(x, y, z + 4, 300 * force, 6);
		this.shake(0.28 * force);
		this.push(0, -7 * force, 0);
		this.hall.blow(0.8 * force);
		this.ring(x, y, 0.007 * force);
	}

	// --- Time. ---------------------------------------------------------------------

	private live(view: FrameView | null, alpha: number, real: number): void {
		const shown = view && this.layout && view.int('phase') !== 0 ? view : null;
		this.seen = shown;
		if (shown) this.follow(shown, real);
		const n = Math.ceil(real * 60 - 0.05);
		for (let i = 0; i < n; i++) this.tick(real / n);
		if (!n) this.tick(0);
		// After the ticks, so that what a thumb did is in this very picture.
		this.well.draw(shown, alpha, real, this.options.ghost);
		if (this.rival.group.visible) this.rival.draw(shown, alpha, real, false);
		const { piece } = this;
		if (this.well.falling) piece.position.copy(this.well.pieceAt).setZ(1.7);
		piece.intensity = this.well.falling ? 13 : 0;
	}

	// What the sim says about them, read for every picture.
	private follow(view: FrameView, dt: number): void {
		const count = view.int('foeCount');
		this.target = clamp(view.int('target'), 0, Math.max(0, count - 1));
		this.over = view.int('overdrive') > 0 ? 1 : 0;
		const due = view.int('device');
		this.warned = due >= 0 && view.int('phase') === 2 ? due / 50 : null;
		this.dead = chase(this.dead, view.int('phase') === 4 ? 1 : 0, 3.5, dt);
		this.dark = chase(this.dark, view.int('dim') ? 1 : 0, 7, dt);
		const left = view.int('timer');
		this.clock.left = left < 0 ? -1 : left / 50;
		this.clock.whole = Math.max(1, view.int('timerTotal')) / 50;
		const wave = view.int('wave');
		const first = this.posts[0];
		// Joined halfway through a rush: whoever is up now is standing there.
		if (first && wave > this.wave) {
			if (!first.met) this.foesLeft = Math.max(1, this.foesLeft - wave);
			this.follower(0, wave, first.met);
		}
		this.posts.forEach((post, i) => {
			// Fell before this stage was up.
			const met = post.met;
			post.met = true;
			if (!met && view.int('foeDown', i)) {
				post.down = true;
				post.foe.vanish();
				post.foe.mesh.visible = false;
				this.foesLeft = Math.max(0, this.foesLeft - 1);
			}
			for (const one of post.flying) one.left -= dt;
			while (post.flying.length && post.flying[0]!.left <= 0.001) this.strike(post, post.flying.shift()!.event);
			if (post.down) return;
			const phase = view.int('foePhase', i);
			// Joined halfway: it already looks like what it has been through, and
			// is standing there. Once met, it only turns when it is told to, unless
			// nobody ever does.
			post.strayed = phase > post.phase && !post.turning && !post.flying.length ? post.strayed + dt : 0;
			if (phase > post.phase && (!met || post.strayed > MISLAID)) {
				const old = this.wear(post, i, phase);
				if (met) post.foe.mimic(old);
				else {
					post.foe.mesh.visible = true;
					post.foe.stand();
				}
				this.remove(old);
				this.place(0);
			}
			this.ail(post, i, view, dt, met);
			const { foe } = post;
			// The lid is on its way down before the time is up.
			if (foe.id === 'vault' && foe.shut < 1 && this.clock.left >= 0) foe.shut = 0.7 * clamp(1 - this.clock.left / 2);
			const stun = view.int('foeStun', i);
			const left = view.int('foeLeft', i);
			const span = view.int('foeSpan', i);
			foe.reel(stun / 50);
			// Still open once it has roared, or when this stage was put up.
			if (!met && stun > 0) post.knees = true;
			if (post.knees && (stun <= 0 || foe.state === 'idle' || foe.state === 'windup')) {
				post.knees = false;
				if (stun > 0) foe.sink(stun / 50);
			}
			foe.wind(stun <= 0 && left > 0 && left <= span ? 1 - left / Math.max(1, span) : null);
			if (!post.flying.length) {
				const hp = clamp(view.int('foeHp', i) / Math.max(1, view.int('foeMaxHp', i)));
				if (Math.abs(hp - foe.hp) > 0.004) foe.setHp(hp);
			}
			const shield = view.int('foeGuard', i) > 0 ? 1 : 0;
			post.shield = chase(post.shield, shield, shield ? 7 : 16, dt);
			post.ring = chase(post.ring, 0, 5, dt);
			post.guard.visible = post.shield > 0.02;
			if (!post.guard.visible) return;
			foe.middle(V);
			const s = foe.scale * Math.max(foe.body.width, foe.body.height) * (0.5 + 0.1 * post.shield);
			post.guard.position.set(foe.home.x * 0.6 + V.x * 0.4, foe.home.y + foe.body.height * foe.scale * 0.46, V.z);
			post.guard.scale.set(s, s, s * 0.8);
			const { uniforms } = post.guard.material as THREE.ShaderMaterial;
			uniforms.uShow!.value = post.shield;
			uniforms.uHit!.value = post.ring;
		});
	}

	// What hangs on it, and what is about to happen to it.
	private ail(post: Post3, i: number, view: FrameView, dt: number, met: boolean): void {
		const { foe } = post;
		const { ails } = foe;
		const left = view.int('foeLeft', i);
		const span = view.int('foeSpan', i);
		const wind = view.int('foeStun', i) <= 0 && left > 0 && left <= span ? 1 - left / Math.max(1, span) : 0;
		const intent = INTENTS[view.int('foeIntent', i)];
		ails.burn = clamp(view.int('foeBurn', i) / BURNS);
		ails.crack = clamp(view.int('foeCrack', i) / Math.max(1, view.int('foeCrackAt', i)));
		// It can be seen coming: a rime on it, or a glow.
		ails.counter = view.int('foeCounter', i) > 0 ? 1 : intent === 'counter' ? wind * 0.4 : 0;
		ails.rage = view.int('foeRage', i) > 0 ? 1 : intent === 'rage' ? wind * 0.5 : 0;
		if (!met) foe.settle();
		post.spent += dt;
		post.blast = post.blast < 0.05 ? 0 : post.blast * Math.exp(-dt * 2.6);
		if (post.charge >= 0 && (post.charge -= dt) < 0) {
			post.charge = 0;
			this.goOff(post);
		}
		if (post.turning && (post.turning.left -= dt) <= 0) this.shed(post, i, post.turning.phase);
		if (ails.rage < 1 || foe.state === 'dead') return;
		post.steam -= dt;
		if (post.steam > 0) return;
		post.steam = 0.11;
		foe.mouthAt(V);
		const s = this.dice.next() < 0.5 ? -1 : 1;
		this.sparks.steam(foe.home.x + s * post.size * 0.24, foe.home.y + post.size * this.dice.span(0.45, 0.8), V.z - 1.5, s * 7, 10, 2, 1.5, 0.9);
	}

	// `wall` is real; the room may live through less of it.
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
			this.queue[i]!.left -= wall;
			if (this.queue[i]!.left > 0) continue;
			const [due] = this.queue.splice(i--, 1);
			due!.run();
		}
		this.clearedAge += wall;

		this.alarmLeft = Math.max(0, this.alarmLeft - wall);
		if (this.alarmLeft > 0) {
			// Quicker as it comes closer.
			const rate = 5 + 13 * Math.exp(-this.alarmLeft * 0.9);
			this.alarm = chase(this.alarm, 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * rate)) ** 2, 20, wall);
		} else this.alarm = chase(this.alarm, 0, 7, wall);
		this.well.alarm = this.alarm;
		const winding = this.posts.some(({ foe }) => foe.state === 'windup');
		const grim = this.alarmLeft > 0;
		this.over2.to = this.over;
		shared.uOver.value = clamp(this.over2.step(dt), 0, 1.2);
		this.flood = chase(this.flood, 0, 6.5, wall);
		shared.uFlood.value = this.flood;
		shared.uDark.value = this.dark;
		shared.uDead.value = this.dead;
		shared.uDim.value = chase(shared.uDim.value, this.dim(grim, winding), grim ? 3 : 8, dt);

		for (const jet of [this.jet, ...this.wings]) jet.step(wall);
		this.place(dt);
		const stack = this.dead > 0.3 ? 22 : this.well.height;
		for (const { foe, crown } of this.posts) {
			foe.step(dt, { piece: this.well.pieceAt, over: this.over, stack });
			crown?.step(dt, foe);
		}
		const { left, whole } = this.clock;
		if (this.bomb && this.posts[0]) this.bomb.step(dt, this.posts[0].foe, left < 0 ? 1 : left / whole, left < 0 ? 99 : left);
		for (let i = 0; i < this.husks.length; i++) {
			const husk = this.husks[i]!;
			husk.age += dt;
			husk.foe.fade = 1 - smooth(2, 2.4, husk.age);
			husk.foe.step(dt, { piece: this.well.pieceAt, over: 0, stack: 0 });
			husk.crown?.step(dt, husk.foe);
			if (husk.age < 2.4) continue;
			this.husks.splice(i--, 1);
			this.remove(husk.foe);
			this.lay(husk.crown);
		}
		this.sent += wall;
		this.maul.step(wall);
		this.flames.begin();
		this.posts.forEach(({ foe, down, blast }, i) => this.flames.burn(i, foe, down ? 0 : Math.max(foe.ails.burn, blast), dt, this.ember));
		if (this.press.group.visible) this.press.step(dt, this.over, clamp((this.well.height - 8) / 10));
		this.shards.step(wall, dt, this.foot);
		this.weapon?.step(wall, dt);
		const mouth = this.posts[this.target];
		if (winding && mouth?.foe.state === 'windup') {
			mouth.foe.mouthAt(V);
			this.sparks.well.set(V.x, V.y, V.z, chase(this.sparks.well.w, 1.6, 2, dt));
		} else this.sparks.well.w = chase(this.sparks.well.w, 0, 4, dt);
		this.sparks.step(dt, t);
		this.overhead(this.target, this.hall.mark);
		this.hall.foretell(this.warned, dt);
		this.hall.step(dt, t);
		this.lights(dt, t);

		// The camera is not held by the hit; it is what the hit moves.
		this.trauma = Math.max(0, this.trauma - wall * 1.9);
		this.camZ.to = grim ? -1.6 : this.over ? 1 : 0;
		for (const s of [this.camX, this.camY, this.camZ, this.roll]) s.step(wall);
		this.ringAge += wall;
	}
	private readonly ember = (at: THREE.Vector3) => this.sparks.waft(at.x, at.y, at.z + 0.3, 7, 0.9, 0.055);
	private dim(grim: boolean, winding: boolean): number {
		if (this.at === 'map') return 0.1;
		if (this.at === 'plate') return 0.25;
		return grim ? 0.4 : winding ? 0.82 : 1 - this.dead * 0.5;
	}

	private lights(dt: number, t: number): void {
		const over = shared.uOver.value;
		const { flood } = this;
		const dim = shared.uDim.value;
		const flick = 1 + Math.sin(t * 9.1) * 0.05 + Math.sin(t * 14.7 + 1) * 0.05 + Math.sin(t * 5.3) * 0.08;
		this.scene.environmentIntensity = (0.75 + over * 0.5 + flood * 0.8) * mix(0.4, 1, dim) * MOODS[this.hall.place].env;
		const mood = MOODS[this.hall.place];
		this.key.intensity = mood.keyPower * mix(0.35, 1, dim) * (1 - over * 0.45) + this.bolt * 5;
		this.rim.intensity = mood.rimPower * mix(0.4, 1, dim) + this.bolt * 14;
		shared.uBolt.value = this.bolt;
		this.bolt = this.bolt < 0.01 ? 0 : this.bolt * Math.exp(-dt * 7);
		this.river.position.set(this.wide ? 8.7 : 7, shared.uFloor.value + 1.4, 5.5);
		this.river.intensity = (this.wide ? 105 : 80) * flick * (1 + over * 1.6 + flood * 2) * mix(0.35, 1, dim);
		const post = this.posts[this.target];
		if (post && !post.down) {
			post.foe.mouthAt(this.inner.position);
			this.inner.position.z += 1.5;
			this.inner.intensity = 26 * post.foe.fire ** 1.6 * (post.foe.state === 'windup' ? 1.7 : 1) * (1 + post.foe.ails.burn * 0.9) * (1 - post.foe.ails.counter * 0.6) * (post.foe.id === 'vault' ? 1 + post.foe.fury * 2.5 : 1);
		} else if (this.press.group.visible) {
			const { position, scale } = this.press.group;
			this.inner.position.set(position.x, position.y + 4.4 * scale.x, position.z + 3 * scale.x);
			this.inner.intensity = 60 * this.press.heat * scale.x;
		} else this.inner.intensity = chase(this.inner.intensity, 0, 6, dt);
		// Shards carry the light with them on the way over.
		if (this.shards.flying > 3) {
			const want = Math.min(380, this.shards.flying * 10);
			if (want > this.flashPower) {
				this.flash.position.copy(this.shards.centre).z += 2.5;
				this.flashPower = want;
				this.flashFade = 7;
			}
		}
		const lamp = this.weapon?.lamp;
		if (lamp && lamp.w > this.flashPower) this.light(lamp.x, lamp.y, lamp.z, lamp.w, 7);
		this.flash.intensity = this.flashPower;
		this.flashPower *= Math.exp(-this.flashFade * dt);
	}

	// --- The picture. -----------------------------------------------------------------

	private aim(): void {
		const t = this.time;
		const { camera, mid, D } = this;
		const s = this.trauma * this.trauma;
		const f = t * 60;
		const n = (k: number) => Math.sin(f * k) * 0.6 + Math.sin(f * k * 1.7 + 2) * 0.4;
		const drift = this.still?.matches ? 0 : this.at === 'battle' ? 0.6 : 1.4;
		const a = Math.sin(t * 0.33) * 0.016 * drift + this.camX.x * 0.004;
		const b = Math.sin(t * 0.27 + 1) * 0.01 * drift + this.camY.x * 0.004;
		camera.position.set(mid.x + Math.sin(a) * D + this.camX.x * 0.35 + n(1.9) * s * 0.6, mid.y + Math.sin(b) * D + this.camY.x * 0.35 + n(2.3) * s * 0.6, D * Math.cos(a) + this.camZ.x + n(1.3) * s * 0.7);
		camera.up.set(0, 1, 0);
		camera.lookAt(mid.x + this.camX.x * 0.35 + n(2.1) * s * 0.45, mid.y + this.camY.x * 0.35 + n(1.7) * s * 0.45, 0);
		camera.rotateZ(this.roll.x * 0.3 + n(1.5) * s * 0.012);
		camera.updateMatrixWorld();
	}

	private picture(): void {
		const { renderer, scene, camera, post, mirrorCam } = this;
		const { tier } = this.pace;
		this.aim();
		this.shards.write();
		this.sparks.flush();
		renderer.info.reset();
		if (tier < 2) renderer.shadowMap.needsUpdate = true;
		else if (this.shadows) {
			// Wiped clean once and left: a light that stops casting would have
			// every program in the room built again, in the middle of a fight.
			this.shadows = false;
			const cast: THREE.Object3D[] = [];
			scene.traverse((o) => {
				if (o.castShadow && o instanceof THREE.Mesh) cast.push(o);
			});
			for (const o of cast) o.castShadow = false;
			renderer.shadowMap.needsUpdate = true;
		}
		this.understudy.mesh.visible = false;

		if (tier < 3) {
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
		this.weapon?.drawn();

		const over = shared.uOver.value;
		const { u } = post;
		const behind = this.at !== 'battle';
		u.uExposure.value = behind ? (this.at === 'map' ? 0.42 : 0.6) : 1.12 + over * 0.2 + this.flood * 0.3;
		u.uBloom.value = 0.15 + over * 0.02 + this.flood * 0.04;
		u.uWarm.value = clamp(over + this.flood);
		u.uSplit.value = 0.004 + this.trauma * 0.014;
		u.uTick.value = (Math.floor(this.time * 60) % 61) * 0.37;
		U.set(this.ringFrom.x, this.ringFrom.y, 0).project(camera);
		this.ringAt.set(U.x * 0.5 + 0.5, U.y * 0.5 + 0.5);
		u.uRing.value.set(this.ringAt.x, this.ringAt.y, this.ringAge * 1.5, this.ringForce * (1 - smooth(0, 0.42, this.ringAge)));
		post.run(renderer);
		this.stats.calls = renderer.info.render.calls;
		this.stats.triangles = renderer.info.render.triangles;
	}
}

