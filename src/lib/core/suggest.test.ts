import { describe, expect, it } from 'vitest';
import { parseRules, type Rule } from './rules.ts';
import type { TargetField } from './schemas.ts';
import { headerTokens, suggest, type Suggestion } from './suggest.ts';
import type { Table } from './table.ts';

// Hand-written tables only. Every table's suggested rules must also pass rule validation.
function suggested(columns: string[], rows: (string | null)[][] = []): Record<TargetField, Suggestion> {
	const table: Table = { columns, rows };
	const suggestions = suggest(table);
	const rules = suggestions.map((s) => s.rule).filter((rule): rule is Rule => rule !== null);
	expect(parseRules(rules, columns)).toEqual({ ok: true, rules });
	expect(suggestions.map((s) => s.target)).toEqual(FIELDS);
	return Object.fromEntries(suggestions.map((s) => [s.target, s])) as Record<TargetField, Suggestion>;
}
const column = (values: string[]) => values.map((value) => [value]);

const FIELDS = [
	'external_id',
	'first_name',
	'last_name',
	'email',
	'company',
	'plan',
	'monthly_fee_cents',
	'storage_mb',
	'start_date',
	'country'
];
const UNMAPPED = { rule: null, reason: 'no header or value evidence' };

describe('headerTokens', () => {
	it.each([
		['Monthly Fee (USD)', ['monthly', 'fee'], 'usd'],
		['Account #', ['account', 'number'], null],
		['subscription.quotaMb', ['subscription', 'quota'], 'mb'],
		['E-mail', ['e', 'mail'], null],
		['contact.emailAddress', ['contact', 'email', 'address'], null]
	])('%s', (header, tokens, unit) => {
		expect(headerTokens(header)).toEqual({ tokens, unit });
	});
});

describe('suggest', () => {
	it('gives ten unmapped fields when nothing is known', () => {
		const result = suggested(['Colour'], column(['red', 'blue']));
		for (const field of FIELDS) expect(result[field as TargetField]).toMatchObject(UNMAPPED);
	});

	it('assigns headers that are known names', () => {
		const columns = [
			'Customer ID',
			'First Name',
			'Last Name',
			'Email',
			'Organisation',
			'Plan',
			'Price (USD)',
			'Storage quota (GB)',
			'Start date',
			'Country'
		];
		const result = suggested(columns, [
			['C1', 'Lena', 'Okafor', 'lena@a.example', 'Amber Mill', 'Team', '12.00', '2', '2026-01-02', 'US']
		]);
		FIELDS.forEach((field, i) => {
			const { rule, reason } = result[field as TargetField];
			expect(rule?.source).toBe(columns[i]);
			expect(reason.startsWith(`header "${columns[i]}" is a known name for ${field}`), reason).toBe(true);
		});
		for (const field of ['external_id', 'first_name', 'last_name', 'email', 'company'] as const) {
			expect(result[field].rule?.transform).toEqual({ kind: 'trim' });
		}
		expect(result.plan.rule?.transform).toEqual({ kind: 'lookup', table: 'plan' });
		expect(result.monthly_fee_cents.rule?.transform).toEqual({ kind: 'convert_unit', from: 'usd' });
		expect(result.monthly_fee_cents.reason.endsWith('; unit usd from the header')).toBe(true);
		expect(result.storage_mb.rule?.transform).toEqual({ kind: 'convert_unit', from: 'gb' });
		expect(result.start_date.rule?.transform.kind).toBe('parse_date');
		expect(result.country.rule?.transform).toEqual({ kind: 'lookup', table: 'country' });
	});

	it('splits a full-name column when neither name has its own', () => {
		const result = suggested(['ID', 'Full Name', 'Email']);
		expect(result.first_name).toEqual({
			target: 'first_name',
			rule: { target: 'first_name', source: 'Full Name', transform: { kind: 'split_name', part: 'first' } },
			reason: 'header "Full Name" is a known name for a full name, split into first and last'
		});
		expect(result.last_name.rule).toEqual({
			target: 'last_name',
			source: 'Full Name',
			transform: { kind: 'split_name', part: 'last' }
		});
	});

	it('does not split a full name for one missing part', () => {
		const result = suggested(['First Name', 'Full Name']);
		expect(result.first_name.rule?.source).toBe('First Name');
		expect(result.last_name).toMatchObject(UNMAPPED);
	});

	it('assigns a header that contains a known name', () => {
		const result = suggested(['Customer Email Addr']);
		expect(result.email.rule?.source).toBe('Customer Email Addr');
		expect(result.email.reason).toBe('header "Customer Email Addr" contains "email"');
	});

	it('does not take "last" or "first" alone for a name', () => {
		const result = suggested(['Last Login', 'First Seen']);
		expect(result.first_name).toMatchObject(UNMAPPED);
		expect(result.last_name).toMatchObject(UNMAPPED);
	});

	it('reads dotted paths', () => {
		const result = suggested([
			'account.id',
			'contact.givenName',
			'contact.familyName',
			'contact.emailAddress'
		]);
		expect(result.external_id.rule?.source).toBe('account.id');
		expect(result.first_name.rule?.source).toBe('contact.givenName');
		expect(result.last_name.rule?.source).toBe('contact.familyName');
		expect(result.email.rule?.source).toBe('contact.emailAddress');
	});

	it('assigns a column on value evidence at four in five', () => {
		const emails = ['a@a.example', 'b@a.example', 'c@a.example', 'd@a.example'];
		const result = suggested(['Col 3'], column([...emails, 'none here']));
		expect(result.email.rule?.source).toBe('Col 3');
		expect(result.email.reason).toBe('4 of 5 filled values look like email addresses');

		expect(suggested(['Col 3'], column([...emails.slice(1), 'x', 'y'])).email).toMatchObject(UNMAPPED);
		expect(suggested(['Col 3'], column([...emails, 'N/A', 'other'])).email.reason).toBe(
			'4 of 5 filled values look like email addresses'
		);
	});

	it('uses a column once', () => {
		const result = suggested(['Email', 'Contact Email']);
		expect(result.email.rule?.source).toBe('Email');
		for (const field of FIELDS) {
			expect(result[field as TargetField].rule?.source).not.toBe('Contact Email');
		}
	});

	it('settles the date order from the values that allow only one', () => {
		const dates = (values: string[]) => suggested(['Start Date'], column(values)).start_date;

		const dayFirst = dates(['25/04/2026', '03/04/2026', '13/01/2026']);
		expect(dayFirst.rule?.transform).toEqual({ kind: 'parse_date', order: 'dmy' });
		expect(
			dayFirst.reason.endsWith('; 2 values can only be day-first and 0 only month-first, read as day-first')
		).toBe(true);

		expect(dates(['04/25/2026', '03/04/2026']).rule?.transform).toEqual({
			kind: 'parse_date',
			order: 'mdy'
		});

		const unsettled = dates(['03/04/2026', '2026-01-02']);
		expect(unsettled.rule?.transform).toEqual({ kind: 'parse_date', order: 'mdy' });
		expect(unsettled.reason.endsWith('; no value settles day or month first, assumed month-first')).toBe(
			true
		);
	});

	it('takes the unit from the values, or assumes one', () => {
		const fee = (values: string[]) => suggested(['Fee'], column(values)).monthly_fee_cents;
		const storage = (values: string[]) => suggested(['Storage'], column(values)).storage_mb;

		const carried = fee(['$45.00', '12.00', '$9']);
		expect(carried.rule?.transform).toEqual({ kind: 'convert_unit', from: 'usd' });
		expect(carried.reason.endsWith('; unit usd from 2 of 3 filled values')).toBe(true);

		const assumed = fee(['1200', '4500']);
		expect(assumed.rule?.transform).toEqual({ kind: 'convert_unit', from: 'usd' });
		expect(assumed.reason.endsWith('; no unit in the header or the values, assumed usd')).toBe(true);

		expect(storage(['512 MB', '2 GB', '1 GB']).rule?.transform).toEqual({
			kind: 'convert_unit',
			from: 'gb'
		});
		expect(storage(['10', '50']).rule?.transform).toEqual({ kind: 'convert_unit', from: 'gb' });
	});
});
