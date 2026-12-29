import type { Source } from './schemas.ts';

// One cell per column, in column order.
export type Table = { columns: string[]; rows: (string | null)[][] };

// The first line is the header. Cells are kept as written, not trimmed; an empty cell is ''.
export function parseCsv(text: string): Table {
	const lines: string[][] = [];
	let line: string[] = [];
	let cell = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quoted) {
			if (ch !== '"') cell += ch;
			else if (text[i + 1] === '"') {
				cell += '"';
				i++;
			} else quoted = false;
		} else if (ch === '"' && cell === '') quoted = true;
		else if (ch === ',') {
			line.push(cell);
			cell = '';
		} else if (ch === '\n') {
			line.push(cell);
			lines.push(line);
			line = [];
			cell = '';
		} else cell += ch;
	}
	if (quoted) throw new Error('CSV: a quoted cell is never closed');
	line.push(cell);
	lines.push(line);
	const [columns, ...rows] = lines;
	rows.forEach((row, index) => {
		if (row.length !== columns.length) {
			throw new Error(`CSV: line ${index + 2} has ${row.length} cells, the header has ${columns.length}`);
		}
	});
	return { columns, rows };
}

type Json = null | string | number | boolean | Json[] | { [key: string]: Json };

const isObject = (value: Json): value is { [key: string]: Json } =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

// Nested objects become dotted paths; a left-out key or null is null; numbers become their string.
export function flattenJson(text: string): Table {
	const parsed = JSON.parse(text) as Json;
	if (!Array.isArray(parsed) || !parsed.every(isObject)) {
		throw new Error('JSON: expected an array of objects');
	}
	const columns: string[] = [];
	const records = parsed.map((item) => {
		const record = new Map<string, string | null>();
		const walk = (value: Json, path: string) => {
			if (isObject(value)) {
				for (const [key, inner] of Object.entries(value)) walk(inner, path ? `${path}.${key}` : key);
				return;
			}
			if (!columns.includes(path)) columns.push(path);
			record.set(
				path,
				value === null ? null : typeof value === 'string' ? value : JSON.stringify(value)
			);
		};
		walk(item, '');
		return record;
	});
	return { columns, rows: records.map((record) => columns.map((column) => record.get(column) ?? null)) };
}

export function toTable(source: Source): Table {
	if (source.format === 'csv') return parseCsv(source.text);
	if (source.format === 'json') return flattenJson(source.text);
	// Notes: one row per line, "[ref] text", split at the first "] ".
	return {
		columns: ['Ref', 'Note'],
		rows: source.text.split('\n').map((line) => {
			const at = line.indexOf('] ');
			if (!line.startsWith('[') || at < 0) throw new Error(`Notes: no "[ref] " at the start of "${line}"`);
			return [line.slice(1, at), line.slice(at + 2)];
		})
	};
}
