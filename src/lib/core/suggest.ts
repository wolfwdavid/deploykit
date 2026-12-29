import {
	DEFAULT_UNIT,
	FULL_NAME_SYNONYMS,
	LOOKUPS,
	PATTERNS,
	SYNONYMS,
	UNITS,
	VALUE_SHARE
} from '../data/heuristics.ts';
import type { Rule, Transform } from './rules.ts';
import { TARGET_FIELDS, type TargetField } from './schemas.ts';
import type { Table } from './table.ts';
import { clean, dateReading, isEmpty, key, parseAmount } from './transforms.ts';

export type Suggestion = { target: TargetField; rule: Rule | null; reason: string };

const isUnit = (word: string) => UNITS.some((u) => u.unit === word);
const familyOf = (unit: string | null) => UNITS.find((u) => u.unit === unit)?.family;

// A header as lower-case words, with the unit it names (if any) taken out.
export function headerTokens(column: string): { tokens: string[]; unit: string | null } {
	const words = column
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.replaceAll('#', ' number ')
		.replaceAll('$', ' usd ')
		.replace(/[^a-z0-9]/g, ' ')
		.split(' ')
		.filter((word) => word !== '');
	return { tokens: words.filter((word) => !isUnit(word)), unit: words.find(isUnit) ?? null };
}

// Fields that can be recognised from their values alone, and how the reason names the values.
const VALUE_TESTS: Partial<Record<TargetField, { label: string; matches: (cell: string) => boolean }>> = {
	email: { label: 'email addresses', matches: (cell) => PATTERNS.email.test(clean(cell)) },
	plan: { label: 'plan names', matches: (cell) => Object.hasOwn(LOOKUPS.plan, key(cell)) },
	monthly_fee_cents: {
		label: 'amounts of money',
		matches: (cell) => familyOf(parseAmount(cell)?.unit ?? null) === 'money'
	},
	storage_mb: {
		label: 'storage sizes',
		matches: (cell) => familyOf(parseAmount(cell)?.unit ?? null) === 'storage'
	},
	start_date: { label: 'dates', matches: (cell) => dateReading(cell) !== null },
	country: { label: 'countries', matches: (cell) => Object.hasOwn(LOOKUPS.country, key(cell)) }
};

export function suggest(table: Table): Suggestion[] {
	const fields = TARGET_FIELDS.map((field) => field.name);
	const heads = table.columns.map(headerTokens);
	// Every suffix of a header's words: "contact email address", "email address", "address".
	const candidates = heads.map((head) => head.tokens.map((_, i) => head.tokens.slice(i).join(' ')));
	const filled = (at: number) =>
		table.rows.map((row) => row[at]).filter((cell): cell is string => cell !== null && !isEmpty(cell));

	const used = new Set<number>();
	const found = new Map<TargetField, { at: number; reason: string; full: boolean }>();
	const free = () => table.columns.map((_, at) => at).filter((at) => !used.has(at));
	const quoted = (at: number) => `header "${table.columns[at]}"`;
	const take = (field: TargetField, at: number, reason: string, full = false) => {
		used.add(at);
		found.set(field, { at, reason, full });
	};
	// A full-name column serves both name fields, and only when neither has a column of its own.
	const takeFull = (at: number, reason: string) => {
		take('first_name', at, reason, true);
		take('last_name', at, reason, true);
	};
	const noName = () => !found.has('first_name') && !found.has('last_name');

	// 1. A header that is a known name for the field.
	const exact = (synonyms: string[]) =>
		free().find((at) => candidates[at].some((candidate) => synonyms.includes(candidate)));
	for (const field of fields) {
		const at = exact(SYNONYMS[field]);
		if (at !== undefined) take(field, at, `${quoted(at)} is a known name for ${field}`);
	}
	if (noName()) {
		const at = exact(FULL_NAME_SYNONYMS);
		if (at !== undefined) {
			takeFull(at, `${quoted(at)} is a known name for a full name, split into first and last`);
		}
	}

	// 2. A header that contains every word of a known name; the longest name wins, then source order.
	const contained = (synonyms: string[]) => {
		let best: { at: number; synonym: string; words: number } | undefined;
		for (const at of free()) {
			for (const synonym of synonyms) {
				const words = synonym.split(' ');
				if (words.every((word) => heads[at].tokens.includes(word)) && words.length > (best?.words ?? 0)) {
					best = { at, synonym, words: words.length };
				}
			}
		}
		return best;
	};
	for (const field of fields) {
		if (found.has(field)) continue;
		const best = contained(SYNONYMS[field]);
		if (best) take(field, best.at, `${quoted(best.at)} contains "${best.synonym}"`);
	}
	if (noName()) {
		const best = contained(FULL_NAME_SYNONYMS);
		if (best) {
			takeFull(
				best.at,
				`${quoted(best.at)} contains "${best.synonym}", a full name, split into first and last`
			);
		}
	}

	// 3. A column whose filled values mostly look like the field.
	for (const field of fields) {
		const test = VALUE_TESTS[field];
		if (found.has(field) || !test) continue;
		for (const at of free()) {
			const cells = filled(at);
			const matching = cells.filter(test.matches).length;
			if (cells.length > 0 && matching * VALUE_SHARE.den >= cells.length * VALUE_SHARE.num) {
				take(field, at, `${matching} of ${cells.length} filled values look like ${test.label}`);
				break;
			}
		}
	}

	return fields.map((field): Suggestion => {
		const hit = found.get(field);
		if (!hit) return { target: field, rule: null, reason: 'no header or value evidence' };
		const cells = filled(hit.at);
		let transform: Transform = { kind: 'trim' };
		let reason = hit.reason;
		if (hit.full) {
			transform = { kind: 'split_name', part: field === 'first_name' ? 'first' : 'last' };
		} else if (field === 'plan' || field === 'country') {
			transform = { kind: 'lookup', table: field };
		} else if (field === 'start_date') {
			const dmy = cells.filter((cell) => dateReading(cell) === 'dmy').length;
			const mdy = cells.filter((cell) => dateReading(cell) === 'mdy').length;
			const order = dmy > mdy ? 'dmy' : 'mdy';
			transform = { kind: 'parse_date', order };
			reason +=
				dmy === 0 && mdy === 0
					? '; no value settles day or month first, assumed month-first'
					: `; ${dmy} values can only be day-first and ${mdy} only month-first, read as ${order === 'dmy' ? 'day-first' : 'month-first'}`;
		} else if (field === 'monthly_fee_cents' || field === 'storage_mb') {
			const family = field === 'monthly_fee_cents' ? 'money' : 'storage';
			const header = heads[hit.at].unit;
			let from = DEFAULT_UNIT[family];
			if (header !== null && familyOf(header) === family) {
				from = header;
				reason += `; unit ${from} from the header`;
			} else {
				// The unit most cells carry; a tie goes to the earlier entry of UNITS.
				let most = 0;
				for (const { unit } of UNITS.filter((u) => u.family === family)) {
					const carrying = cells.filter((cell) => parseAmount(cell)?.unit === unit).length;
					if (carrying > most) {
						most = carrying;
						from = unit;
					}
				}
				reason +=
					most > 0
						? `; unit ${from} from ${most} of ${cells.length} filled values`
						: `; no unit in the header or the values, assumed ${from}`;
			}
			transform = { kind: 'convert_unit', from };
		}
		return { target: field, rule: { target: field, source: table.columns[hit.at], transform }, reason };
	});
}
