import * as THREE from 'three';
import type { Exhibit, Rect, Sitter } from '../stage/types';
import { Crown } from './crown';
import { Foe } from './foe';
import { shared } from './glsl';
import { clamp } from './math';
import { Post } from './post';
import { Prop } from './props';

const FOV = 24;
const FRAME = 14; // Units seen from top to bottom of a picture,
const TALL = 9.6; //    how much of that a foe may fill,
const FEET = 2.1; //    and how far up it stands.
const AWAY = FRAME / 2 / Math.tan((FOV * Math.PI) / 360);
export const LAYER = 2;

// Pictures come in two sizes, so that a face on a map does not cost what one
// that fills half the page does.
const SMALL = 320;
const LARGE = 960;
const LEAST = 160; // Under this a browser keeps a canvas off the card, and asks for it back every time.

// Whatever can be stood in front of the camera.
interface Model {
	readonly wide: number; // Of the ground it stands on.
	readonly eye: number; // How far over the middle of it it is seen from.
	readonly parts: THREE.Object3D[];
	step(dt: number, at: THREE.Vector3 | null): void; // `at`: what is being pointed at, from where it stands.
	lamp(into: THREE.Vector3): number; // Its own fire: where, and how much.
	up(): number; // How far off the ground it is.
	dispose(): void;
}

interface Seat {
	canvas: HTMLCanvasElement;
	pen: CanvasRenderingContext2D;
	model: Model;
	box: Rect;
	seen: boolean;
	drawn: number; // Pictures of it so far.
	owed: number; // Seconds since the last.
}

export interface Lamps {
	key: THREE.DirectionalLight;
	rim: THREE.DirectionalLight;
	river: THREE.PointLight;
	inner: THREE.PointLight;
	others: THREE.PointLight[]; // Out, while somebody sits.
}

const AT = new THREE.Vector3();
const HOME = new THREE.Vector3();
const BOARD = new THREE.Vector3(-14, 5, 0);
const FROM = new THREE.Vector3();
const TO = new THREE.Vector3();

class Posing implements Model {
	readonly eye = 1.6;
	readonly wide: number;
	readonly parts: THREE.Object3D[];
	private foe: Foe;
	private crown: Crown | null;

	constructor(private readonly who: Sitter, seed: number, still: boolean) {
		const foe = (this.foe = new Foe(who.foe, seed, who.index ?? 0, 0, who.crowned ? 0.55 : 0));
		this.crown = who.crowned ? new Crown(seed) : null;
		const { width, height } = foe.body;
		foe.place(HOME.set(0, 0, 0), (TALL * (who.crowned ? 0.86 : 1)) / Math.max(height, width * 0.94), BOARD);
		foe.setHp(1 - clamp(who.hurt ?? 0, 0, 0.9));
		if (who.pose === 'stunned') foe.sink(1e9);
		else if (who.drop && !still) foe.enter();
		else foe.stand();
		this.wide = width * foe.scale;
		this.parts = this.crown ? [foe.mesh, this.crown.mesh] : [foe.mesh];
		// Already breathing when it is first looked at.
		if (!who.drop) for (let i = 0; i < 24; i++) this.step(1 / 30, null);
	}
	step(dt: number, at: THREE.Vector3 | null): void {
		const { foe, who } = this;
		AT.set(0, foe.body.mouth.y * foe.scale, 0);
		if (at) AT.add(at);
		foe.step(dt, { piece: AT, over: 0, stack: who.gloat ? 20 : 0 });
		this.crown?.step(dt, foe);
	}
	lamp(into: THREE.Vector3): number {
		this.foe.mouthAt(into).z += 1.5;
		return 26 * this.foe.fire ** 1.6;
	}
	up(): number {
		return Math.max(0, this.foe.mouthAt(FROM).y - this.foe.body.mouth.y * this.foe.scale);
	}
	dispose(): void {
		this.foe.dispose();
		this.crown?.dispose();
	}
}
class Standing implements Model {
	readonly eye = 8.5;
	readonly wide: number;
	readonly parts: THREE.Object3D[];
	private prop: Prop;

	constructor({ prop, spent }: Exhibit) {
		this.prop = new Prop(prop, spent);
		this.wide = this.prop.wide;
		// Three quarters on: a box seen from right in front is a square.
		const stand = new THREE.Group();
		stand.rotation.y = -0.42;
		stand.scale.setScalar(Math.min(0.94, 12 / this.wide));
		stand.add(this.prop.group);
		this.parts = [stand];
	}
	step(dt: number): void {
		this.prop.step(dt);
	}
	lamp(into: THREE.Vector3): number {
		return this.prop.lamp(into);
	}
	up(): number {
		return 0;
	}
	dispose(): void {
		this.prop.dispose();
	}
}

// Foes on the menus. They are the ones from the hall, body and iron and all,
// sat down one after another in a corner of the hall's own picture before the
// hall is painted over it, and copied from there to wherever the page wants
// them. A camera of theirs sees nothing but them (LAYER).
export class Gallery {
	private seats: Seat[] = [];
	private posts = new Map<number, Post>();
	private camera = new THREE.PerspectiveCamera(FOV, 1, 4, 80);
	private seed = 1;
	private pointer: { x: number; y: number } | null = null;
	private sizes: ResizeObserver;
	private sights: IntersectionObserver;
	still = false;

	constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly lamps: Lamps) {
		this.camera.layers.set(LAYER);
		for (const lamp of [lamps.key, lamps.rim, lamps.river, lamps.inner, ...lamps.others]) lamp.layers.enable(LAYER);
		this.sizes = new ResizeObserver((entries) => {
			for (const { target } of entries) this.measure(target);
		});
		this.sights = new IntersectionObserver((entries) => {
			for (const { target, isIntersecting } of entries) {
				const seat = this.seats.find((one) => one.canvas === target);
				if (seat) seat.seen = isIntersecting;
			}
		});
	}

	sit(canvas: HTMLCanvasElement, who: Sitter | Exhibit): () => void {
		const pen = canvas.getContext('2d');
		if (!pen) return () => {};
		const model = 'prop' in who ? new Standing(who) : new Posing(who, this.seed++, this.still);
		for (const part of model.parts) part.traverse((o) => o.layers.set(LAYER));
		const seat: Seat = { canvas, pen, model, box: { x: 0, y: 0, w: 0, h: 0 }, seen: true, drawn: 0, owed: 0 };
		this.seats.push(seat);
		this.measure(canvas);
		this.sizes.observe(canvas);
		this.sights.observe(canvas);
		return () => {
			this.sizes.unobserve(canvas);
			this.sights.unobserve(canvas);
			const at = this.seats.indexOf(seat);
			if (at < 0) return;
			this.seats.splice(at, 1);
			this.clear(seat);
		};
	}
	private clear({ model }: Seat): void {
		for (const part of model.parts) part.removeFromParent();
		model.dispose();
	}

	private measure(canvas: Element): void {
		const seat = this.seats.find((one) => one.canvas === canvas);
		if (!seat) return;
		seat.box.w = (canvas as HTMLCanvasElement).clientWidth;
		seat.box.h = (canvas as HTMLCanvasElement).clientHeight;
		seat.drawn = 0;
	}
	touch(x: number, y: number): void {
		this.pointer = { x, y };
	}

	private move({ model, box }: Seat, dt: number): void {
		const { pointer } = this;
		const side = Math.min(box.w, box.h) || 1;
		// Out of the corner of its eye, mostly: turned any further it is a profile.
		model.step(dt, pointer && TO.set(clamp(((pointer.x - box.x - box.w / 2) / side) * 9, -11, 11), clamp((-(pointer.y - box.y - box.h * 0.55) / side) * 9, -4, 6), 0));
	}

	// Every one that can be seen, or while the card is short of breath only the
	// one that has waited longest. Called right before a picture of the hall:
	// what is left in its corner is painted over.
	draw(dt: number, most: number): void {
		const here = this.seats.filter(({ seen, box, drawn }) => seen && box.w > 0 && !(this.still && drawn > 2));
		if (!here.length) return;
		for (const seat of here) seat.owed += dt;
		// The bigger it is, the sooner it shows that it was passed over.
		const due = ({ owed, box }: Seat) => owed * Math.sqrt(box.w * box.h);
		here.sort((a, b) => due(b) - due(a));
		const { renderer, scene, lamps } = this;
		const { key, rim, river, inner, others } = lamps;
		const { uFlood, uOver, uDim, uBolt, uPulseK, uDark, uDead } = shared;
		const own = [uFlood, uOver, uDim, uBolt, uPulseK, uDark, uDead].map((u) => [u, u.value] as const);
		const cam = key.shadow.camera;
		const was = {
			lamps: [key, rim, river, inner, ...others].map((lamp) => [lamp, lamp.intensity, lamp.position.clone()] as const),
			target: key.target.position.clone(),
			env: scene.environmentIntensity,
			shade: [cam.left, cam.right, cam.top, cam.bottom] as const,
		};
		for (const [u] of own) u.value = u === uDim ? 1 : 0;
		for (const lamp of others) lamp.intensity = 0;
		scene.environmentIntensity = 1;
		key.position.set(-9, 19, 21);
		key.target.position.set(0, 4, 0);
		key.intensity = 3.4;
		// The whole of the shadow for one foe, or it would fall in steps.
		[cam.left, cam.right, cam.top, cam.bottom] = [-9, 9, 9, -9];
		cam.updateProjectionMatrix();
		rim.position.set(13, 9, -9);
		rim.intensity = Math.max(rim.intensity, 3.2);
		river.position.set(5, -2.5, 7);
		river.intensity = 70;
		renderer.setClearColor(0x000000, 0);

		for (const seat of here.slice(0, most)) {
			const { box, model, canvas } = seat;
			const rect = canvas.getBoundingClientRect();
			box.x = rect.left;
			box.y = rect.top;
			// Of what it missed it makes up a little, in steps it can take. More of
			// it, and it would only jump.
			for (let left = Math.min(seat.owed, 0.3); left > 0.001; left -= 0.05) this.move(seat, Math.min(left, 0.05));
			seat.owed = 0;
			seat.drawn++;
			inner.intensity = model.lamp(inner.position);
			scene.add(...model.parts);
			this.aim(box, model.eye);
			this.picture(seat);
			scene.remove(...model.parts);
		}

		for (const [u, value] of own) u.value = value;
		for (const [lamp, intensity, position] of was.lamps) {
			lamp.intensity = intensity;
			lamp.position.copy(position);
		}
		key.target.position.copy(was.target);
		[cam.left, cam.right, cam.top, cam.bottom] = was.shade;
		cam.updateProjectionMatrix();
		scene.environmentIntensity = was.env;
		renderer.setClearColor('#050406', 1);
	}

	// Leaning with the pointer, so that it can be seen to be round.
	private aim(box: Rect, eye: number): void {
		const { camera, pointer } = this;
		const lean = pointer && !this.still ? clamp((pointer.x - box.x - box.w / 2) / 700, -1, 1) : 0;
		const angle = lean * 0.2;
		TO.set(0, FRAME / 2 - FEET, 0);
		FROM.set(Math.sin(angle) * AWAY, TO.y + eye, Math.cos(angle) * AWAY);
		camera.position.copy(FROM);
		camera.lookAt(TO);
		camera.updateMatrixWorld();
	}

	private picture({ canvas, pen, box, model }: Seat): void {
		const { renderer, scene, camera } = this;
		const sheet = renderer.domElement;
		const want = Math.min(box.w, box.h) * Math.min(2, window.devicePixelRatio || 1);
		const size = Math.round(Math.min(sheet.width, sheet.height, clamp(want, LEAST, LARGE)));
		if (canvas.width !== size) canvas.width = canvas.height = size;
		const post = this.post(size);
		renderer.shadowMap.needsUpdate = true;
		renderer.setRenderTarget(post.scene);
		renderer.render(scene, camera);
		const ratio = renderer.getPixelRatio();
		renderer.setViewport(0, 0, size / ratio, size / ratio);
		post.run(renderer);
		renderer.setViewport(0, 0, sheet.width / ratio, sheet.height / ratio);
		pen.clearRect(0, 0, size, size);
		this.shade(pen, size, model.wide, 1 / (1 + model.up() * 0.6));
		pen.drawImage(sheet, 0, sheet.height - size, size, size, 0, 0, size, size);
	}
	// Where it stands on the plate.
	private shade(pen: CanvasRenderingContext2D, size: number, across: number, near: number): void {
		const unit = size / FRAME;
		const wide = Math.min(FRAME * 0.49, across * 0.56) * unit;
		pen.save();
		pen.globalAlpha = near;
		pen.translate(size / 2, size - (FEET - 0.1) * unit);
		pen.scale(1, 0.2);
		const dark = pen.createRadialGradient(0, 0, 0, 0, 0, wide);
		dark.addColorStop(0, 'rgb(8 3 2 / 0.72)');
		dark.addColorStop(0.55, 'rgb(8 3 2 / 0.4)');
		dark.addColorStop(1, 'rgb(8 3 2 / 0)');
		pen.fillStyle = dark;
		pen.fillRect(-wide, -wide, wide * 2, wide * 2);
		pen.restore();
	}
	private post(size: number): Post {
		const sort = size <= SMALL ? SMALL : LARGE;
		let post = this.posts.get(sort);
		if (!post) {
			this.posts.set(sort, (post = new Post(4, true)));
			post.u.uExposure.value = 1.12;
			post.u.uBloom.value = 0.15;
		}
		const side = sort === SMALL ? SMALL : Math.min(LARGE, Math.ceil(size / 64) * 64);
		if (post.scene.width < side) post.size(side, side, 2);
		return post;
	}

	dispose(): void {
		for (const seat of this.seats.splice(0)) this.clear(seat);
		this.sizes.disconnect();
		this.sights.disconnect();
		for (const post of this.posts.values()) post.dispose();
	}
}
