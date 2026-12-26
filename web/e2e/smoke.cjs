// The built page, played: `npm run build` first, then `npm run e2e`.
// Pictures of whatever went wrong are left in e2e/out.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright');

const dist = path.join(__dirname, '..', 'dist');
// A step asked for by name has a corner of its own: several may run at once.
const out = path.join(__dirname, 'out', process.argv[2] ?? '.');
const types = {
	'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
	'.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.m4a': 'audio/mp4',
};
const MODES = ['daily', 'sprint', 'endless', 'rising', 'dig', 'bunker', 'duel'];
const PILOT = 7; // SS: quick enough not to keep anybody waiting.

function serve() {
	const server = http.createServer((request, response) => {
		const name = decodeURIComponent(new URL(request.url, 'http://x').pathname);
		const file = path.join(dist, name === '/' ? 'index.html' : name);
		if (!file.startsWith(dist) || !fs.existsSync(file)) return response.writeHead(404).end();
		response.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
		fs.createReadStream(file).pipe(response);
	});
	return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const ok = (what, that) => {
	if (!that) throw new Error(what);
};
const at = (page, screen, timeout = 30000) => page.waitForSelector(`[data-screen="${screen}"]:not([inert]):not([data-moving])`, { timeout });
// The game's own hands on itself, through the hook ?pilot leaves behind; a
// page opened without it is read off the screen instead.
const view = (page, name, i = 0) => page.evaluate(([n, k]) => window.forcetris.view(n, k), [name, i]);
const until = (page, name, wanted, timeout = 20000) =>
	page.waitForFunction(([n, w]) => window.forcetris?.view(n, 0) === w, [name, wanted], { timeout, polling: 50 });

async function open(browser, base, options = {}, query = '', stage = '2d') {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ko-KR', ...options });
	await context.addInitScript((view) => localStorage.setItem('forcetris.settings', JSON.stringify({ view })), stage);
	const page = await context.newPage();
	const noise = [];
	page.on('request', (request) => /stage3d|three/i.test(request.url()) && stage === '2d' && noise.push(`the flat stage fetched ${request.url()}`));
	page.on('pageerror', (error) => noise.push(`pageerror: ${error.message}`));
	page.on('console', (message) => message.type() === 'error' && noise.push(`console: ${message.text()}`));
	await page.goto(`${base}/${query}`);
	return { context, page, noise };
}

// The saves as they lie in the browser, read and written from outside the game.
const disk = (page) => page.evaluate(() => new Promise((resolve, reject) => {
	const asked = indexedDB.open('/game/data');
	asked.onerror = () => reject(asked.error);
	asked.onsuccess = () => {
		const store = asked.result.transaction('FILE_DATA').objectStore('FILE_DATA').get('/game/data/campaign.dat');
		store.onsuccess = () => (asked.result.close(), resolve(store.result ? new TextDecoder().decode(store.result.contents) : ''));
	};
}));
async function plant(browser, base, text) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ko-KR' });
	await context.addInitScript(() => localStorage.setItem('forcetris.settings', '{"view":"2d"}'));
	const outside = await context.newPage();
	await outside.goto(`${base}/icon.svg`);
	await outside.evaluate((bytes) => new Promise((resolve, reject) => {
		const asked = indexedDB.open('/game/data', 21);
		asked.onupgradeneeded = () => asked.result.createObjectStore('FILE_DATA').createIndex('timestamp', 'timestamp', { unique: false });
		asked.onerror = () => reject(asked.error);
		asked.onsuccess = () => {
			const deal = asked.result.transaction('FILE_DATA', 'readwrite');
			deal.objectStore('FILE_DATA').put({ timestamp: new Date(Date.now() - 60000), mode: 0o100666, contents: new Uint8Array(bytes) }, '/game/data/campaign.dat');
			deal.oncomplete = () => (asked.result.close(), resolve());
		};
	}), [...Buffer.from(text, 'latin1')]);
	const tab = async (before, arg) => {
		const page = await context.newPage();
		if (before) await page.addInitScript(before, arg);
		await page.goto(`${base}/?debug`);
		await at(page, 'home');
		return page;
	};
	return { context, outside, tab };
}
const send = (page, command) => page.evaluate((one) => window.forcetris.send(one), command);
const slag = (page) => page.evaluate(() => window.forcetris.state.slag);
const lives = (page) => page.evaluate(() => window.forcetris.state.run?.lives);
const hide = (page, hidden) => page.evaluate((on) => {
	Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
	document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const enterRoom = async (page) => {
	await page.evaluate(() => {
		const { send, state } = window.forcetris;
		send({ cmd: 'enter_node', node: state.run.map.find((node) => node.pickable && node.goal === 'fight').at });
	});
	await at(page, 'battle');
	await inHand(page);
};
const CLIMB = 'slag 500\nstage kindling 1\ndifficulty forged\nrun_chapter 0\nrun_seed 77\nrun_depth 0\nrun_lives 2\n';

// Past the countdown, with a piece to hold.
const inHand = (page) => page.waitForFunction(() => window.forcetris?.view('phase', 0) === 2 && window.forcetris.view('frame', 0) > 0 && window.forcetris.view('form', 0) >= 0, null, { timeout: 20000, polling: 50 });

async function newGame(page) {
	await at(page, 'home');
	await page.locator('[data-screen="home"] [data-main]').click();
	await at(page, 'battle');
}

// A browser that keeps nothing still plays.
async function shut(browser, base) {
	const context = await browser.newContext();
	await context.addInitScript(() => {
		for (const name of ['localStorage', 'sessionStorage', 'indexedDB'])
			Object.defineProperty(window, name, { get() { throw new DOMException('no', 'SecurityError'); } });
	});
	const page = await context.newPage();
	await page.goto(`${base}/`);
	await newGame(page);
	await context.close();
}

const steps = {
	// Home, start, a few pieces by hand, a reload, and then the pilot takes
	// the climb through its first rooms.
	async road(browser, base) {
		const { context, page, noise } = await open(browser, base, {}, '?debug&seed=5'); // One map, every time.
		try {
			await newGame(page);
			await inHand(page);
			ok('the first room shows its hints', await page.locator('text=꽂기').count());
			const from = await view(page, 'pieceCells');
			await page.keyboard.press('ArrowLeft');
			ok('left moves a column', (await view(page, 'pieceCells')) === from - 1);
			// Right pressed and let go over a left that never was: left goes on.
			await page.keyboard.down('ArrowLeft');
			await page.keyboard.down('ArrowRight');
			await page.keyboard.up('ArrowRight');
			await page.waitForFunction(() => Math.min(...[0, 2, 4, 6].map((i) => window.forcetris.view('pieceCells', i))) === 0, null, { timeout: 3000, polling: 50 });
			await page.keyboard.up('ArrowLeft');
			for (let i = 0; i < 3; i++) {
				const pieces = await view(page, 'pieces');
				await page.keyboard.press('Space');
				await page.waitForFunction((n) => window.forcetris.view('pieces', 0) > n, pieces, { timeout: 3000 });
			}
			await page.keyboard.press('Escape');
			await page.waitForFunction(() => window.forcetris.view('paused', 0) === 1);
			const frame = await view(page, 'frame');
			await page.waitForTimeout(300);
			ok('a pause stops the clock', (await view(page, 'frame')) === frame);
			await page.keyboard.press('Escape');
			await until(page, 'paused', 0);

			// ④ A reload lands on the climb it left, not at the front door.
			await page.goto(`${base}/?debug&pilot=${PILOT}&speed=6`);
			await at(page, 'map');
			for (let room = 0; room < 2; room++) {
				const door = await page.evaluate(() => {
					const open = window.forcetris.state.run.map.filter((node) => node.pickable);
					return (open.find((node) => node.kind === 'battle' && node.goal === 'fight') ?? open[0]).at;
				});
				await page.locator(`button[data-at="${door}"]`).click();
				await page.locator('[data-screen="map"] [data-main]').click();
				await page.waitForSelector('[data-screen]:not([inert]):not([data-screen="map"])');
				const where = await page.locator('[data-screen]').getAttribute('data-screen');
				ok('two fights to begin with, on this map', where === 'battle');
				await at(page, 'result', 60000);
				ok('the pilot wins', await page.locator('text=격파').count());
				await page.locator('[data-main]').click();
				await page.waitForSelector('[data-screen="draft"]:not([inert]), [data-screen="map"]:not([inert])');
				if (room === 0) ok('the first win deals a hand', await page.locator('[data-screen="draft"]').count());
				if (await page.locator('[data-screen="draft"]').count()) {
					await page.locator('[data-screen="draft"] button').first().click();
				}
				await at(page, 'map');
			}
			// The browser's own Back is the game's.
			await page.goBack();
			await at(page, 'home');
			ok(noise.join('\n'), !noise.length);
			await shut(browser, base);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'road.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},

	// A whole chapter by the pilot, on a phone, by whichever doors it has not
	// been behind yet: ten rows of it, and a crown on the top one.
	async climb(browser, base) {
		const { context, outside } = await plant(browser, base, 'slag 500\nstage c1s1 2\nstage c1s8 1\ndifficulty mild\n');
		await outside.setViewportSize({ width: 390, height: 844 });
		const page = outside;
		const noise = [];
		page.on('pageerror', (error) => noise.push(`pageerror: ${error.message}`));
		page.on('console', (message) => message.type() === 'error' && noise.push(`console: ${message.text()}`));
		const seen = new Set();
		try {
			await page.goto(`${base}/?debug&seed=11&pilot=9&speed=12`);
			await at(page, 'home');
			await page.locator('[data-screen="home"] [data-main]').click();
			await at(page, 'map');
			await page.locator('[data-screen="map"] [role="radio"]').first().click();
			await page.locator('[data-screen="map"] [data-main]').click();
			await page.waitForFunction(() => window.forcetris.state.run && document.querySelector('[data-screen="map"]:not([inert]) [data-at]'), null, { timeout: 10000 });
			ok('ten rows', (await page.evaluate(() => window.forcetris.state.run.rows)) === 10);
			for (let step = 0; step < 90; step++) {
				const screen = await page.evaluate(() => document.querySelector('[data-screen]:not([inert]):not([data-moving])')?.dataset.screen);
				if (!screen) await page.waitForTimeout(50);
				else if (screen === 'map') {
					const door = await page.evaluate((been) => {
						const open = window.forcetris.state.run.map.filter((node) => node.pickable);
						const rare = ['elite', 'rush', 'bomb', 'vault', 'boss', 'miniboss'];
						return open.find((node) => rare.includes(node.kind) && !been.includes(node.kind)) ?? open.find((node) => rare.includes(node.kind)) ?? open[0];
					}, [...seen]);
					seen.add(door.kind);
					await page.locator(`button[data-at="${door.at}"]`).click();
					await page.locator('[data-screen="map"] [data-main]').click();
					await page.waitForSelector('[data-screen]:not([inert]):not([data-screen="map"]):not([data-moving])', { timeout: 30000 });
				} else if (screen === 'battle') {
					if (process.env.SHOTS && (await view(page, 'frame')) > 0) {
						const kind = await page.evaluate(() => window.forcetris.state.room?.kind);
						await page.waitForTimeout(Number(process.env.WAIT ?? 700));
						await page.screenshot({ path: path.join(process.env.SHOTS, `${step}-${kind}.png`) });
					}
					await page.waitForSelector('[data-screen]:not([inert]):not([data-screen="battle"]):not([data-moving])', { timeout: 90000 });
				} else if (screen === 'result' || screen === 'draft') {
					const over = await page.evaluate(() => window.forcetris.state.run?.active === false || !window.forcetris.state.run);
					if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${step}-${screen}.png`) });
					if (screen === 'result' && over) break;
					if (screen === 'result') await page.locator('[data-screen="result"] [data-main]').click();
					else await send(page, { cmd: 'draft_take', at: 0 });
					await page.waitForTimeout(400);
				} else if (screen === 'forge' || screen === 'event') {
					await send(page, { cmd: 'leave_visit' });
					await page.waitForTimeout(400);
				} else break;
			}
			const rows = await page.evaluate(() => window.forcetris.state.result?.verdict?.rows ?? window.forcetris.state.verdict?.rows);
			ok(`the crown fell, after ${[...seen].join(', ')}: ${rows}`, seen.has('boss') && seen.has('miniboss') && rows === 10);
			ok(`something new on the way, of ${[...seen].join(', ')}`, ['elite', 'rush', 'bomb', 'vault'].filter((kind) => seen.has(kind)).length >= 2);
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'climb.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},

	// The deep stage, small enough for a machine with no graphics card: the
	// first room by the pilot, and then the door out of it.
	async deep(browser, base) {
		const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
		const { context, page, noise } = await open(browser, base, phone, `?debug&steady&ratio=0.3&pilot=${PILOT}&speed=3`, '3d');
		try {
			await newGame(page);
			ok('the deep stage is up', (await page.evaluate(() => window.forcetris.stage)) === '3d');
			// Out to the settings, another stage picked, and back: the room goes
			// on where it was, on what it began on, with nothing left over it.
			await inHand(page);
			await page.keyboard.press('Escape');
			await page.locator('main main button').filter({ hasText: /설정|Settings/ }).click();
			await at(page, 'settings');
			await page.locator('text="2D"').click();
			await page.locator('[data-screen="settings"] header button').first().click();
			await at(page, 'battle');
			await page.waitForFunction(() => document.querySelector('.stage-front').style.visibility === 'hidden', null, { timeout: 8000 });
			ok('a room under way keeps its stage', (await page.evaluate(() => window.forcetris.stage)) === '3d');
			await page.locator('main main button').first().click();
			await at(page, 'result', 90000);
			ok('the pilot wins', await page.locator('text=격파').count());
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'deep.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},

	// A machine that cannot keep it up plays the room out as it is, and finds
	// the flat stage behind the next door and at every start after.
	// Every kind of company a room can hold, on the deep stage, on both shapes of
	// page: it opens, something happens in it, and nothing breaks.
	async casts(browser, base) {
		await Promise.all([{ width: 1280, height: 800 }, { width: 390, height: 844 }].map(async (viewport) => {
			const { context, page, noise } = await open(browser, base, { viewport }, '?debug', '3d');
			try {
				for (const [scene, fire] of [['pack', 'tspin'], ['duel', 'quad'], ['sprint', 'double'], ['boss', 'broken']]) {
					await page.goto(`${base}/?lab=battle&stage=3d&ratio=0.12&hang=0&case=${scene}&fire=${fire}&t=0.4`);
					await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 90000 }).catch(() => noise.push(`${scene} never came up at ${viewport.width}`));
					ok(noise.join('\n'), !noise.length);
				}
			} catch (error) {
				await page.screenshot({ path: path.join(out, 'casts.png') });
				throw Object.assign(error, { noise });
			} finally {
				await context.close();
			}
		}));
	},
	async worn(browser, base) {
		const { context, page, noise } = await open(browser, base, { viewport: { width: 390, height: 700 } }, '?debug&ratio=0.5', 'auto');
		const name = () => page.evaluate(() => window.forcetris.stage);
		try {
			await at(page, 'home', 60000);
			ok('it begins on the deep one', (await name()) === '3d');
			await page.evaluate(() => window.forcetris.play('endless'));
			await at(page, 'battle');
			// Told, not waited for: how slow this machine is must not decide it.
			await page.evaluate(() => window.forcetris.tire());
			ok('it is remembered', await page.evaluate(() => Number(localStorage.getItem('forcetris.flat')) > 0));
			ok('never in the middle of a fight', (await name()) === '3d');
			await page.evaluate(() => window.forcetris.leave());
			await at(page, 'quick', 30000);
			ok('the next door is flat', (await name()) === '2d');
			await page.goto(`${base}/?debug`);
			await page.waitForFunction(() => window.forcetris?.stage === '2d', null, { timeout: 30000 });
			// Asked for by name, it comes back, whatever was remembered.
			await at(page, 'quick');
			await page.keyboard.press('Escape');
			await at(page, 'home');
			await page.locator('[data-screen="home"] >> text=설정').click();
			await at(page, 'settings');
			await page.locator('text="3D"').click();
			await page.keyboard.press('Escape');
			await at(page, 'home', 60000);
			await page.waitForFunction(() => window.forcetris.stage === '3d', null, { timeout: 30000 }).catch(() => page.evaluate(() => window.forcetris.play('endless')));
			await page.waitForFunction(() => window.forcetris.stage === '3d', null, { timeout: 30000 });
			// The card takes the picture away in the middle of a room and keeps
			// it: another stage is put up, and the room is still the same room.
			if ((await page.evaluate(() => document.querySelector('[data-screen]').dataset.screen)) !== 'battle') await page.evaluate(() => window.forcetris.play('endless'));
			await inHand(page);
			await page.keyboard.press('Space');
			await page.waitForFunction(() => window.forcetris.view('pieces', 0) === 1, null, { timeout: 10000 });
			await page.evaluate(() => {
				window.old = document.querySelector('canvas[aria-hidden]:not(.stage-front)');
				window.old.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
			});
			await page.waitForFunction(() => !window.old.isConnected, null, { timeout: 60000 });
			ok('a lost picture is replaced, the room kept', (await view(page, 'pieces')) === 1 && (await view(page, 'paused')) === 1);
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'worn.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},

	// ② Every quick mode, half a minute of its own time.
	// Left to itself, a page that loses the deep picture goes on with the flat
	// one, and the foe is there on it.
	async blind(browser, base) {
		const { context, page, noise } = await open(browser, base, {}, '?debug&ratio=0.4', 'auto');
		try {
			await newGame(page);
			await inHand(page);
			ok('it begins on the deep one', (await page.evaluate(() => window.forcetris.stage)) === '3d');
			await page.keyboard.press('Space');
			await page.waitForFunction(() => window.forcetris.view('pieces', 0) === 1, null, { timeout: 10000 });
			await page.evaluate(() => {
				window.old = document.querySelector('canvas[aria-hidden]:not(.stage-front)');
				window.old.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
			});
			await page.waitForFunction(() => !window.old.isConnected && window.forcetris.stage === '2d', null, { timeout: 60000 });
			ok('the room is kept', (await view(page, 'pieces')) === 1 && (await view(page, 'paused')) === 1);
			ok('the foe has a body', await page.locator('[data-foe="0"] [class*="art"] svg').count());
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'blind.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},
	async quick(browser, base) {
		const { context, page, noise } = await open(browser, base, {}, `?debug&pilot=${PILOT}&speed=10`);
		let mode = '';
		try {
			await at(page, 'home');
			for (mode of MODES) {
				await page.evaluate((m) => window.forcetris.play(m), mode);
				await at(page, 'battle');
				await page.waitForFunction(
					() => window.forcetris.view('frame', 0) >= 1500 || document.querySelector('[data-screen="result"]'),
					null,
					{ timeout: 40000, polling: 100 },
				);
				ok(`${mode}: ${noise.join('\n')}`, !noise.length);
				await page.evaluate(() => window.forcetris.leave());
				await at(page, 'quick');
			}
		} catch (error) {
			await page.screenshot({ path: path.join(out, `quick-${mode}.png`) });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},

	// ⑤ Nothing that was saved is lost: not to a read that fails, not to a tab
	// left open, not to a second save on the heels of the first.
	async saves(browser, base) {
		// The first `times` openings of the database fail.
		const refuse = (times) => {
			const open = IDBFactory.prototype.open;
			IDBFactory.prototype.open = function (...given) {
				if (times-- > 0) throw new DOMException('no', 'UnknownError');
				return open.apply(this, given);
			};
		};
		const one = await plant(browser, base, CLIMB);
		let page = await one.tab(refuse, 1);
		ok('a read that fails once is tried again', (await slag(page)) === 500 && !(await page.locator('[role=status]').count()));
		await page.close();
		page = await one.tab(refuse, 1000);
		ok('a read that keeps failing says so', await page.locator('[role=status]').count());
		await page.evaluate(() => (IDBFactory.prototype.open = Object.getPrototypeOf(indexedDB).open));
		await send(page, { cmd: 'new_run', chapter: 0, difficulty: 0 });
		await hide(page, true);
		await page.waitForTimeout(500);
		ok('and writes nothing over the save', (await disk(one.outside)) === CLIMB);
		await page.close();

		const old = await one.tab();
		const fighting = await one.tab();
		await enterRoom(fighting);
		const busy = await one.tab();
		await send(busy, { cmd: 'anvil_buy', id: 'wick' });
		await send(busy, { cmd: 'abandon_run' }); // Asked for while the first is being written.
		await busy.waitForTimeout(500);
		const [left, saved] = [await slag(busy), await disk(one.outside)];
		ok('the second of two saves is written too', left < 500 && saved.includes(`slag ${left}\n`) && !saved.includes('run_seed'));
		await hide(old, true);
		await old.waitForTimeout(500);
		ok('a tab that did nothing writes nothing', (await disk(one.outside)) === saved);
		await Promise.all([old.waitForNavigation(), hide(old, false)]);
		await at(old, 'home');
		ok('and opens again on the newer save', (await slag(old)) === left);

		await fighting.evaluate(() => window.dispatchEvent(new Event('focus')));
		await fighting.waitForSelector('[role=status]');
		await fighting.waitForTimeout(500);
		ok('a fight is not taken away', await fighting.locator('[data-screen="battle"]').count());
		await Promise.all([fighting.waitForNavigation(), send(fighting, { cmd: 'leave_room' })]);
		await at(fighting, 'map');
		ok('but its end does not go over the newer save', (await slag(fighting)) === left && (await disk(one.outside)) === saved);
		// Saved and gone in the same breath.
		const last = await one.tab();
		await last.evaluate((url) => {
			window.forcetris.send({ cmd: 'new_run', chapter: 0, difficulty: 1 });
			location.href = url;
		}, `${base}/icon.svg`);
		const next = await one.tab();
		ok('a save made on the way out is there next time', (await lives(next)) === 3);
		await one.context.close();

		const odd = await plant(browser, base, 'slag 5\nstage kind\xe9ing 1\n');
		ok('a save with broken bytes opens', (await slag(await odd.tab())) === 5);
		await odd.context.close();
	},

	// ⑥ One press is one press, however fast or long.
	async presses(browser, base) {
		const { context, tab } = await plant(browser, base, CLIMB);
		const page = await tab();
		await enterRoom(page);
		await page.keyboard.press('Escape');
		// To the settings and back: the room stands still, the metal must not.
		await page.locator('main main button').filter({ hasText: /설정|Settings/ }).click();
		await at(page, 'settings');
		await page.locator('[data-screen="settings"] header button').first().click();
		await at(page, 'battle');
		await page.waitForFunction(() => document.querySelector('.stage-front').style.visibility === 'hidden', null, { timeout: 4000 });
		ok('a paused room comes back into sight', await page.locator('main main').count());
		// Enter held down on the button that costs a life.
		const again = page.locator('main main button').nth(1);
		await again.focus();
		for (let i = 0; i < 25; i++) await page.keyboard.down('Enter'), await page.waitForTimeout(30);
		await page.keyboard.up('Enter');
		ok('holding Enter does not give a life away', (await lives(page)) === 2);
		await again.blur(); // Which takes the question back.
		await again.dblclick();
		ok('nor does a double click', (await lives(page)) === 2);
		await page.waitForTimeout(450);
		await again.click();
		ok('asked and answered does', (await lives(page)) === 1);
		await inHand(page);
		while (await page.evaluate(() => window.forcetris.view('phase', 0) === 2)) await page.keyboard.press('Space'), await page.waitForTimeout(40);
		await at(page, 'result');
		await page.keyboard.press('Enter');
		await page.waitForTimeout(80);
		await page.keyboard.press('Enter');
		await at(page, 'battle');
		ok('Enter twice on a loss is one more try', (await lives(page)) === 0 && (await page.evaluate(() => window.forcetris.state.phase)) === 'room');
		await context.close();
	},

	// Somebody rich: no number breaks in two or runs out of its place.
	async numbers(browser, base) {
		const { context, tab } = await plant(browser, base, `${CLIMB.replace('slag 500', 'slag 1234567')}run_embers 98765\n`);
		const page = await tab();
		const odd = () => page.evaluate(() => {
			const found = [];
			const words = document.createTreeWalker(document.querySelector('[data-screen]'), NodeFilter.SHOW_TEXT);
			while (words.nextNode()) {
				const { data, parentElement } = words.currentNode;
				if (!/^[+−×]?\d[\d,.:]*$/.test(data.trim()) || !parentElement.checkVisibility({ opacityProperty: true })) continue;
				const range = document.createRange();
				range.selectNodeContents(words.currentNode);
				const box = range.getBoundingClientRect();
				const line = Number.parseFloat(getComputedStyle(parentElement).fontSize);
				if (!box.width) continue;
				if (box.height > line * 1.9 || box.left < -1 || box.right > innerWidth + 1) found.push(`${data} ${Math.round(box.width)}x${Math.round(box.height)} at ${Math.round(box.left)}`);
			}
			return found;
		});
		for (const [width, height] of [[1280, 800], [900, 640], [1600, 830], [390, 844], [360, 640]]) {
			await page.setViewportSize({ width, height });
			for (const screen of ['home', 'anvil', 'map', 'records', 'quick']) {
				await page.evaluate((to) => window.forcetris.go(to), screen);
				await at(page, screen);
				await page.waitForTimeout(450);
				const found = await odd();
				if (found.length) await page.screenshot({ path: path.join(out, 'numbers.png') });
				ok(`${screen} at ${width}x${height}: ${found.join('; ')}`, !found.length);
			}
		}
		await context.close();
	},

	// A battle log: asked for in the settings, handed over where a fight was
	// lost, still whole after a reload, and good enough to play it all again.
	async log(browser, base) {
		const { context, page, noise } = await open(browser, base, { acceptDownloads: true }, '?debug&seed=8');
		// Once only, or every reload would forget what was switched on.
		await context.addInitScript(() => localStorage.setItem('forcetris.settings', '{"view":"2d","log":true}'));
		const button = page.locator('[data-screen] button').filter({ hasText: '전투 기록 꺼내기' });
		const take = async (name) => {
			const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
			ok(`a file by its date: ${file.suggestedFilename()}`, /^forcetris-\d{4}-\d{4}\.json$/.test(file.suggestedFilename()));
			const to = path.join(out, name);
			await file.saveAs(to);
			const played = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'replay.mjs'), to], { encoding: 'utf8' });
			ok(`the same keys are the same games:\n${played.stdout}${played.stderr}`, played.status === 0);
			return { ...JSON.parse(fs.readFileSync(to, 'utf8')), played: played.stdout };
		};
		// Hands that know nothing, but use all of the keys and never let up.
		const mash = async () => {
			const keys = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'KeyZ', 'ArrowUp', 'KeyA', 'KeyC'];
			for (let i = 0; await page.evaluate(() => window.forcetris.view('phase', 0) === 2); i++) {
				const key = keys[(i * 5 + (i >> 3)) % keys.length];
				await page.keyboard.down(key);
				await page.waitForTimeout(i % 3 === 0 ? 170 : 15);
				await page.keyboard.up(key);
				if (i % 2) await page.keyboard.press('Space');
			}
		};
		try {
			await at(page, 'home');
			await page.locator('[data-screen="home"] >> text=설정').click();
			await at(page, 'settings');
			await page.locator('[role="switch"]').filter({ hasText: '전투 기록' }).click();
			ok('nothing to hand over yet', !(await button.count()));
			await page.keyboard.press('Escape');
			await newGame(page);
			await inHand(page);
			await page.keyboard.press('ArrowLeft');
			// A pause, and another hand picked in the middle of it.
			await page.keyboard.press('Escape');
			await page.locator('main main button').filter({ hasText: /설정|Settings/ }).click();
			await at(page, 'settings');
			await page.locator('text="빠름"').click();
			await page.locator('[data-screen="settings"] header button').first().click();
			await at(page, 'battle');
			await page.keyboard.press('Escape');
			await until(page, 'paused', 0);
			await mash();
			await at(page, 'result');
			const first = await take('first.json');
			const [room] = first.story;
			ok('one room, lost, with every key in it', first.story.length === 1 && room.result.won === false && room.acts.length > 40);
			ok('and how late each was', room.acts.filter(([, what, how]) => typeof what === 'number' && how === 1).every(([, , , late]) => late >= 0 && late < 1000));
			ok('and the hand that was changed', room.acts.some(([, what]) => what.cmd === 'handling'));
			ok('and what it was played on', first.head.device.browser && room.view === '2d' && room.pictures.count > 60);
			// Once more, and the page goes away in the middle of it.
			await page.locator('[data-main]').click();
			await at(page, 'battle');
			await inHand(page);
			for (let i = 0; i < 4; i++) await page.keyboard.press('Space'), await page.waitForTimeout(60);
			await page.goto(`${base}/?debug`);
			await at(page, 'map');
			await page.keyboard.press('Escape');
			await at(page, 'home');
			// A quick game on the side is a log of its own, and not the climb's.
			await page.evaluate(() => window.forcetris.play('endless'));
			await at(page, 'battle');
			await inHand(page);
			await mash();
			await at(page, 'result');
			const aside = await take('aside.json');
			ok('a quick game by itself', aside.story.length === 1 && aside.story[0].room.mode === 'endless');
			await page.goto(`${base}/?debug`);
			await at(page, 'map');
			await page.keyboard.press('Escape');
			await at(page, 'home');
			await page.locator('[data-screen="home"] >> text=설정').click();
			await at(page, 'settings');
			const climb = await take('climb.json');
			ok('the climb is whole after two reloads', climb.story.length === 2 && climb.story[0].result && !climb.story[1].result && climb.story[1].acts.length >= 4);
			await page.locator('[role="switch"]').filter({ hasText: '전투 기록' }).click();
			ok('switched off, it is gone', !(await button.count()));
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'log.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},

	// A room won in one browser, and answered in another out of nothing but the
	// link: on a phone, half way up a climb of its own.
	async dare(browser, base) {
		const { context, page, noise } = await open(browser, base, {}, `?debug&seed=5&pilot=${PILOT}&speed=10`);
		const other = await plant(browser, base, CLIMB);
		const theirs = other.outside;
		theirs.on('pageerror', (error) => noise.push(`pageerror: ${error.message}`));
		theirs.on('console', (message) => message.type() === 'error' && noise.push(`console: ${message.text()}`));
		const dare = () => theirs.evaluate(() => window.forcetris.state.dare);
		const run = () => theirs.evaluate(() => JSON.stringify(window.forcetris.state.run));
		const query = `?debug&pilot=9&speed=10`;
		try {
			await newGame(page);
			await at(page, 'result', 90000);
			const { code, seconds } = await page.evaluate(() => window.forcetris.state.result);
			ok(`a won room has a code: ${code}`, /^[A-Za-z0-9_-]{1,300}$/.test(code));
			ok('and a button to send it with', await page.locator('[data-screen="result"] button').filter({ hasText: '도전장' }).count());

			await theirs.setViewportSize({ width: 390, height: 844 });
			await theirs.goto(`${base}/${query}`);
			await at(theirs, 'home');
			const [climb, saved] = [await run(), await disk(theirs)];
			// Put in the address of a page that is open already.
			await theirs.evaluate((hash) => (location.hash = hash), `d=${code}.${encodeURIComponent('민지')}`);
			await at(theirs, 'dare');
			ok('it says whose it is', await theirs.locator('h1', { hasText: '민지의 도전장' }).count());
			ok('against the very mark', Math.abs((await dare()).mark - seconds) < 0.011);
			await theirs.reload();
			await at(theirs, 'dare');
			await theirs.locator('[data-screen="dare"] [data-main]').click();
			await at(theirs, 'battle');
			ok('the room knows what it is', await theirs.evaluate(() => window.forcetris.state.room.dare));
			await at(theirs, 'result', 90000);
			const { dared, slag: gained } = await theirs.evaluate(() => window.forcetris.state.result);
			ok('both marks are there', dared && Math.abs(dared.theirs - seconds) < 0.011 && gained === 0);
			await theirs.locator('[data-screen="result"] button').filter({ hasText: /^홈$/ }).click();
			await at(theirs, 'home');
			ok('the link is put away', !(await dare()) && !(await theirs.evaluate(() => location.hash)));
			ok('and the climb is where it was', (await run()) === climb && (await disk(theirs)) === saved);

			// One cut short on the way says so, at the door.
			await theirs.goto(`${base}/icon.svg`);
			await theirs.goto(`${base}/${query}#d=${code.slice(0, -3)}.x`);
			await at(theirs, 'home');
			ok('a broken one is turned away', (await theirs.locator('[role=alert]').count()) && !(await theirs.evaluate(() => location.hash)));
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'dare-sent.png') });
			await theirs.screenshot({ path: path.join(out, 'dare.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
			await other.context.close();
		}
	},

	// ③ A thumb on a phone.
	// A tablet with a keyboard clipped on: it says it is made for thumbs, and
	// may not say which key was pressed.
	async tablet(browser, base) {
		const { context, page, noise } = await open(browser, base, { viewport: { width: 1280, height: 752 }, hasTouch: true, isMobile: true }, '?debug');
		try {
			await at(page, 'home');
			ok('it does say so', await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
			await page.evaluate(() => window.forcetris.go('settings'));
			await at(page, 'settings');
			const cap = page.locator('[aria-label^="꽂기 2"]');
			await cap.tap();
			await page.keyboard.press('KeyG');
			ok('a key can be bound', /: G$/.test(await cap.getAttribute('aria-label')));
			await page.evaluate(() => window.forcetris.go('home'));
			await at(page, 'home');
			await newGame(page);
			await inHand(page);
			ok('the hints are for keys', (await page.locator('main kbd').count()) > 3);
			await page.keyboard.press('KeyG');
			await until(page, 'pieces', 1);
			await page.waitForTimeout(400);
			await page.evaluate(() => {
				for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, { key: ' ', keyCode: 32, bubbles: true, cancelable: true }));
			});
			await until(page, 'pieces', 2);
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'tablet.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},

	async touch(browser, base) {
		const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
		const { context, page, noise } = await open(browser, base, phone, '?debug');
		try {
			await newGame(page);
			await inHand(page);
			const client = await context.newCDPSession(page);
			const touch = (type, x, y) =>
				client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
			const drag = async (x0, y0, x1, y1, ms) => {
				await touch('touchStart', x0, y0);
				const n = Math.max(2, Math.round(ms / 16));
				for (let i = 1; i <= n; i++) {
					await touch('touchMove', x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
					await page.waitForTimeout(ms / n);
				}
				await touch('touchEnd', x1, y1);
			};
			const left = async () => {
				const cells = await page.evaluate(() => [0, 2, 4, 6].map((i) => window.forcetris.view('pieceCells', i)));
				return Math.min(...cells);
			};
			const cell = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.querySelector('main')).getPropertyValue('--cell')));
			const x = await left();
			await drag(200, 500, 200 - cell * 2.1, 503, 240);
			ok('two columns of drag are two columns', (await left()) === x - 2);
			const state = await view(page, 'pieceState');
			const form = await view(page, 'form');
			// Sent together: a slow machine must not turn a tap into a long press.
			await Promise.all([touch('touchStart', 280, 520), touch('touchEnd', 280, 520)]);
			await page.waitForTimeout(100);
			ok('a tap turns the piece', form === 1 || (await view(page, 'pieceState')) !== state);
			ok('nothing has been dropped yet', (await view(page, 'pieces')) === 0);
			await drag(210, 400, 214, 580, 70);
			await page.waitForFunction(() => window.forcetris.view('pieces', 0) === 1, null, { timeout: 3000 });
			ok('the page does not scroll sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
			ok(noise.join('\n'), !noise.length);
		} catch (error) {
			await page.screenshot({ path: path.join(out, 'touch.png') });
			throw Object.assign(error, { noise });
		} finally {
			await context.close();
		}
	},
};

(async () => {
	ok('no build in dist: run `npm run build` first', fs.existsSync(path.join(dist, 'index.html')));
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(out, { recursive: true });
	const server = await serve();
	const base = `http://127.0.0.1:${server.address().port}`;
	const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
	const only = process.argv[2];
	let bad = 0;
	for (const [name, step] of Object.entries(steps)) {
		if (only && only !== name) continue;
		const start = Date.now();
		try {
			await step(browser, base);
			console.log(`ok    ${name}  ${((Date.now() - start) / 1000).toFixed(1)}s`);
		} catch (error) {
			bad++;
			console.log(`FAIL  ${name}  ${error.message}`);
			for (const line of error.noise ?? []) console.log(`      ${line}`);
		}
	}
	await browser.close();
	server.close();
	if (!bad) fs.rmSync(out, { recursive: true, force: true });
	process.exit(bad ? 1 : 0);
})();
