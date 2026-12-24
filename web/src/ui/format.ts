export function grouped(value: number): string {
	return Math.round(value).toLocaleString('en-US');
}

export function clock(seconds: number): string {
	const whole = Math.max(0, Math.floor(seconds));
	const minutes = Math.floor(whole / 60);
	return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}
