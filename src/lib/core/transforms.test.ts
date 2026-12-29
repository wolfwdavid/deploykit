import { describe, expect, it } from 'vitest';
import type { Transform } from './rules.ts';
import { applyTransform, dateReading, isEmpty } from './transforms.ts';

const TRIM: Transform = { kind: 'trim' };
const value = (transform: Transform, cell: string | null) => {
	const result = applyTransform(transform, cell);
	if (!result.ok) throw new Error(`refused: ${result.reason}`);
	return result.value;
};
const reason = (transform: Transform, cell: string | null) => {
	const result = applyTransform(transform, cell);
	if (result.ok) throw new Error(`accepted: ${result.value}`);
	return result.reason;
};

describe('blank cells', () => {
	it.each([null, '', '  ', 'N/A', 'n/a', '-'])('%j is blank', (cell) => {
		expect(isEmpty(cell)).toBe(true);
		expect(applyTransform(TRIM, cell)).toEqual({ ok: true, value: null, ambiguous: false });
		expect(value({ kind: 'default', value: 'US' }, cell)).toBe('US');
	});

	it('a default leaves a filled cell as it is, cleaned', () => {
		expect(value({ kind: 'default', value: 'US' }, ' DE ')).toBe('DE');
	});
});

describe('trim', () => {
	it('trims and collapses spaces', () => {
		expect(value(TRIM, '  Okafor   Lena ')).toBe('Okafor Lena');
	});
});

describe('lookup', () => {
	const plan: Transform = { kind: 'lookup', table: 'plan' };
	const country: Transform = { kind: 'lookup', table: 'country' };

	it('reads plan names', () => {
		expect(value(plan, 'Ent.')).toBe('enterprise');
		expect(value(plan, ' PRO ')).toBe('team');
		expect(reason(plan, 'Gold')).toBe('"Gold" is not in the plan table');
	});

	it('reads countries', () => {
		expect(value(country, 'U.S.')).toBe('US');
		expect(value(country, 'uk')).toBe('GB');
		expect(value(country, 'Great Britain')).toBe('GB');
		expect(reason(country, 'Atlantis')).toBe('"Atlantis" is not in the country table');
	});
});

describe('split_name', () => {
	const first: Transform = { kind: 'split_name', part: 'first' };
	const last: Transform = { kind: 'split_name', part: 'last' };

	it.each([
		['Lena Okafor', 'Lena', 'Okafor'],
		['Okafor, Lena', 'Lena', 'Okafor'],
		['Juan de la Cruz', 'Juan', 'de la Cruz'],
		// A known limit: a two-word given name cannot be told from position.
		['Mary Anne Okafor', 'Mary', 'Anne Okafor']
	])('%s', (cell, firstName, lastName) => {
		expect(value(first, cell)).toBe(firstName);
		expect(value(last, cell)).toBe(lastName);
	});

	it('refuses the missing part of a single name', () => {
		expect(value(first, 'Lena')).toBe('Lena');
		expect(reason(last, 'Lena')).toBe('only one name in "Lena"');
	});
});

describe('convert_unit', () => {
	const from = (unit: string): Transform => ({ kind: 'convert_unit', from: unit });

	it('reads money', () => {
		expect(value(from('usd'), '1,299.50')).toBe('129950');
		expect(value(from('usd'), '$45')).toBe('4500');
		expect(value(from('usd'), '49.00 USD')).toBe('4900');
		expect(value(from('usd'), '4900 cents')).toBe('4900');
		expect(value(from('usd'), '12.5')).toBe('1250');
		expect(reason(from('usd'), '2 GB')).toBe('"2 GB": gb is not a money unit');
		expect(reason(from('usd'), 'abc')).toBe('"abc" is not an amount');
		expect(reason(from('usd'), '5 parsecs')).toBe('"5 parsecs": unknown unit "parsecs"');
		expect(value(from('cents'), '129950')).toBe('129950');
		expect(reason(from('cents'), '12.5')).toBe('"12.5" is not a whole number of cents');
	});

	it('reads storage', () => {
		expect(value(from('gb'), '2')).toBe('2048');
		expect(value(from('gb'), '0.5 GB')).toBe('512');
		expect(value(from('gb'), '512 MB')).toBe('512');
		expect(value(from('gb'), '1 TB')).toBe('1048576');
		expect(reason(from('gb'), '0.3 MB')).toBe('"0.3 MB" is not a whole number of megabytes');
	});
});

describe('parse_date', () => {
	const dmy: Transform = { kind: 'parse_date', order: 'dmy' };
	const mdy: Transform = { kind: 'parse_date', order: 'mdy' };
	const read = (transform: Transform, cell: string) => applyTransform(transform, cell);
	const sure = (text: string) => ({ ok: true, value: text, ambiguous: false });
	const unsure = (text: string) => ({ ok: true, value: text, ambiguous: true });

	it.each(['2026-03-04', '2026-03-04T00:00:00Z', 'Mar 4, 2026', 'March 4 2026', '4 Mar 2026'])(
		'reads %s whatever the order',
		(cell) => {
			expect(read(dmy, cell)).toEqual(sure('2026-03-04'));
			expect(read(mdy, cell)).toEqual(sure('2026-03-04'));
		}
	);

	it('lets the rule decide when both numbers could be a month', () => {
		expect(read(mdy, '03/04/2026')).toEqual(unsure('2026-03-04'));
		expect(read(dmy, '03/04/2026')).toEqual(unsure('2026-04-03'));
		expect(read(dmy, '04.03.2026')).toEqual(unsure('2026-03-04'));
	});

	it('reads a value by its only valid order', () => {
		for (const cell of ['25/04/2026', '04/25/2026']) {
			expect(read(dmy, cell)).toEqual(sure('2026-04-25'));
			expect(read(mdy, cell)).toEqual(sure('2026-04-25'));
		}
	});

	it('refuses what is not a date', () => {
		for (const cell of ['31/02/2026', '13/13/2026', 'Foo 4, 2026', 'soon', '29/02/2026']) {
			expect(reason(dmy, cell)).toBe(`"${cell}" is not a date`);
		}
		expect(read(dmy, '29/02/2024')).toEqual(sure('2024-02-29'));
	});
});

describe('dateReading', () => {
	it.each([
		['25/04/2026', 'dmy'],
		['04/25/2026', 'mdy'],
		['03/04/2026', 'either'],
		['2026-03-04', 'fixed'],
		['Mar 4, 2026', 'fixed'],
		['soon', null]
	])('%s is %s', (cell, reading) => {
		expect(dateReading(cell)).toBe(reading);
	});
});
