import { EMPTY_TOKENS, LOOKUPS, MONTHS, PATTERNS, UNITS } from '../data/heuristics.ts';
import type { Transform } from './rules.ts';

export const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
export const key = (value: string) => clean(value).toLowerCase().replaceAll('.', '');

export function isEmpty(cell: string | null): boolean {
	return cell === null || EMPTY_TOKENS.includes(key(cell));
}

// scaled: the digits read as one whole number; digits: how many of them are decimals.
export function parseAmount(cell: string): { scaled: number; digits: number; unit: string | null } | null {
	const match = PATTERNS.amount.exec(clean(cell));
	if (!match) return null;
	const decimals = match[3] ?? '';
	return {
		scaled: Number(match[2].replaceAll(',', '') + decimals),
		digits: decimals.length,
		unit: match[1] ? 'usd' : (match[4]?.toLowerCase() ?? null)
	};
}

type DateRead =
	| { reading: 'fixed' | 'dmy' | 'mdy'; y: number; m: number; d: number }
	| { reading: 'either'; y: number; a: number; b: number };

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const valid = (y: number, m: number, d: number) =>
	m >= 1 && m <= 12 && d >= 1 && d <= [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

function readDate(cell: string): DateRead | null {
	const text = clean(cell);
	const month = (name: string) => (MONTHS as Record<string, number | undefined>)[name.toLowerCase()] ?? 0;
	let match: RegExpExecArray | null;
	let found: DateRead | null = null;
	if ((match = PATTERNS.dateIso.exec(text))) {
		found = { reading: 'fixed', y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
	} else if ((match = PATTERNS.dateMonthFirst.exec(text))) {
		found = { reading: 'fixed', y: Number(match[3]), m: month(match[1]), d: Number(match[2]) };
	} else if ((match = PATTERNS.dateDayFirst.exec(text))) {
		found = { reading: 'fixed', y: Number(match[3]), m: month(match[2]), d: Number(match[1]) };
	} else if ((match = PATTERNS.dateNumeric.exec(text))) {
		const [a, b, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
		if (a > 12 && b <= 12) found = { reading: 'dmy', y, m: b, d: a };
		else if (b > 12 && a <= 12) found = { reading: 'mdy', y, m: a, d: b };
		else if (a <= 12 && b <= 12) found = { reading: 'either', y, a, b };
	}
	if (!found) return null;
	if (found.reading === 'either') return found.a >= 1 && found.b >= 1 ? found : null;
	return valid(found.y, found.m, found.d) ? found : null;
}

// Which day and month order a value allows; null when it is no date.
export function dateReading(cell: string): 'dmy' | 'mdy' | 'either' | 'fixed' | null {
	return readDate(cell)?.reading ?? null;
}

export type TransformResult =
	| { ok: true; value: string | null; ambiguous: boolean }
	| { ok: false; reason: string };

const done = (value: string | null, ambiguous = false): TransformResult => ({ ok: true, value, ambiguous });
const fail = (reason: string): TransformResult => ({ ok: false, reason });
const two = (n: number) => (n < 10 ? '0' : '') + n;

export function applyTransform(transform: Transform, cell: string | null): TransformResult {
	if (cell === null || isEmpty(cell)) return done(transform.kind === 'default' ? transform.value : null);
	const text = clean(cell);
	switch (transform.kind) {
		case 'trim':
		case 'default':
			return done(text);
		case 'lookup': {
			const table: Record<string, string> = LOOKUPS[transform.table];
			return Object.hasOwn(table, key(cell))
				? done(table[key(cell)])
				: fail(`"${cell}" is not in the ${transform.table} table`);
		}
		case 'split_name': {
			const comma = text.indexOf(',');
			const space = text.indexOf(' ');
			const [first, last] =
				comma >= 0
					? [clean(text.slice(comma + 1)), clean(text.slice(0, comma))]
					: space >= 0
						? [text.slice(0, space), text.slice(space + 1)]
						: [text, ''];
			const part = transform.part === 'first' ? first : last;
			return part ? done(part) : fail(`only one name in "${cell}"`);
		}
		case 'convert_unit': {
			const amount = parseAmount(cell);
			if (!amount) return fail(`"${cell}" is not an amount`);
			const family = UNITS.find((u) => u.unit === transform.from)?.family;
			const unit = UNITS.find((u) => u.unit === (amount.unit ?? transform.from));
			if (!unit) return fail(`"${cell}": unknown unit "${amount.unit}"`);
			if (unit.family !== family) return fail(`"${cell}": ${unit.unit} is not a ${family} unit`);
			let power = 1;
			for (let i = 0; i < amount.digits; i++) power *= 10;
			const total = amount.scaled * unit.per;
			if (total % power !== 0) {
				return fail(`"${cell}" is not a whole number of ${family === 'money' ? 'cents' : 'megabytes'}`);
			}
			return done(String(total / power));
		}
		case 'parse_date': {
			const date = readDate(cell);
			if (!date) return fail(`"${cell}" is not a date`);
			if (date.reading !== 'either') return done(`${date.y}-${two(date.m)}-${two(date.d)}`);
			const [d, m] = transform.order === 'dmy' ? [date.a, date.b] : [date.b, date.a];
			return done(`${date.y}-${two(m)}-${two(d)}`, true);
		}
	}
}
