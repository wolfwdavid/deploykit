import { describe, expect, it } from 'vitest';
import { dryRun } from './dryrun.ts';
import type { Rule } from './rules.ts';
import type { Table } from './table.ts';

// One hand-written table and rule list; every expectation is a literal worked out by hand.
const TABLE: Table = {
	columns: ['ID', 'Name', 'Email', 'Plan', 'Fee', 'Joined', 'Country', 'Quota'],
	rows: [
		['A1', 'Lena Okafor', 'lena@a.example', 'Team', '99.00', '25/04/2026', 'UK', '10'],
		['A2', 'Okafor, Sam', 'sam@a.example', 'Starter', '$15', '04/25/2026', 'US', '1'],
		['A1', 'Lena Okafor', 'lena@a.example', 'Team', '$99.00', '2026-04-25', 'UK', '10'],
		['A3', 'Ana Ruiz', 'ana@a.example', 'Team', '99.00', '03/04/2026', 'DE', '10'],
		['A4', 'Tom Reed', '', 'Team', '99.00', '2026-01-02', 'DE', '10'],
		['A5', 'Cher', 'cher@a.example', 'Gold', '99.00', '2026-01-02', 'DE', 'ten'],
		['A2', 'Okafor, Sam', 'sam@b.example', 'Starter', '$15', '04/25/2026', 'US', '1'],
		['A6', 'Kim Lee', 'not-an-email', 'Team', '99.00', '2026-01-02', 'DE', 'N/A']
	]
};
const RULES: Rule[] = [
	{ target: 'external_id', source: 'ID', transform: { kind: 'trim' } },
	{ target: 'first_name', source: 'Name', transform: { kind: 'split_name', part: 'first' } },
	{ target: 'last_name', source: 'Name', transform: { kind: 'split_name', part: 'last' } },
	{ target: 'email', source: 'Email', transform: { kind: 'trim' } },
	{ target: 'plan', source: 'Plan', transform: { kind: 'lookup', table: 'plan' } },
	{ target: 'monthly_fee_cents', source: 'Fee', transform: { kind: 'convert_unit', from: 'usd' } },
	{ target: 'start_date', source: 'Joined', transform: { kind: 'parse_date', order: 'dmy' } },
	{ target: 'country', source: 'Country', transform: { kind: 'lookup', table: 'country' } },
	{ target: 'storage_mb', source: 'Quota', transform: { kind: 'convert_unit', from: 'gb' } }
];
const without = (target: string) => RULES.filter((rule) => rule.target !== target);
const reject = (field: string, reason: string, clashesWith: number | null = null) => ({
	field,
	level: 'reject',
	reason,
	clashesWith
});
const warning = (field: string, reason: string, clashesWith: number | null = null) => ({
	field,
	level: 'warning',
	reason,
	clashesWith
});

describe('dryRun', () => {
	const run = dryRun(TABLE, RULES);
	const [r1, r2, r3, r4, r5, r6, r7, r8] = run.records;

	it('counts every row exactly once', () => {
		expect(run.records.map((record) => record.row)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
		expect([run.total, run.mapped, run.warned, run.rejected]).toEqual([8, 1, 2, 5]);
		expect(run.mapped + run.warned + run.rejected).toBe(run.total);
	});

	it('maps a clean row', () => {
		expect(r1).toEqual({
			row: 1,
			outcome: 'mapped',
			issues: [],
			target: {
				external_id: 'A1',
				first_name: 'Lena',
				last_name: 'Okafor',
				email: 'lena@a.example',
				plan: 'team',
				monthly_fee_cents: 9900,
				storage_mb: 10240,
				start_date: '2026-04-25',
				country: 'GB'
			}
		});
	});

	it('reads a date by its only valid order, whatever the rule says', () => {
		expect(r2.target.start_date).toBe('2026-04-25');
		expect(r2.target.first_name).toBe('Sam');
		expect(r2.target.monthly_fee_cents).toBe(1500);
	});

	it('warns on a row that repeats an earlier one', () => {
		expect(r3.outcome).toBe('warned');
		expect(r3.issues).toEqual([warning('external_id', 'duplicate of row 1', 1)]);
	});

	it('warns on a date read by the rule in a column that mixes both orders', () => {
		expect(r4.outcome).toBe('warned');
		expect(r4.issues).toEqual([
			warning('start_date', 'two day and month orders in this column, read as day-first')
		]);
		expect(r4.target.start_date).toBe('2026-04-03');
	});

	it('rejects a row with an empty required value', () => {
		expect(r5.outcome).toBe('rejected');
		expect(r5.issues).toEqual([reject('email', 'empty in the source')]);
	});

	it('rejects on failed required fields and only warns on a failed optional one', () => {
		expect(r6.outcome).toBe('rejected');
		expect(r6.issues).toEqual([
			reject('last_name', 'only one name in "Cher"'),
			reject('plan', '"Gold" is not in the plan table'),
			warning('storage_mb', '"ten" is not an amount, left empty')
		]);
	});

	it('rejects both rows of a clash, each naming the other', () => {
		expect(r7.outcome).toBe('rejected');
		expect(r7.issues).toEqual([reject('email', 'conflicts with row 2 on email', 2)]);
		expect(r2.outcome).toBe('rejected');
		expect(r2.issues).toEqual([reject('email', 'conflicts with row 7 on email', 7)]);
	});

	it('rejects a value the target schema refuses, and leaves a blank optional value alone', () => {
		expect(r8.outcome).toBe('rejected');
		expect(r8.issues).toEqual([reject('email', '"not-an-email" is not a valid email address')]);
	});

	it('rejects every row when a required field has no rule', () => {
		const result = dryRun(TABLE, without('email'));
		expect([result.mapped, result.warned, result.rejected]).toEqual([0, 0, 8]);
		for (const record of result.records) {
			expect(record.issues).toContainEqual(reject('email', 'no rule maps this required field'));
			expect(record.issues.every((issue) => issue.clashesWith === null)).toBe(true);
		}
	});

	it('says nothing about an optional field with no rule', () => {
		const issues = dryRun(TABLE, without('storage_mb')).records.flatMap((record) => record.issues);
		expect(issues.some((issue) => issue.field === 'storage_mb')).toBe(false);
	});

	it('counts nothing for an empty table', () => {
		expect(dryRun({ columns: TABLE.columns, rows: [] }, RULES)).toEqual({
			total: 0,
			mapped: 0,
			warned: 0,
			rejected: 0,
			records: []
		});
	});
});
