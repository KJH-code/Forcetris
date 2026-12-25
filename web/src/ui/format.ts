export function grouped(value: number): string {
	return Math.round(value).toLocaleString('en-US');
}

// To the hundredth, for two times held against each other.
export function stamp(seconds: number): string {
	const parts = Math.max(0, Math.round(seconds * 100));
	return `${clock(Math.floor(parts / 100))}.${String(parts % 100).padStart(2, '0')}`;
}

export function clock(seconds: number): string {
	const whole = Math.max(0, Math.floor(seconds));
	const minutes = Math.floor(whole / 60);
	return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}
