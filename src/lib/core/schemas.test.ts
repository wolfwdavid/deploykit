import { describe, expect, it } from 'vitest';
import { TARGET_FIELDS, TargetRecordSchema } from './schemas.ts';

const complete = {
	external_id: 'A1',
	first_name: 'Lena',
	last_name: 'Okafor',
	email: 'lena@a.example',
	company: 'Amber Mill Ltd',
	plan: 'team',
	monthly_fee_cents: 9900,
	storage_mb: 10240,
	start_date: '2026-03-04',
	country: 'US'
};

describe('target schema', () => {
	it('lists the schema fields in order', () => {
		expect(TARGET_FIELDS.map((field) => field.name)).toEqual(Object.keys(TargetRecordSchema.shape));
		expect(TARGET_FIELDS).toHaveLength(10);
	});

	it('marks a field required exactly when the schema refuses its absence', () => {
		for (const field of TARGET_FIELDS) {
			const absentAllowed = TargetRecordSchema.shape[field.name].safeParse(undefined).success;
			expect(field.required, field.name).toBe(!absentAllowed);
		}
		expect(TARGET_FIELDS.filter((field) => !field.required).map((field) => field.name)).toEqual([
			'company',
			'storage_mb'
		]);
	});

	it('accepts a complete record and refuses a faulty one', () => {
		expect(TargetRecordSchema.safeParse(complete).success).toBe(true);
		for (const fault of [
			{ nickname: 'Len' },
			{ plan: 'gold' },
			{ start_date: '03/04/2026' },
			{ country: 'us' },
			{ monthly_fee_cents: 12.5 }
		]) {
			expect(TargetRecordSchema.safeParse({ ...complete, ...fault }).success, JSON.stringify(fault)).toBe(
				false
			);
		}
	});
});
