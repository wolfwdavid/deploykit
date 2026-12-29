import { describe, expect, it } from 'vitest';
import { parseRules } from './rules.ts';

const COLUMNS = ['ID', 'Name', 'Email', 'Org', 'Plan', 'Fee', 'Quota', 'Joined'];
const VALID = [
	{ target: 'external_id', source: 'ID', transform: { kind: 'trim' } },
	{ target: 'first_name', source: 'Name', transform: { kind: 'split_name', part: 'first' } },
	{ target: 'last_name', source: 'Name', transform: { kind: 'split_name', part: 'last' } },
	{ target: 'email', source: 'Email', transform: { kind: 'trim' } },
	{ target: 'company', source: 'Org', transform: { kind: 'trim' } },
	{ target: 'plan', source: 'Plan', transform: { kind: 'lookup', table: 'plan' } },
	{ target: 'monthly_fee_cents', source: 'Fee', transform: { kind: 'convert_unit', from: 'usd' } },
	{ target: 'storage_mb', source: 'Quota', transform: { kind: 'convert_unit', from: 'gb' } },
	{ target: 'start_date', source: 'Joined', transform: { kind: 'parse_date', order: 'dmy' } },
	{ target: 'country', source: null, transform: { kind: 'default', value: 'US' } }
];
const EMAIL = VALID[3];

const errorsOf = (input: unknown): string[] => {
	const result = parseRules(input, COLUMNS);
	if (result.ok) throw new Error('expected a refusal');
	return result.errors;
};

describe('parseRules', () => {
	it('accepts one valid rule per target, with every transform kind', () => {
		expect(parseRules(VALID, COLUMNS)).toEqual({ ok: true, rules: VALID });
	});

	it('accepts a default with no source column', () => {
		expect(parseRules([VALID[9]], COLUMNS).ok).toBe(true);
	});

	it('refuses what is not a list', () => {
		expect(errorsOf({})).toEqual(['rules: expected a list']);
	});

	it.each([
		['an unknown transform', { ...EMAIL, transform: { kind: 'uppercase' } }, 'rule 1, transform.kind:'],
		['an extra key', { ...EMAIL, note: 'x' }, 'rule 1'],
		['an unknown target', { ...EMAIL, target: 'nickname' }, 'rule 1, target:'],
		[
			'an unknown unit',
			{ target: 'monthly_fee_cents', source: 'Fee', transform: { kind: 'convert_unit', from: 'parsecs' } },
			'rule 1, transform.from:'
		],
		[
			'an empty default',
			{ target: 'country', source: null, transform: { kind: 'default', value: '' } },
			'rule 1, transform.value:'
		]
	])('refuses %s, naming the faulty part', (_, rule, start) => {
		const errors = errorsOf([rule]);
		expect(errors).toHaveLength(1);
		expect(errors[0].startsWith(start), errors[0]).toBe(true);
	});

	it.each([
		[{ ...EMAIL, source: 'Emial' }, 'rule 1 (email): source column "Emial" is not in this source'],
		[
			{ ...EMAIL, source: null },
			'rule 1 (email): only the default transform may have no source column'
		],
		[
			{ ...EMAIL, transform: { kind: 'parse_date', order: 'dmy' } },
			'rule 1 (email): parse_date only produces start_date'
		],
		[
			{ target: 'plan', source: 'Plan', transform: { kind: 'convert_unit', from: 'usd' } },
			'rule 1 (plan): convert_unit only produces monthly_fee_cents or storage_mb'
		],
		[
			{ target: 'monthly_fee_cents', source: 'Fee', transform: { kind: 'convert_unit', from: 'gb' } },
			'rule 1 (monthly_fee_cents): unit gb is not a money unit'
		],
		[
			{ target: 'last_name', source: 'Name', transform: { kind: 'split_name', part: 'first' } },
			'rule 1 (last_name): split_name first does not produce last_name'
		],
		[
			{ target: 'plan', source: 'Plan', transform: { kind: 'lookup', table: 'country' } },
			'rule 1 (plan): the country table does not produce plan'
		]
	])('refuses %j', (rule, message) => {
		expect(errorsOf([rule])).toEqual([message]);
	});

	it('names the second rule for a target', () => {
		expect(errorsOf([EMAIL, EMAIL])).toEqual(['rule 2 (email): a second rule for this target field']);
	});

	it('reports every faulty rule, in rule order', () => {
		expect(errorsOf([{ ...EMAIL, source: 'Emial' }, VALID[0], { ...VALID[5], source: null }])).toEqual([
			'rule 1 (email): source column "Emial" is not in this source',
			'rule 3 (plan): only the default transform may have no source column'
		]);
	});
});
