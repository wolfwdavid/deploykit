import { describe, expect, it } from 'vitest';
import { NOTE_PATTERNS } from '../data/patterns.ts';
import { extractNotes } from './extract.ts';

// Every note here is hand-written for the test; none comes from the bundled customers.
const one = (note: string) => extractNotes({ columns: ['Ref', 'Note'], rows: [['R1', note]] })[0];

describe('company', () => {
	it.each([
		['Company: Brightwater Ltd. Call back Monday.', 'Brightwater Ltd', 'Company: Brightwater Ltd', 0],
		['Employer name is Calder & Co; pays yearly', 'Calder & Co', 'Employer name is Calder & Co', 0],
		['She works at Harbour Mills, since 2019', 'Harbour Mills', 'works at Harbour Mills', 1],
		['Buyer from Northgate Foods; prefers email', 'Northgate Foods', 'Buyer from Northgate Foods', 2],
		['Signed on behalf of Vale & Sons', 'Vale & Sons', 'on behalf of Vale & Sons', 3]
	])('%s', (note, value, matched, pattern) => {
		expect(one(note).company).toEqual({ value, matched });
		expect(note).toContain(matched);
		// The pattern named is the first that matches.
		expect(NOTE_PATTERNS.company.findIndex((p) => p.test(note))).toBe(pattern);
	});

	it('keeps a full stop inside a name and stops at one followed by a space', () => {
		expect(one('org = Acme.io Ltd. Renewal due.').company?.value).toBe('Acme.io Ltd');
	});

	it.each(['Company: N/A', 'Company: unknown. Call back.', 'firm - tbd'])('an empty token is not found: %s', (note) => {
		expect(one(note).company).toBeNull();
	});
});

describe('storage', () => {
	it.each([
		// 250 * 1024
		['Storage 250 GB', 256000, 'Storage 250 GB', 0],
		// 2 * 1048576
		['Has 2 TB of disk', 2097152, '2 TB of disk', 1],
		['quota: 500 megabytes', 500, 'quota: 500 megabytes', 2],
		// A bare number is read in gigabytes: 40 * 1024
		['storage: 40', 40960, 'storage: 40', 3],
		// 1.5 * 1024
		['Wants storage raised to 1.5 gigs.', 1536, 'storage raised to 1.5 gigs', 0],
		['allowance now 1,024 MB', 1024, 'allowance now 1,024 MB', 2]
	])('%s', (note, value, matched, pattern) => {
		expect(one(note).storage_mb).toEqual({ value, matched });
		expect(note).toContain(matched);
		expect(NOTE_PATTERNS.storage.findIndex((p) => p.test(note))).toBe(pattern);
	});

	it.each(['Storage 0 GB', 'Storage 1.5 MB', 'storage 512 KB', 'storage: 0'])(
		'not a positive whole number of megabytes is not found: %s',
		(note) => {
			expect(one(note).storage_mb).toBeNull();
		}
	);
});

describe('extractNotes', () => {
	it('gives null for both fields when a note has neither', () => {
		expect(one('Called twice, no answer.')).toEqual({ row: 1, ref: 'R1', company: null, storage_mb: null });
	});

	it('returns one entry per row, numbered from 1, with the cleaned ref', () => {
		const notes = extractNotes({
			columns: ['Ref', 'Note'],
			rows: [
				['  A  1 ', 'Company: Brightwater Ltd; storage 250 GB'],
				['B2', null],
				[null, 'works for Harbour Mills']
			]
		});
		expect(notes.map((n) => [n.row, n.ref])).toEqual([
			[1, 'A 1'],
			[2, 'B2'],
			[3, '']
		]);
		expect(notes[0].company?.value).toBe('Brightwater Ltd');
		expect(notes[0].storage_mb?.value).toBe(256000);
		expect(notes[1]).toEqual({ row: 2, ref: 'B2', company: null, storage_mb: null });
		expect(notes[2].company?.value).toBe('Harbour Mills');
	});
});
