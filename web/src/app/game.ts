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
import { readDare, useDare } from './dare';
import { painterOf } from './device';
import { battleLog } from './log';
import { placeOf, sceneOf, settle } from './route';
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
	trouble: 'core' | 'stage' | 'gone' | 'crash' | null;
	state: CoreState | null;
	target: ScreenName; // Where we are going...
	shown: Shown | null; // ...and what is still on the page.
	moving: boolean; // Metal is on the page, coming or going.
	keeping: Keeping; // How the saves are doing.
	stand: number; // Which stage is up: another number for every one that was,
	deep: boolean; //   and whether it is one that can paint a foe for the page.
}

export const useGame = create<GameStore>(() => ({
	status: 'loading',
	trouble: null,
	state: null,
	target: 'home',
	shown: null,
	moving: false,
	keeping: 'safe',
	stand: 0,
	deep: false,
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
let read = ''; // The link behind the challenge on the table.
let unread = ''; // One that came while a room was being fought.

export const theFight = () => fight;
export const theStage = () => stage;

const { getState: get, setState: set } = useGame;

// For the labs, which have pages to show and no game under them.
export function lend(from: Stage, name: StageName): void {
	stage = from;
	chooseStage(name);
	set({ stand: get().stand + 1, deep: !!from.portrait });
}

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
		core = battleLog.listen(await loadCore(Number(query.get('seed')) || 0, kept));
		void battleLog.recall();
	} catch (error) {
		return fail('core', error);
	}
	try {
		up = await picture;
		stage = up.stage;
		chooseStage(up.name);
		set({ stand: 1, deep: !!stage.portrait });
	} catch (error) {
		return fail('stage', error);
	}
	core.call({ cmd: 'handling', handling: useSettings.getState().handling });
	if (pilot !== null) core.call({ cmd: 'autopilot', rank: Number(pilot) });
	const dared = unfold(location.hash);
	const { state } = core.call({ cmd: 'state' });
	const target = settle(dared ?? remembered(), state);
	set({ status: 'ready', state, target, shown: { screen: target, state, room: 0 } });
	arrived();
	if (up.lost) void bereft(up);
	sound.volumes(useSettings.getState());
	useSettings.subscribe((now, before) => {
		stage?.setOptions(sight());
		// Asked for, it is tried again.
		if (now.view !== before.view) {
			hopeless = false;
			losses = 0;
		}
		// Built behind the settings, so that it is there at the next door.
		if (wanted() !== up?.name && !midway()) void prepare();
		sound.volumes(now);
		if (before.log && !now.log) battleLog.forget();
	});
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) {
			fight?.pause();
			battleLog.keep();
			void core.flush(true);
		} else void core.look();
		sound.asleep(document.hidden);
	});
	window.addEventListener('pagehide', () => {
		battleLog.keep();
		void core.flush(true);
	});
	// Back from another tab, or another window beside this one.
	window.addEventListener('pageshow', (event) => event.persisted && void core.look());
	window.addEventListener('focus', () => void core.look());
	window.addEventListener('blur', () => fight?.pause());
	guardBack();
	window.addEventListener('hashchange', () => heed(location.hash));
	if (query.has('debug')) {
		// What the end-to-end run reads the board through.
		Object.assign(window, {
			forcetris: {
				view: (name: FieldName, i = 0) => (get().state?.phase === 'idle' && fight ? fight.view : core.frame()).int(name, i),
				play: (mode: QuickMode) => (send({ cmd: 'quick', mode, rank: 2 }), go('battle')),
				leave: () => (send({ cmd: 'leave_room' }), go('quick')),
				send,
				go,
				get stage() {
					return up?.name;
				},
				tire: tired,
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
	lost: boolean; // Its picture has been taken away, and not given back.
}
let up: Raised | null = null;
let spare: Promise<Raised | null> | null = null;
let patience = 0; // ms the next door will still wait for the spare.
let hopeless = false; // The deep stage would not open at all.
let losses = 0; // Pictures taken away and not given back.
let unseen = false; // The stage that is up has not been shown the room yet.

const FETCH = 10000; // ms for the deep stage to come down the wire.
const DOOR = 1200; // ms a door waits for the stage behind it.
const GONE = 1500; // ms before a lost picture is given up on.
const TRIES = 3; // Times a new one is asked for before owning up.

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const wanted = (): StageName => (hopeless ? '2d' : pickStage(useSettings.getState().view, isFlat()));

// Asked before anything is fetched: without this there is nothing to fetch it for.
// A machine that would paint it all without a graphics card is let off too,
// unless the deep stage was asked for by name.
function deepEnough(): boolean {
	const picky = useSettings.getState().view === 'auto' && !new URLSearchParams(location.search).has('debug');
	const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: picky });
	if (!gl) return false;
	// Not every browser owns up to it. Some will at least say who paints.
	const painter = painterOf(gl);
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
	const box = document.createElement('div');
	box.style.cssText = `position:absolute;inset:0;visibility:${hidden ? 'hidden' : 'visible'}`;
	host.appendChild(box);
	const made: Raised = { name, box, lost: false, stage: null! };
	try {
		// The flat one is all there is without it. This one is not worth a page
		// that never opens.
		if (name === '3d') {
			await Promise.race([
				STAGES[name].load(),
				wait(FETCH).then(() => Promise.reject(new Error('too long on the way'))),
			]);
		}
		made.stage = await STAGES[name].open(box, sight(), {
			worn: (why) => (why === 'slow' ? tired() : void bereft(made)),
			back: () => {
				made.lost = false;
				if (made === up) box.style.visibility = 'visible';
			},
			...(query.has('debug') && { steady: query.has('steady'), ratio: Number(query.get('ratio')) || undefined }),
		});
		return made;
	} catch (error) {
		box.remove();
		if (name === '2d') throw error;
		console.info('forcetris: no 3d here,', error);
		hopeless = true;
		return raise('2d', hidden);
	}
}

// Never in the middle of a fight: it only decides what the next door opens on.
function tired(): void {
	if (useSettings.getState().view !== 'auto') return;
	setFlat();
	// Not built yet, that would cost it more pictures. But at hand.
	STAGES['2d'].load().catch(() => {});
}

// Most often it is back at once. If not, there is nothing left to look at, and
// no door to wait for: a new one is put in its place, room and all.
async function bereft(from: Raised): Promise<void> {
	from.lost = true;
	if (from !== up) return;
	from.box.style.visibility = 'hidden'; // Some browsers put a white page there.
	fight?.pause();
	// Only while somebody is looking. In a pocket it is taken away for good
	// reasons, and given back later.
	for (let left = GONE; left > 0; ) {
		await wait(250);
		if (!document.hidden) left -= 250;
	}
	while (walking) await wait(100);
	if (!from.lost || from !== up) return;
	if (useSettings.getState().view === 'auto') setFlat(false);
	if (losses > 1) hopeless = true;
	walking = true;
	try {
		let next: Raised | null = null;
		for (let i = 0; i < TRIES && !next && from.lost; i++) {
			if (i) await wait(2000 * i);
			while (document.hidden) await wait(250);
			fight?.pause(); // Nobody plays on in the dark.
			next = await prepare();
			spare = null;
		}
		if (!from.lost) return next ? strike(next) : undefined;
		// Better to say so than to leave them before an empty page.
		if (!next) return fail('gone', new Error('there is no other picture'));
		losses++;
		fight?.pause();
		await stage?.pour();
		change(next);
		const { shown } = get();
		dress();
		if (shown!.screen === 'battle') fight?.enter();
		else unseen = true;
		set({ shown: { ...shown! } });
	} finally {
		walking = false;
		void walk();
	}
}

function prepare(): Promise<Raised | null> {
	if (!spare) {
		patience = DOOR;
		spare = raise(wanted(), true).catch((error) => {
			console.warn('forcetris: stage', error);
			return null;
		});
	}
	return spare;
}

function strike({ stage: old, box }: Raised): void {
	old.destroy();
	box.remove();
}

// While the page is covered: the old stage goes on pouring, the new one is
// already standing under it.
function change(next: Raised): void {
	const old = up;
	leaving = stage;
	up = next;
	stage = next.stage;
	stage.setOptions(sight()); // They may have been changed since it was built.
	next.box.style.visibility = 'visible';
	chooseStage(next.name);
	set({ stand: get().stand + 1, deep: !!stage.portrait });
	if (next.lost) void bereft(next);
	setTimeout(() => {
		leaving = null;
		if (old) strike(old);
	}, DRAIN * 2);
}

// A room somebody has only stepped out of stays on the stage it began on.
const midway = () => rooms > 0 && shownRoom === rooms && get().state?.phase === 'room';

// The stage to change to at this door, if there is one ready. One still on its
// way is left for the next: nobody stands before a shut door for a picture.
// Somebody may also have changed their mind since it was begun.
async function other(hurry: boolean): Promise<Raised | null> {
	const coming = prepare();
	const made = await Promise.race([coming, wait(hurry ? 0 : patience).then(() => undefined)]);
	if (!hurry) patience = 0;
	if (made === undefined) return null;
	spare = null;
	if (!made || (made.name === wanted() && made.name !== up?.name)) return made;
	strike(made);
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
	const from = performance.now();
	try {
		if (fight && get().shown?.screen === 'battle') {
			fight.frame(now);
			// Only a pilot is ever in a hurry.
			for (let i = 1; i < speed; i++) fight?.advance(dt);
			battleLog.picture(now, performance.now() - from, up?.stage.strain);
		} else stage?.render(null, 1, Math.min(dt, 100) / 1000);
		leaving?.render(null, 1, Math.min(dt, 100) / 1000);
	} catch (error) {
		fail('crash', error);
	}
}

// --- Orders. --------------------------------------------------------------------

const ROOMS: Command['cmd'][] = ['first_run', 'enter_node', 'quick', 'retry', 'dare_go'];

export function send(command: Command): void {
	if (behind() && ROOMS.includes(command.cmd)) {
		// Not another room that cannot be kept.
		command = { cmd: get().state!.phase === 'idle' ? 'state' : 'leave_room' };
	}
	const reply = core.call(command);
	if (!reply.ok) console.info(`forcetris: ${command.cmd} refused, ${reply.error}`);
	if (command.cmd === 'dare_drop') forget();
	take(reply.state, reply.ok && ROOMS.includes(command.cmd));
}

function take(state: CoreState, entered: boolean): void {
	if (entered && state.phase === 'room' && state.room) {
		core.events(); // Nothing from the last room is news in this one.
		fight = new Fight(state.room, { core, get stage() { return stage; }, heard, paused, done });
		rooms++;
	}
	if (state.phase === 'idle') {
		fight?.leave();
		// After whatever the screen asks for in the same breath.
		if (unread) queueMicrotask(() => heed(unread));
	}
	const { shown, target: was } = get();
	const target = settle(was, state);
	const still = shown && shown.screen === target && shown.room === roomOf(target);
	// A screen on its way out keeps the state it was showing.
	set({ state, target, shown: still ? { ...shown, state } : shown });
	// A climb begun or given up on the map itself: the walls and the song change
	// under it.
	if (still && target !== 'battle' && placeOf(target, state) !== placeOf(target, shown.state)) {
		dress();
		sound.scene(target, state);
	}
	void walk();
}

export function go(screen: ScreenName): void {
	const { state } = get();
	if (!state) return;
	set({ target: settle(screen, state) });
	void walk();
}

// --- Challenges, out of the address. ----------------------------------------------

// Where a link leads: to its challenge, or home with a word about why not.
function unfold(hash: string): ScreenName | null {
	const letter = readDare(hash);
	if (!letter) return null;
	const { ok, error } = letter.code ? core.call({ cmd: 'dare', code: letter.code }) : { ok: false, error: 'bad_code' };
	read = hash;
	useDare.setState({ from: letter.from, refused: ok ? '' : error === 'old_code' ? error : 'bad_code' });
	if (ok) return 'dare';
	core.call({ cmd: 'dare_drop' });
	forget();
	return 'home';
}

// Nobody is called away from a room, or from how it ended.
function heed(hash: string): void {
	if (!readDare(hash)) return;
	const busy = get().state?.phase !== 'idle';
	unread = busy ? hash : '';
	if (busy) return;
	set({ target: unfold(hash) ?? get().target });
	take(core.call({ cmd: 'state' }).state, false);
}

// The address no longer says it, so a reload does not bring it back.
function forget(): void {
	if (read && location.hash === read) history.replaceState(history.state, '', location.pathname + location.search);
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
			// first; and a page about to be loaded again needs no new stage. One
			// more go at a room is no door: its clock is running already.
			const retry = shown.screen === 'battle' && target === 'battle';
			let next: Raised | null = null;
			if (!leaving && !outdated() && !midway() && (spare || wanted() !== up?.name)) {
				if (!retry) set({ moving: true });
				next = await other(retry);
			}
			const again = retry && !next;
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

// The walls behind what is shown.
function dress(): void {
	const { screen, state } = get().shown!;
	stage?.setScene(sceneOf(screen), placeOf(screen, state));
}

function arrived(): void {
	const { screen, state } = get().shown!;
	remember(screen);
	dress();
	if (screen === 'battle') {
		if (shownRoom !== rooms || unseen) fight?.enter();
		shownRoom = rooms;
		unseen = false;
	} else {
		stage?.setLayout(null);
		// Kept until now, so that the board stands while the metal covers it.
		if (get().state?.phase !== 'room') {
			fight = null;
			stage?.closeRoom();
		}
	}
	sound.scene(screen, state);
	if (screen !== 'home') useDare.setState({ refused: '' });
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
	if (event.t === 'boom') return [60, 40, 90];
	if (event.t === 'broken') return [25, 30, 60];
	if (event.t === 'act' && event.intent === 'smash') return 70;
	return event.t === 'rise' ? 20 : null;
}

function paused(on: boolean): void {
	sound.mood(on ? 'menu' : 'battle');
	if (!on) return;
	void core.flush();
	battleLog.keep(); // Whoever leaves in the middle has most often stopped first.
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
			// The entry under this one still has the link in it.
			if (!get().state?.dare) forget();
			if (shown && shown.screen !== 'home') guard();
			return;
		}
		if (!shown || shown.screen === 'home') return;
		// Not Back at all, but another link put in the address.
		if (location.hash !== read && readDare(location.hash)) return guard();
		if (shown.screen === 'battle' && fight) {
			fight.pause();
		} else {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
		}
		guard();
	});
}
