import { DEFAULT_UNIT } from '../data/heuristics.ts';
import { NOTE_PATTERNS, STORAGE_WORDS } from '../data/patterns.ts';
import type { Table } from './table.ts';
import { applyTransform, clean, isEmpty } from './transforms.ts';

export type Found = { value: string | number; matched: string };
export type NoteExtraction = {
	row: number;
	ref: string;
	company: Found | null;
	storage_mb: Found | null;
};

// The patterns are tried in order; the first that matches wins, whatever it captured.
function first(patterns: RegExp[], note: string): RegExpExecArray | null {
	for (const pattern of patterns) {
		const match = pattern.exec(note);
		if (match) return match;
	}
	return null;
}

function company(note: string): Found | null {
	const match = first(NOTE_PATTERNS.company, note);
	if (!match || isEmpty(match[1])) return null;
	return { value: clean(match[1]), matched: match[0] };
}

function storage(note: string): Found | null {
	const match = first(NOTE_PATTERNS.storage, note);
	if (!match) return null;
	// The last pattern captures no unit word: the number is read in the default storage unit.
	const word = (match[2] as string | undefined)?.toLowerCase();
	if (word !== undefined && !Object.hasOwn(STORAGE_WORDS, word)) return null;
	const unit = word === undefined ? DEFAULT_UNIT.storage : STORAGE_WORDS[word];
	const result = applyTransform({ kind: 'convert_unit', from: DEFAULT_UNIT.storage }, `${match[1]} ${unit}`);
	if (!result.ok || result.value === null || !/^[1-9]\d*$/.test(result.value)) return null;
	return { value: Number(result.value), matched: match[0] };
}

// Reads a notes table (columns Ref and Note) with explicit patterns only; one entry per row.
export function extractNotes(table: Table): NoteExtraction[] {
	const [refAt, noteAt] = [table.columns.indexOf('Ref'), table.columns.indexOf('Note')];
	return table.rows.map((cells, index) => {
		const note = cells[noteAt] ?? '';
		return {
			row: index + 1,
			ref: clean(cells[refAt] ?? ''),
			company: company(note),
			storage_mb: storage(note)
		};
	});
}
