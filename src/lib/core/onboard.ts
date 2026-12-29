import { dryRun, type DryRun, type RecordResult } from './dryrun.ts';
import { extractNotes, type NoteExtraction } from './extract.ts';
import { parseRules } from './rules.ts';
import { TargetRecordSchema, type Customer } from './schemas.ts';
import { suggest, type Suggestion } from './suggest.ts';
import type { SyncRecord } from './sync.ts';
import { toTable, type Table } from './table.ts';

export type { SyncRecord };
export type Onboarding = {
	customerId: string;
	sourceId: string;
	table: Table;
	suggestions: Suggestion[];
	dry: DryRun;
	notes: NoteExtraction[] | null;
	records: RecordResult[];
	sendable: SyncRecord[];
	heldBack: number;
};

// Fills company and storage_mb from the notes where the rules left them empty. A note joins by its ref;
// of several notes with one ref, the first that has the field is used. Outcomes and issues are untouched.
export function mergeExtracted(records: RecordResult[], notes: NoteExtraction[]): RecordResult[] {
	return records.map((record) => {
		const id = record.target.external_id;
		if (record.outcome === 'rejected' || id === undefined) return record;
		const target = { ...record.target };
		const from = (field: 'company' | 'storage_mb') =>
			notes.find((note) => note.ref === id && note[field] !== null)?.[field]?.value;
		const company = TargetRecordSchema.shape.company.safeParse(from('company'));
		if (target.company === undefined && company.success && company.data !== undefined)
			target.company = company.data;
		const storage = TargetRecordSchema.shape.storage_mb.safeParse(from('storage_mb'));
		if (target.storage_mb === undefined && storage.success && storage.data !== undefined)
			target.storage_mb = storage.data;
		return { ...record, target };
	});
}

// What goes to the API: not a rejected record, and not a repeat of an earlier row (the row it repeats is sent).
export function sendable(
	customerId: string,
	records: RecordResult[]
): { records: SyncRecord[]; heldBack: number } {
	const kept = records.filter((record) => record.outcome !== 'rejected');
	const repeat = (record: RecordResult) =>
		record.issues.some((issue) => issue.level === 'warning' && issue.clashesWith !== null);
	return {
		records: kept
			.filter((record) => !repeat(record))
			.map((record) => ({
				key: `${customerId}:${record.target.external_id}`,
				row: record.row,
				record: record.target
			})),
		heldBack: kept.filter(repeat).length
	};
}

// The default pipeline: suggested rules as they stand, dry run, notes merged in, sendable records.
export function onboardDefault(customer: Customer): Onboarding {
	const source = customer.sources.find((s) => s.format !== 'notes');
	if (!source) throw new Error(`${customer.id} has no tabular source`);
	const table = toTable(source);
	const suggestions = suggest(table);
	const parsed = parseRules(
		suggestions.flatMap((suggestion) => suggestion.rule ?? []),
		table.columns
	);
	if (!parsed.ok) throw new Error(`Rules refused: ${parsed.errors[0]}`);
	const dry = dryRun(table, parsed.rules);
	const notesSource = customer.sources.find((s) => s.format === 'notes');
	const notes = notesSource ? extractNotes(toTable(notesSource)) : null;
	const records = notes ? mergeExtracted(dry.records, notes) : dry.records;
	const sent = sendable(customer.id, records);
	return {
		customerId: customer.id,
		sourceId: source.id,
		table,
		suggestions,
		dry,
		notes,
		records,
		sendable: sent.records,
		heldBack: sent.heldBack
	};
}
