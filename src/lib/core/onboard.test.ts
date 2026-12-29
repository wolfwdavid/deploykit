import { describe, expect, it } from 'vitest';
import { CUSTOMERS } from './customers.ts';
import type { Issue, RecordResult } from './dryrun.ts';
import type { NoteExtraction } from './extract.ts';
import { mergeExtracted, onboardDefault, sendable } from './onboard.ts';

const record = (
	row: number,
	target: RecordResult['target'],
	issues: Issue[] = []
): RecordResult => ({
	row,
	outcome: issues.some((i) => i.level === 'reject')
		? 'rejected'
		: issues.length > 0
			? 'warned'
			: 'mapped',
	target,
	issues
});
const note = (
	row: number,
	ref: string,
	company: string | null,
	storage: number | string | null
): NoteExtraction => ({
	row,
	ref,
	company: company === null ? null : { value: company, matched: 'c' },
	storage_mb: storage === null ? null : { value: storage, matched: 's' }
});
const reject: Issue = {
	field: 'email',
	level: 'reject',
	reason: 'empty in the source',
	clashesWith: null
};
const repeat: Issue = {
	field: 'external_id',
	level: 'warning',
	reason: 'duplicate of row 1',
	clashesWith: 1
};
const plain: Issue = {
	field: 'company',
	level: 'warning',
	reason: 'left empty',
	clashesWith: null
};

describe('mergeExtracted', () => {
	const records = [
		record(1, { external_id: 'A1' }),
		record(2, { external_id: 'A2', company: 'Kept Ltd' }, [plain]),
		record(3, { external_id: 'A3' }, [reject]),
		record(4, { external_id: 'A1' }, [repeat]),
		record(5, { external_id: 'A5' }),
		record(6, { external_id: 'A6' })
	];
	const notes = [
		note(1, 'A1', null, 2048),
		note(2, 'A1', 'First Co', 4096),
		note(3, 'A1', 'Second Co', null),
		note(4, 'A2', 'Other Ltd', 512),
		note(5, 'A3', 'Rejected Co', 100),
		// Neither value fits the target field: storage must be a positive whole number, company a text.
		note(6, 'A5', '', 1.5),
		note(7, 'ZZ', 'Nobody Co', 1)
	];
	const merged = mergeExtracted(records, notes);

	it('joins by ref and uses the first note that has the field', () => {
		expect(merged[0].target).toEqual({
			external_id: 'A1',
			company: 'First Co',
			storage_mb: 2048
		});
	});
	it('joins every non-rejected record with that id', () => {
		expect(merged[3].target).toEqual({
			external_id: 'A1',
			company: 'First Co',
			storage_mb: 2048
		});
	});
	it('never overwrites a field the rules produced', () => {
		expect(merged[1].target).toEqual({
			external_id: 'A2',
			company: 'Kept Ltd',
			storage_mb: 512
		});
	});
	it('leaves a rejected record alone', () => {
		expect(merged[2]).toEqual(records[2]);
	});
	it('does not merge a value the target field refuses', () => {
		expect(merged[4].target).toEqual({ external_id: 'A5' });
		expect(
			mergeExtracted([record(1, { external_id: 'A5' })], [note(1, 'A5', null, '40')])[0].target
		).toEqual({
			external_id: 'A5'
		});
	});
	it('leaves a record without a note as it was, and outcomes and issues untouched', () => {
		expect(merged[5]).toEqual(records[5]);
		expect(merged.map((r) => [r.row, r.outcome, r.issues])).toEqual(
			records.map((r) => [r.row, r.outcome, r.issues])
		);
		expect(records[0].target).toEqual({ external_id: 'A1' });
	});
});

describe('sendable', () => {
	it('leaves out rejected records and repeats, and keys each record by customer and id', () => {
		const sent = sendable('acme', [
			record(1, { external_id: 'A1' }),
			record(2, { external_id: 'A2' }, [plain]),
			record(3, { external_id: 'A3' }, [reject]),
			record(4, { external_id: 'A1' }, [repeat]),
			record(5, { external_id: 'A2' }, [plain, { ...repeat, clashesWith: 2 }])
		]);
		expect(sent.heldBack).toBe(2);
		expect(sent.records).toEqual([
			{ key: 'acme:A1', row: 1, record: { external_id: 'A1' } },
			{ key: 'acme:A2', row: 2, record: { external_id: 'A2' } }
		]);
	});
});

describe('onboardDefault on the bundled customers', () => {
	it.each(CUSTOMERS.map((c) => [c.id, c] as const))('%s adds up', (_id, customer) => {
		const run = onboardDefault(customer);
		expect(run.customerId).toBe(customer.id);
		expect(run.records).toHaveLength(run.table.rows.length);
		expect(run.records.map((r) => r.row)).toEqual(run.table.rows.map((_, i) => i + 1));
		expect(new Set(run.sendable.map((r) => r.key)).size).toBe(run.sendable.length);
		expect(run.sendable.length + run.heldBack + run.dry.rejected).toBe(run.dry.total);
		const hasNotes = customer.sources.some((s) => s.format === 'notes');
		expect(run.notes === null).toBe(!hasNotes);
		expect(run.records.map((r) => [r.outcome, r.issues])).toEqual(
			run.dry.records.map((r) => [r.outcome, r.issues])
		);
	});
});
