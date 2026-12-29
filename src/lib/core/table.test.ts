import { describe, expect, it } from 'vitest';
import { flattenJson, parseCsv, toTable } from './table.ts';

describe('parseCsv', () => {
	it('reads a header and rows', () => {
		expect(parseCsv('a,b\n1,2')).toEqual({ columns: ['a', 'b'], rows: [['1', '2']] });
	});

	it('reads quoted cells, doubled quotes, empty cells and keeps spaces', () => {
		expect(parseCsv('name,said,note,pad\n"Okafor, Lena","say ""hi""",, x ').rows).toEqual([
			['Okafor, Lena', 'say "hi"', '', ' x ']
		]);
	});

	it('refuses a short line and an unclosed quote', () => {
		expect(() => parseCsv('a,b\n1')).toThrow(Error);
		expect(() => parseCsv('a,b\n1,"2')).toThrow(Error);
	});
});

describe('flattenJson', () => {
	it('flattens nested objects into dotted columns in first-seen order', () => {
		const text = JSON.stringify([
			{ id: 7, contact: { name: 'Lena', email: 'lena@a.example' }, tier: 'team' },
			{ id: 8, contact: { name: 'Sam' }, tier: null, extra: 1.5 }
		]);
		expect(flattenJson(text)).toEqual({
			columns: ['id', 'contact.name', 'contact.email', 'tier', 'extra'],
			rows: [
				['7', 'Lena', 'lena@a.example', 'team', null],
				['8', 'Sam', null, null, '1.5']
			]
		});
	});

	it('refuses text that is not an array of objects', () => {
		expect(() => flattenJson('{"a":1}')).toThrow(Error);
		expect(() => flattenJson('[1,2]')).toThrow(Error);
		expect(() => flattenJson('[null]')).toThrow(Error);
	});
});

describe('toTable', () => {
	it('splits notes at the first "] "', () => {
		expect(
			toTable({
				id: 'notes',
				label: 'Account notes',
				format: 'notes',
				text: '[K1000] first note\n[K1003] second] note'
			})
		).toEqual({
			columns: ['Ref', 'Note'],
			rows: [
				['K1000', 'first note'],
				['K1003', 'second] note']
			]
		});
	});
});
