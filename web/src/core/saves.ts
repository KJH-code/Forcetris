// The saves between visits. The core keeps them as files; this carries them
// to and from IndexedDB, in the very shape the first web build left them:
// path -> { timestamp, mode, contents }.
//
// Three rules, and nobody loses a climb to this file:
//   a save that could not be read is never written over,
//   nothing is written that has not changed,
//   and a write goes through only onto the save this tab knows. If another
//   tab has moved it on, that one is the newer and it stays.
const VERSION = 21;
const STORE = 'FILE_DATA';
const NOTE = 'forcetris.late';
const PAUSES = [80, 200, 400]; // ms between the tries at a first read.
const PATIENCE = 4000; // ms before a read or a write that says nothing has failed.

export type Keeping =
	| 'safe'
	| 'shut' // Could not be read. Nothing will be written.
	| 'failing' // The last write did not go through; the next may.
	| 'behind'; // Another tab has saved since. Nothing will be written.

export interface Files {
	mkdirTree(path: string): void;
	readdir(path: string): string[];
	stat(path: string): { mode: number };
	isDir(mode: number): boolean;
	readFile(path: string): Uint8Array;
	writeFile(path: string, contents: Uint8Array): void;
	unlink(path: string): void;
}
interface Entry {
	timestamp: Date;
	mode: number;
	contents?: Uint8Array;
}
type Times = Map<string, number>;
type Held = Map<string, Uint8Array | null>;
// A write the page may not live to see through, left where leaving is no
// hurry. It holds only onto the very save it was made on.
interface Note {
	onto: [string, number][][];
	put: [string, string | null][];
	gone: string[];
}

const same = (a: Times, b: Times) => a.size === b.size && [...a].every(([path, time]) => b.get(path) === time);
const alike = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const answered = <T>(work: Promise<T>) => {
	// In small steps. One long wait could end while the page was busy with
	// something else, ahead of an answer that had long been at the door.
	const silence = async () => {
		for (let left = PATIENCE; left > 0; left -= 250) await wait(250);
		throw new Error('no answer');
	};
	return Promise.race([work, silence()]);
};

export class Saves {
	private keeping: Keeping = 'safe';
	private db: IDBDatabase | null = null;
	private times: Times = new Map(); // Everything in the database, as this tab last knew it.
	// The same once the write on its way is through. Kept when that one fails:
	// a connection cut at the wrong moment reports as lost what went in.
	private coming: { times: Times; kept: Held } | null = null;
	private kept: Held = new Map(); // And what it held; null for a folder.
	private writing: Promise<void> | null = null;
	private again = false;

	constructor(
		private readonly files: Files,
		private readonly root: string, // The folder, and the name of the database.
		private readonly tell: (keeping: Keeping) => void,
	) {}

	// Never fails: a browser that will not give the saves up still plays.
	async load(): Promise<void> {
		for (let tries = 0; ; tries++) {
			try {
				this.unpack(await answered(this.read()));
				return this.recall();
			} catch (error) {
				console.warn('forcetris: saves', error);
				this.hangUp();
				if (tries === PAUSES.length) return this.say('shut');
				await wait(PAUSES[tries]!);
			}
		}
	}

	// One write at a time. Asked for during one, it goes once more after it.
	flush(leaving = false): Promise<void> {
		if (this.stopped()) return Promise.resolve();
		this.again = true;
		this.writing ??= this.run();
		if (leaving) this.note();
		return this.writing;
	}

	private note(): void {
		const { put, gone, none } = this.changes();
		if (none) return;
		const text = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
		const note: Note = {
			onto: [this.times, ...(this.coming ? [this.coming.times] : [])].map((times) => [...times]),
			put: put.map(([path, held]) => [path, held && text(held)]),
			gone,
		};
		try {
			localStorage.setItem(NOTE, JSON.stringify(note));
		} catch {
			// No room for it, or no storage: the write itself may still make it.
		}
	}

	private recall(): void {
		try {
			const left = localStorage.getItem(NOTE);
			if (!left) return;
			const { onto, put, gone } = JSON.parse(left) as Note;
			if (!onto.some((times) => same(new Map(times), this.times))) return this.forget();
			for (const [path, text] of put) {
				if (text === null) this.files.mkdirTree(path);
				else this.files.writeFile(path, Uint8Array.from(text, (one) => one.charCodeAt(0)));
			}
			for (const path of gone) if (this.kept.get(path)) this.files.unlink(path);
			if (this.changes().none) this.forget();
			else void this.flush();
		} catch (error) {
			console.warn('forcetris: saves', error);
		}
	}

	private forget(): void {
		try {
			localStorage.removeItem(NOTE);
		} catch {
			// Then there is none.
		}
	}

	// Has another tab saved since this one last read or wrote?
	async look(): Promise<void> {
		while (this.writing) await this.writing;
		if (this.stopped()) return;
		try {
			const db = await this.open();
			await new Promise<void>((resolve, reject) => {
				const deal = db.transaction(STORE, 'readonly');
				deal.onabort = () => reject(deal.error);
				stamps(deal, (now) => {
					if (!this.know(now)) this.say('behind');
					resolve();
				});
			});
		} catch {
			this.hangUp(); // Not known to be behind. The next write finds out.
		}
	}

	// Is what the database holds this tab's own doing?
	private know(times: Times): boolean {
		if (same(times, this.times)) return true;
		if (!this.coming || !same(times, this.coming.times)) return false;
		Object.assign(this, this.coming);
		this.coming = null;
		return true;
	}

	private stopped = () => this.keeping === 'shut' || this.keeping === 'behind';

	private say(keeping: Keeping): void {
		if (this.keeping === keeping) return;
		this.keeping = keeping;
		this.tell(keeping);
	}

	private async run(): Promise<void> {
		try {
			while (this.again && !this.stopped()) {
				this.again = false;
				await this.write();
			}
		} finally {
			this.writing = null;
		}
	}

	// What the files hold now that the database does not.
	private changes() {
		const now = this.pack();
		const put = [...now].filter(([path, held]) => {
			const was = this.kept.get(path);
			return was === undefined || (held && !(was && alike(held, was)));
		});
		const gone = [...this.kept.keys()].filter((path) => !now.has(path));
		return { now, put, gone, none: !put.length && !gone.length };
	}

	private async write(): Promise<void> {
		// A phone drops the connection of a page it put to sleep, so the first
		// refusal only means asking again on a new one.
		for (const last of [false, true]) {
			try {
				return this.say((!this.coming && this.changes().none) || (await answered(this.commit())) ? 'safe' : 'behind');
			} catch (error) {
				console.warn('forcetris: saves', error);
				this.hangUp();
				if (last) this.say('failing');
			}
		}
	}

	// Looked at and written in one transaction, which no other tab can get
	// into the middle of. False: this tab is behind, and nothing was written.
	private async commit(): Promise<boolean> {
		const db = await this.open();
		return new Promise((resolve, reject) => {
			const deal = db.transaction(STORE, 'readwrite');
			let done: (() => void) | null = null;
			deal.oncomplete = () => {
				this.coming = null;
				done?.();
				resolve(!!done);
			};
			deal.onabort = () => reject(deal.error);
			stamps(deal, (times) => {
				if (!this.know(times)) return;
				// Asked again, so that what was saved while waiting goes along.
				this.again = false;
				const { now, put, gone } = this.changes();
				// Always later than what is there, whatever the clock says: the
				// time is how the other tabs can tell.
				const time = Math.max(Date.now(), ...[...times.values()].map((old) => old + 1));
				const store = deal.objectStore(STORE);
				for (const [path, contents] of put) {
					const entry: Entry = { timestamp: new Date(time), mode: this.files.stat(path).mode };
					if (contents) entry.contents = contents;
					store.put(entry, path);
					times.set(path, time);
				}
				for (const path of gone) {
					store.delete(path);
					times.delete(path);
				}
				this.coming = { times, kept: now };
				done = () => {
					this.times = times;
					this.kept = now;
					if (this.changes().none) this.forget();
				};
				deal.commit?.(); // At once: the page may be on its way out.
			});
		});
	}

	private async read(): Promise<Map<string, Entry>> {
		const db = await this.open();
		return new Promise((resolve, reject) => {
			const deal = db.transaction(STORE, 'readonly');
			const keys = deal.objectStore(STORE).getAllKeys();
			const entries = deal.objectStore(STORE).getAll();
			deal.oncomplete = () => resolve(new Map(keys.result.map((key, i) => [String(key), entries.result[i]])));
			deal.onabort = () => reject(deal.error);
		});
	}

	private unpack(found: Map<string, Entry>): void {
		this.times = new Map([...found].map(([path, entry]) => [path, entry.timestamp.getTime()]));
		// In order, so that a folder stands before what is in it.
		for (const [path, { mode, contents }] of [...found].sort(([a], [b]) => (a < b ? -1 : 1))) {
			if (!path.startsWith(`${this.root}/`)) continue;
			if (this.files.isDir(mode)) this.files.mkdirTree(path);
			else if (contents) this.files.writeFile(path, contents);
			else continue;
			this.kept.set(path, contents ? this.files.readFile(path) : null);
		}
	}

	private pack(folder = this.root, into: Held = new Map()) {
		for (const name of this.files.readdir(folder)) {
			if (name === '.' || name === '..') continue;
			const path = `${folder}/${name}`;
			const inside = this.files.isDir(this.files.stat(path).mode);
			into.set(path, inside ? null : this.files.readFile(path));
			if (inside) this.pack(path, into);
		}
		return into;
	}

	private open(): Promise<IDBDatabase> {
		if (this.db) return Promise.resolve(this.db);
		return new Promise((resolve, reject) => {
			const asked = indexedDB.open(this.root, VERSION);
			asked.onupgradeneeded = () => {
				const store = asked.result.objectStoreNames.contains(STORE)
					? asked.transaction!.objectStore(STORE)
					: asked.result.createObjectStore(STORE);
				if (!store.indexNames.contains('timestamp')) store.createIndex('timestamp', 'timestamp', { unique: false });
			};
			asked.onerror = () => reject(asked.error);
			asked.onsuccess = () => {
				const db = asked.result;
				db.onclose = db.onversionchange = () => {
					db.close();
					if (this.db === db) this.db = null;
				};
				this.db = db;
				resolve(db);
			};
		});
	}

	private hangUp(): void {
		this.db?.close();
		this.db = null;
	}
}

// When each thing in the database was last written, without reading it.
function stamps(deal: IDBTransaction, done: (times: Times) => void): void {
	const times: Times = new Map();
	const walk = deal.objectStore(STORE).index('timestamp').openKeyCursor();
	walk.onsuccess = () => {
		const at = walk.result;
		if (!at) return done(times);
		times.set(String(at.primaryKey), (at.key as Date).getTime());
		at.continue();
	};
}
