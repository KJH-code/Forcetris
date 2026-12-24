import { create } from 'zustand';
import { Sound } from '../audio/sound';
import { Fight } from '../battle/fight';
import { chooseStage, pickStage, STAGES, type StageName } from '../battle/stagecraft';
import type { Core, FieldName } from '../core/api';
import { loadCore } from '../core/load';
import type { Keeping } from '../core/saves';
import type { Command, CoreEvent, CoreState, QuickMode } from '../core/types';
import type { ScreenName } from '../screens/types';
import type { Stage } from '../stage/types';
import { sceneOf, settle } from './route';
import { isFlat, setFlat, useSettings } from './settings';

const DRAIN = 280; // ms the metal takes to run off after it has covered the page.
const PLACE = 'forcetris.at';

interface Shown {
	screen: ScreenName;
	state: CoreState;
	room: number; // Goes up with every room, so a retry is a new screen.
}
interface GameStore {
	status: 'loading' | 'ready' | 'failed';
	trouble: 'core' | 'stage' | 'crash' | null;
	state: CoreState | null;
	target: ScreenName; // Where we are going...
	shown: Shown | null; // ...and what is still on the page.
	moving: boolean; // Metal is on the page, coming or going.
	keeping: Keeping; // How the saves are doing.
}

export const useGame = create<GameStore>(() => ({
	status: 'loading',
	trouble: null,
	state: null,
	target: 'home',
	shown: null,
	moving: false,
	keeping: 'safe',
}));

export const sound = new Sound();

let core: Core;
let stage: Stage | null = null;
let leaving: Stage | null = null; // Still running off the page after a change of stage.
let host: HTMLElement;
let fight: Fight | null = null;
let rooms = 0;
let speed = 1;
let raf = 0;
let last = -1;
let shownRoom = 0;
let walking = false;
let retreating = false;

export const theFight = () => fight;
export const theStage = () => stage;

const { getState: get, setState: set } = useGame;

// --- Starting up. -------------------------------------------------------------

export async function boot(where: HTMLElement): Promise<void> {
	host = where;
	try {
		await start();
	} catch (error) {
		fail('core', error);
	}
}

async function start(): Promise<void> {
	const query = new URLSearchParams(location.search);
	const pilot = query.get('pilot');
	if (pilot !== null) speed = Math.min(20, Math.max(1, Number(query.get('speed')) || 1));
	// The engine and the page's picture come down side by side.
	const picture = raise(wanted());
	picture.catch(() => {}); // Heard below, once the core has had its say.
	try {
		core = await loadCore(Number(query.get('seed')) || 0, kept);
	} catch (error) {
		return fail('core', error);
	}
	try {
		stage = (await picture).stage;
		chooseStage(up);
	} catch (error) {
		return fail('stage', error);
	}
	core.call({ cmd: 'handling', handling: useSettings.getState().handling });
	if (pilot !== null) core.call({ cmd: 'autopilot', rank: Number(pilot) });
	const { state } = core.call({ cmd: 'state' });
	const target = settle(remembered(), state);
	set({ status: 'ready', state, target, shown: { screen: target, state, room: 0 } });
	arrived();
	sound.volumes(useSettings.getState());
	useSettings.subscribe((now) => {
		stage?.setOptions(sight());
		// Built behind the settings, so that it is there at the next door.
		if (wanted() !== up && !midway()) void prepare();
		sound.volumes(now);
	});
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) {
			fight?.pause();
			void core.flush(true);
		} else void core.look();
		sound.asleep(document.hidden);
	});
	window.addEventListener('pagehide', () => void core.flush(true));
	// Back from another tab, or another window beside this one.
	window.addEventListener('pageshow', (event) => event.persisted && void core.look());
	window.addEventListener('focus', () => void core.look());
	window.addEventListener('blur', () => fight?.pause());
	guardBack();
	if (query.has('debug')) {
		// What the end-to-end run reads the board through.
		Object.assign(window, {
			forcetris: {
				view: (name: FieldName, i = 0) => (get().state?.phase === 'idle' && fight ? fight.view : core.frame()).int(name, i),
				play: (mode: QuickMode) => (send({ cmd: 'quick', mode, rank: 2 }), go('battle')),
				leave: () => (send({ cmd: 'leave_room' }), go('quick')),
				send,
				get stage() {
					return up;
				},
				get state() {
					return get().state;
				},
			},
		});
	}
	raf = requestAnimationFrame(frame);
}

export function fail(trouble: GameStore['trouble'], error: unknown): void {
	console.warn(`forcetris: ${trouble}`, error);
	cancelAnimationFrame(raf);
	set({ status: 'failed', trouble });
}

// --- Which stage. ---------------------------------------------------------------

interface Raised {
	name: StageName;
	stage: Stage;
	box: HTMLElement;
}
let up: StageName = '2d';
let box: HTMLElement | null = null;
let spare: Promise<Raised | null> | null = null;
let hopeless = false; // The deep stage would not open at all.

const wanted = (): StageName => (hopeless ? '2d' : pickStage(useSettings.getState().view, isFlat()));

// Asked before anything is fetched: without this there is nothing to fetch it for.
// A machine that would paint it all without a graphics card is let off too,
// unless the deep stage was asked for by name.
function deepEnough(): boolean {
	const picky = useSettings.getState().view === 'auto' && !new URLSearchParams(location.search).has('debug');
	const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: picky });
	if (!gl) return false;
	// Not every browser owns up to it. Some will at least say who paints.
	const names = gl.getExtension('WEBGL_debug_renderer_info');
	const painter = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
	gl.getExtension('WEBGL_lose_context')?.loseContext();
	return !(picky && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(painter));
}

async function raise(name: StageName, hidden = false): Promise<Raised> {
	if (name === '3d' && !deepEnough()) {
		if (useSettings.getState().view === 'auto') setFlat(false);
		else hopeless = true;
		name = '2d';
	}
	const query = new URLSearchParams(location.search);
	const made = document.createElement('div');
	made.style.cssText = `position:absolute;inset:0;visibility:${hidden ? 'hidden' : 'visible'}`;
	host.appendChild(made);
	try {
		const built = await STAGES[name].open(made, sight(), {
			worn: (why) => tired(why),
			...(query.has('debug') && { steady: query.has('steady'), ratio: Number(query.get('ratio')) || undefined }),
		});
		if (!hidden) {
			up = name;
			box = made;
		}
		return { name, stage: built, box: made };
	} catch (error) {
		made.remove();
		if (name === '2d') throw error;
		console.info('forcetris: no 3d here,', error);
		hopeless = true;
		return raise('2d', hidden);
	}
}

// Never in the middle of a fight: it only decides what the next door opens on.
function tired(why: 'slow' | 'lost'): void {
	if (why === 'lost') fight?.pause();
	if (useSettings.getState().view === 'auto') setFlat();
}

function prepare(): Promise<Raised | null> {
	return (spare ??= raise(wanted(), true).catch((error) => {
		console.warn('forcetris: stage', error);
		return null;
	}));
}

// While the page is covered: the old stage goes on pouring, the new one is
// already standing under it.
function change(next: Raised): void {
	const old = { stage, box };
	leaving = stage;
	({ stage, box, name: up } = next);
	next.box.style.visibility = 'visible';
	chooseStage(up);
	setTimeout(() => {
		leaving = null;
		old.stage?.destroy();
		old.box?.remove();
	}, DRAIN * 2);
}

// A room somebody has only stepped out of stays on the stage it began on.
const midway = () => rooms > 0 && shownRoom === rooms && get().state?.phase === 'room';

// The stage to change to at this door, if there is one. Somebody may have
// changed their mind since it was begun.
async function other(): Promise<Raised | null> {
	const made = spare || wanted() !== up ? await prepare() : null;
	spare = null;
	if (!made || (made.name === wanted() && made.name !== up)) return made;
	made.stage.destroy();
	made.box.remove();
	return null;
}

function kept(keeping: Keeping): void {
	set({ keeping });
	if (get().status === 'ready') void walk();
}

function sight() {
	const { shake, effects, ghost } = useSettings.getState();
	return { shake, particles: effects, ghost };
}

function frame(now: number): void {
	raf = requestAnimationFrame(frame);
	const dt = last < 0 ? 0 : now - last;
	last = now;
	try {
		if (fight && get().shown?.screen === 'battle') {
			fight.frame(now);
			// Only a pilot is ever in a hurry.
			for (let i = 1; i < speed; i++) fight?.advance(dt);
		} else stage?.render(null, 1, Math.min(dt, 100) / 1000);
		leaving?.render(null, 1, Math.min(dt, 100) / 1000);
	} catch (error) {
		fail('crash', error);
	}
}

// --- Orders. --------------------------------------------------------------------

const ROOMS: Command['cmd'][] = ['first_run', 'enter_node', 'quick', 'retry'];

export function send(command: Command): void {
	if (behind() && ROOMS.includes(command.cmd)) {
		// Not another room that cannot be kept.
		command = { cmd: get().state!.phase === 'idle' ? 'state' : 'leave_room' };
	}
	const reply = core.call(command);
	if (!reply.ok) console.info(`forcetris: ${command.cmd} refused, ${reply.error}`);
	take(reply.state, reply.ok && ROOMS.includes(command.cmd));
}

function take(state: CoreState, entered: boolean): void {
	if (entered && state.phase === 'room' && state.room) {
		core.events(); // Nothing from the last room is news in this one.
		fight = new Fight(state.room, { core, get stage() { return stage; }, heard, paused, done });
		rooms++;
	}
	if (state.phase === 'idle') fight?.leave();
	const { shown, target: was } = get();
	const target = settle(was, state);
	const still = shown && shown.screen === target && shown.room === roomOf(target);
	// A screen on its way out keeps the state it was showing.
	set({ state, target, shown: still ? { ...shown, state } : shown });
	void walk();
}

export function go(screen: ScreenName): void {
	const { state } = get();
	if (!state) return;
	set({ target: settle(screen, state) });
	void walk();
}

// Another tab has the newer save. A room being fought is left alone, and so
// is its result; anywhere else this tab opens again on what is saved now.
const behind = () => get().keeping === 'behind';
const outdated = () => behind() && get().state?.phase === 'idle';

const roomOf = (screen: ScreenName) => (screen === 'battle' ? rooms : 0);

// --- Moving between screens. ------------------------------------------------------

async function walk(): Promise<void> {
	if (walking) return;
	walking = true;
	try {
		// Everything asked for in one breath is one move.
		await Promise.resolve();
		for (;;) {
			const { target, shown } = get();
			if (!shown) return;
			if (!outdated() && shown.screen === target && shown.room === roomOf(target)) return;
			// Two at once is one too many for a phone, so the last change ends
			// first; and a page about to be loaded again needs no new stage.
			let next: Raised | null = null;
			if (!leaving && !outdated() && !midway() && (spare || wanted() !== up)) {
				set({ moving: true });
				next = await other();
			}
			const again = shown.screen === 'battle' && target === 'battle' && !next;
			// Straight back into the room: nobody wants to watch a curtain.
			if (!again) {
				set({ moving: true });
				await stage?.pour();
			}
			if (next) change(next);
			const now = get();
			if (outdated()) {
				remember(now.target);
				location.reload();
				return await new Promise(() => {});
			}
			set({ shown: { screen: now.target, state: now.state!, room: roomOf(now.target) } });
			arrived();
			if (!again) await new Promise((resolve) => setTimeout(resolve, DRAIN));
		}
	} finally {
		walking = false;
		if (get().moving) set({ moving: false });
	}
}

function arrived(): void {
	const { screen } = get().shown!;
	remember(screen);
	stage?.setScene(sceneOf(screen));
	if (screen === 'battle') {
		if (shownRoom !== rooms) fight?.enter();
		shownRoom = rooms;
	} else {
		stage?.setLayout(null);
		// Kept until now, so that the board stands while the metal covers it.
		if (get().state?.phase !== 'room') {
			fight = null;
			stage?.closeRoom();
		}
	}
	sound.mood(screen === 'battle' ? 'battle' : 'menu');
	if (screen !== 'home') guard();
	else if (history.state === PLACE) {
		// Home is the door: from here Back leaves, at the first press.
		retreating = true;
		history.back();
	}
}

function remember(screen: ScreenName): void {
	try {
		sessionStorage.setItem(PLACE, screen);
	} catch {
		// Storage can be shut; then a reload starts at the door.
	}
}

function remembered(): ScreenName {
	try {
		return (sessionStorage.getItem(PLACE) as ScreenName) ?? 'home';
	} catch {
		return 'home';
	}
}

// --- The room talks back. -----------------------------------------------------------

function heard(event: CoreEvent, room: Fight): void {
	sound.play(event, room);
	if (useSettings.getState().shake <= 0) return;
	const buzz = buzzFor(event);
	if (buzz) navigator.vibrate?.(buzz);
}

export function buzzFor(event: CoreEvent): number | number[] | null {
	if (event.t === 'clear' && (event.lines >= 4 || event.perfect)) return 35;
	if (event.t === 'broken') return [25, 30, 60];
	if (event.t === 'act' && event.intent === 'smash') return 70;
	return event.t === 'rise' ? 20 : null;
}

function paused(on: boolean): void {
	sound.mood(on ? 'menu' : 'battle');
	if (on) void core.flush();
}

function done(): void {
	take(core.call({ cmd: 'state' }).state, false);
}

// --- The browser's own Back. --------------------------------------------------------

// One entry is kept ahead of the page's own while there is somewhere in the
// game to go back to. Going back spends it and says Escape, which every
// screen already understands.
function guard(): void {
	if (history.state !== PLACE) history.pushState(PLACE, '');
}

function guardBack(): void {
	window.addEventListener('popstate', () => {
		const { shown } = get();
		if (retreating) {
			retreating = false;
			if (shown && shown.screen !== 'home') guard();
			return;
		}
		if (!shown || shown.screen === 'home') return;
		if (shown.screen === 'battle' && fight) {
			fight.pause();
		} else {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
		}
		guard();
	});
}
