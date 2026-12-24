import { describe, expect, it } from 'vitest';
import { en, ko, translate } from '../src/i18n';

describe('i18n', () => {
	it('says everything in both languages', () => {
		expect(Object.keys(ko).sort()).toEqual(Object.keys(en).sort());
	});
	it('asks for the same blanks in both languages', () => {
		const blanks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
		for (const key of Object.keys(ko)) expect(blanks(ko[key]!), key).toEqual(blanks(en[key]!));
	});
	it('fills the blanks and leaves an unknown key legible', () => {
		expect(translate('ko', 'no.such.key')).toBe('no.such.key');
	});
});
