import type { Rule } from './rules.ts';
import { TARGET_FIELDS, TargetRecordSchema, type TargetField, type TargetRecord } from './schemas.ts';
import type { Table } from './table.ts';
import { applyTransform, dateReading } from './transforms.ts';

export type Issue = {
	field: TargetField;
	level: 'warning' | 'reject';
	reason: string;
	clashesWith: number | null;
};
export type RecordResult = {
	row: number;
	outcome: 'mapped' | 'warned' | 'rejected';
	target: Partial<TargetRecord>;
	issues: Issue[];
};
export type DryRun = {
	total: number;
	mapped: number;
	warned: number;
	rejected: number;
	records: RecordResult[];
};

const rejected = (record: RecordResult) => record.issues.some((issue) => issue.level === 'reject');

// Applies the rules to every row. Nothing is sent anywhere; every row ends with exactly one outcome.
export function dryRun(table: Table, rules: Rule[]): DryRun {
	// A date column is mixed when some value can only be day-first and another only month-first.
	const mixed = (at: number) => {
		const readings = table.rows.map((row) => (row[at] === null ? null : dateReading(row[at])));
		return readings.includes('dmy') && readings.includes('mdy');
	};

	const records = table.rows.map((cells, index): RecordResult => {
		const target: Record<string, string | number> = {};
		const issues: Issue[] = [];
		for (const { name: field, required, type } of TARGET_FIELDS) {
			const reject = (reason: string) => issues.push({ field, level: 'reject', reason, clashesWith: null });
			// A required field that cannot be produced rejects the row; an optional one is left empty.
			const failed = (reason: string) =>
				required
					? reject(reason)
					: issues.push({ field, level: 'warning', reason: `${reason}, left empty`, clashesWith: null });

			const rule = rules.find((r) => r.target === field);
			if (!rule) {
				if (required) reject('no rule maps this required field');
				continue;
			}
			const at = rule.source === null ? -1 : table.columns.indexOf(rule.source);
			const result = applyTransform(rule.transform, at < 0 ? null : cells[at]);
			if (!result.ok) {
				failed(result.reason);
				continue;
			}
			if (result.value === null) {
				if (required) reject('empty in the source');
				continue;
			}
			let value: string | number = result.value;
			if (field === 'monthly_fee_cents' || field === 'storage_mb') {
				if (!/^\d+$/.test(result.value)) {
					failed(`"${result.value}" is not a whole number`);
					continue;
				}
				value = Number(result.value);
			}
			if (!TargetRecordSchema.shape[field].safeParse(value).success) {
				failed(`"${result.value}" is not a valid ${type}`);
				continue;
			}
			target[field] = value;
			if (rule.transform.kind === 'parse_date' && result.ambiguous && mixed(at)) {
				issues.push({
					field,
					level: 'warning',
					reason: `two day and month orders in this column, read as ${rule.transform.order === 'dmy' ? 'day-first' : 'month-first'}`,
					clashesWith: null
				});
			}
		}
		return { row: index + 1, outcome: 'mapped', target, issues };
	});

	// Rows sharing an external_id: the first is the reference; a later one repeats it or clashes with it.
	const references = new Map<string, RecordResult>();
	for (const record of records) {
		const id = record.target.external_id;
		if (rejected(record) || id === undefined) continue;
		const reference = references.get(id);
		if (!reference) {
			references.set(id, record);
			continue;
		}
		const differing = TARGET_FIELDS.map((field) => field.name).filter(
			(field) => record.target[field] !== reference.target[field]
		);
		if (differing.length === 0) {
			record.issues.push({
				field: 'external_id',
				level: 'warning',
				reason: `duplicate of row ${reference.row}`,
				clashesWith: reference.row
			});
			continue;
		}
		const clash = (mine: RecordResult, other: RecordResult) =>
			mine.issues.push({
				field: differing[0],
				level: 'reject',
				reason: `conflicts with row ${other.row} on ${differing.join(', ')}`,
				clashesWith: other.row
			});
		clash(record, reference);
		clash(reference, record);
	}

	const count = { mapped: 0, warned: 0, rejected: 0 };
	for (const record of records) {
		record.outcome = rejected(record) ? 'rejected' : record.issues.length > 0 ? 'warned' : 'mapped';
		count[record.outcome]++;
	}
	return { total: records.length, ...count, records };
}
