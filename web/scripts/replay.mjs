// A battle log, read and played over again: `node scripts/replay.mjs log.json`.
//
// Every room is opened once more out of its kit, given the same keys at the
// same ms, and has to come out as the log says it did. What it prints is
// what somebody looking into "that was too easy" or "that felt late" wants to
// see first. Needs the core of the build the log is from (`npm run core`).
// Leaves with 1 when a room did not come out the same.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = process.argv[2];
if (!file) {
	console.error('usage: node scripts/replay.mjs <battle log>');
	process.exit(2);
}
const { head, story } = JSON.parse(fs.readFileSync(file, 'utf8'));
if (head.version !== 2) {
	console.error(`version ${head.version} of the log: use the script of the build it is from`);
	process.exit(2);
}
const wasm = new URL('../src/core/wasm/', import.meta.url);
const { default: create } = await import(new URL('forcetris_web.mjs', wasm));
const core = await create({ locateFile: (name) => fileURLToPath(new URL(name, wasm)) });
core.FS.mkdirTree('/replay/data');
core.cwrap('fc_boot', 'number', ['string', 'number'])('/replay', 1);
const raw = core.cwrap('fc_call', 'string', ['string']);
const call = (command) => JSON.parse(raw(JSON.stringify(command)));
const key = core.cwrap('fc_key', null, ['number', 'number']);
const carry = core.cwrap('fc_carry', null, ['number']);
const run = core.cwrap('fc_run', 'number', ['number']);
const events = core.cwrap('fc_events', 'string', []);

// What the room was, and what a rebuilt one cannot know: it pays nothing.
const FIELDS = ['won', 'seconds', 'lines', 'pieces', 'score', 'attack', 'damage', 'bestHit', 'breaks', 'maxCombo'];

function replay(entry) {
	call({ cmd: 'leave_room' });
	call({ cmd: 'handling', handling: entry.handling });
	const { ok, error } = call({ cmd: 'rebuild', kit: entry.room.kit });
	if (!ok) return `will not open: ${error}`;
	events();
	const told = [];
	let now = 0;
	const hear = () => {
		for (const event of JSON.parse(events())) if (event.t !== 'cue') told.push(JSON.stringify([now, event]));
	};
	const until = (ms) => {
		while (now < ms) {
			const ran = run(ms - now);
			if (!ran) return;
			now += ran;
			hear();
		}
	};
	for (const [at, what, how] of entry.acts) {
		until(at);
		if (typeof what === 'object') call(what);
		else if (how === 2) carry(what);
		else key(what, how);
		hear();
	}
	until(entry.ms);
	const was = entry.events.map((one) => JSON.stringify(one));
	const odd = was.findIndex((one, i) => one !== told[i]);
	if (odd >= 0) return `differs from ${entry.events[odd][0]} ms: ${was[odd]} / ${told[odd]}`;
	if (told.length > was.length) return `goes on past the log: ${told[was.length]}`;
	const { result } = call({ cmd: 'state' }).state;
	if (!entry.result || !result) return 'same';
	const off = FIELDS.filter((field) => entry.result[field] !== result[field]);
	return off.length ? `ends otherwise: ${off.map((field) => `${field} ${entry.result[field]} / ${result[field]}`).join(', ')}` : 'same';
}

const part = (list, share) => list.length ? list.toSorted((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))] : NaN;
const spread = (list) => list.length ? `${part(list, 0.5)} / ${part(list, 0.95)} / ${part(list, 1)}` : '-';
const sum = (list) => list.reduce((all, one) => all + one, 0);

console.log(`${head.device.painter || 'no graphics card named'} · ${head.device.cores} cores · ${head.device.page.join('x')} at x${head.device.ratio}`);
console.log(head.device.browser);
let wrong = 0;
for (const entry of story) {
	if (entry.t === 'step') {
		const { cmd, ...how } = entry.did;
		const hand = entry.from?.offers ? ` out of ${entry.from.offers.join(', ')}` : '';
		console.log(`  - ${cmd} ${Object.values(how).join(' ')}${hand}`);
		continue;
	}
	const { room, run, result, handling, pictures } = entry;
	const took = (kind) => entry.events.filter(([, event]) => event.t === kind).map(([, event]) => event);
	const hits = took('damage');
	const by = Object.entries(Object.groupBy(hits, (hit) => hit.from)).map(([from, all]) => `${from} ${sum(all.map((hit) => hit.amount))}`);
	const downs = entry.acts.filter(([, what, how]) => typeof what === 'number' && how === 1);
	const how = !room.kit || !entry.acts.length ? 'not played over' : replay(entry);
	if (how !== 'same' && how !== 'not played over') wrong++;
	console.log(`\n${room.stage || room.mode} · ${room.kind}${room.rule && ` · ${room.rule}`} · blaze ${room.blaze} · ${room.weapon || 'no weapon'} · [${room.tempers.join(', ')}]${run ? ` · lives ${run.lives}` : ''}`);
	console.log(`  ${result ? (result.won ? 'won' : 'lost') : 'left'} in ${(entry.ms / 1000).toFixed(1)}s (par ${room.par}) · foes ${room.foes.map((foe) => foe.maxHp).join('+')}${room.queue.length ? ` then ${room.queue.length}` : ''} · ${result ? `${result.pieces} pieces, ${result.pps.toFixed(2)} pps, stars ${result.starMarks.map(Number).join('')}${result.blaze ? `, blaze ${result.blaze.from} → ${result.blaze.to}` : ''}` : ''}`);
	console.log(`  damage: ${by.join(', ') || '-'} · rows taken: ${sum(took('rise').map((event) => event.rows ?? 1))} · foe moves: ${took('act').map((event) => event.intent).join(' ') || '-'}`);
	console.log(`  keys (ms, half / 95% / worst): to the core ${spread(downs.map((act) => act[3]).filter((ms) => ms >= 0))} · onto a picture ${spread(downs.map((act) => act[4]).filter((ms) => ms >= 0))}`);
	console.log(`  ${entry.view}, ${pictures.count} pictures, up to ${head.gaps.join('/')}/more ms: ${pictures.gaps.join('/')} · page work ${(pictures.work / Math.max(1, pictures.count)).toFixed(1)} ms, worst ${pictures.worst}${pictures.card ? ` · graphics card on time/one/more behind ${pictures.card.behind.join('/')}, about ${(pictures.card.took / Math.max(1, sum(pictures.card.behind))).toFixed(1)} ms, given up ${pictures.card.tier}` : ''} · DAS ${handling.das} ARR ${handling.arr} SDF ${handling.sdf}`);
	console.log(`  build ${entry.build}, played over: ${how}`);
}
process.exit(wrong ? 1 : 0);
