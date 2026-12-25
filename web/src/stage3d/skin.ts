// The menus are cut from the same iron as the hall: its grain, lit once from
// where the hall's own lamp hangs, as pictures the page can lay on a plate.
// Grey on both: the plate says what colour, these only how the light falls.

const SIZE = 640;

export interface Grain {
	data: ArrayLike<number>; // Slopes in xy, clouds in z, cracks in w; see bakeNoise.
	size: number;
}

// One channel of the noise, `times` over the tile, so that it still tiles.
function reader({ data, size }: Grain) {
	return (u: number, v: number, times: number, channel: number): number => {
		const x = u * times * size;
		const y = v * times * size;
		const x0 = Math.floor(x);
		const y0 = Math.floor(y);
		const [fx, fy] = [x - x0, y - y0];
		const at = (i: number, j: number) => data[((((y0 + j) % size) * size + ((x0 + i) % size)) << 2) + channel]! / 255;
		return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
	};
}

// Hammered iron. 128 is a flat place; higher faces the lamp.
export function relief(grain: Grain, size = SIZE): Uint8ClampedArray<ArrayBuffer> {
	const read = reader(grain);
	const out = new Uint8ClampedArray(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const [u, v] = [x / size, y / size];
			const clouds = read(u, v, 2, 2) * 0.6 + read(u, v, 5, 2) * 0.4;
			const rough = 0.35 + clouds;
			const sx = (read(u, v, 3, 0) - 0.5) * 1.1 + (read(u, v, 7, 0) - 0.5) * 0.55 * rough;
			const sy = (read(u, v, 3, 1) - 0.5) * 1.1 + (read(u, v, 7, 1) - 0.5) * 0.55 * rough;
			const long = Math.hypot(sx, sy, 1);
			// The slope is the way down, and the page's y goes down as well.
			const lit = (sx * 0.38 + sy * 0.72 + 0.58) / long;
			const pit = Math.max(0, 0.07 - read(u, v, 4, 3)) * 5 * Math.max(0, clouds - 0.42) * 4;
			const spark = Math.max(0, lit - 0.76) * 1.7;
			const i = (y * size + x) * 4;
			out[i] = out[i + 1] = out[i + 2] = 128 + 255 * ((lit - 0.57) * 0.72 + (clouds - 0.5) * 0.5 + spark - pit);
			out[i + 3] = 255;
		}
	}
	return out;
}

// Iron that is still hot shows no hammer marks: it gives light, it does not
// catch any. All there is on it is scale, in flakes with a bright edge where
// the metal under them comes through.
export function scale(grain: Grain, size = SIZE): Uint8ClampedArray<ArrayBuffer> {
	const read = reader(grain);
	const out = new Uint8ClampedArray(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const [u, v] = [x / size, y / size];
			const wide = read(u, v, 1, 2);
			const thick = read(u, v, 3, 2) * 0.5 + read(u, v, 9, 2) * 0.34 + read(u, v, 21, 2) * 0.16 + (wide - 0.5) * 0.3;
			const flake = Math.min(1, Math.max(0, (thick - 0.64) * 22));
			const rim = Math.max(0, 1 - Math.abs(thick - 0.634) * 70);
			const heat = (wide - 0.5) * 0.24 + (read(u, v, 5, 2) - 0.5) * 0.12;
			const i = (y * size + x) * 4;
			out[i] = out[i + 1] = out[i + 2] = 128 + 255 * (heat - flake * (0.1 + read(u, v, 17, 2) * 0.1) + rim * 0.1);
			out[i + 3] = 255;
		}
	}
	return out;
}

let laid = false;
// Once per page: a stage that goes and another that comes wear the same.
export async function skin(grain: Grain): Promise<void> {
	if (laid) return;
	laid = true;
	for (const [name, paint] of [['--iron', relief], ['--scale', scale]] as const) {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = SIZE;
		const pen = canvas.getContext('2d');
		if (!pen) return;
		pen.putImageData(new ImageData(paint(grain), SIZE, SIZE), 0, 0);
		const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.86));
		if (blob) document.documentElement.style.setProperty(name, `url("${URL.createObjectURL(blob)}")`);
	}
}
