// How account notes usually word a company and a storage amount; written before any customer's notes were read, not adjusted to them.

// A capture ends at a semicolon, a comma, a line end, or a full stop followed by white space or the end of the text.
const NAME = String.raw`((?:[^;,\n\r.]|\.(?!\s|$))+)`;
// Digits with optional thousands commas and an optional decimal part.
const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const UNIT = String.raw`(kilobytes?|megabytes?|gigabytes?|terabytes?|megs?|gigs?|kb|mb|gb|tb)\b`;
// Up to 40 characters that stay inside one sentence.
const GAP = String.raw`[^.;\n\r]{0,40}?`;

const pattern = (source: string) => new RegExp(source, 'i');

// Tried in order; the first match wins.
export const NOTE_PATTERNS = {
	company: [
		pattern(
			String.raw`\b(?:company|employer|organisation|organization|org|firm|business)(?:\s+name)?\s*(?:[:=-]|\bis\b)\s*${NAME}`
		),
		pattern(String.raw`\b(?:works|work|working|employed)\s+(?:at|for|with)\s+${NAME}`),
		pattern(String.raw`\b(?:contact|buyer|rep|representative|manager)\s+(?:at|for|from)\s+${NAME}`),
		pattern(String.raw`\bon\s+behalf\s+of\s+${NAME}`)
	],
	// Patterns 1 to 3 capture an amount and a unit word; pattern 4 captures a bare whole number, read in the default storage unit.
	storage: [
		pattern(String.raw`\bstorage\b${GAP}${AMOUNT}\s*${UNIT}`),
		pattern(String.raw`${AMOUNT}\s*${UNIT}${GAP}\b(?:storage|quota|disk|space|allowance)\b`),
		pattern(String.raw`\b(?:quota|disk|space|allowance|capacity)\b${GAP}${AMOUNT}\s*${UNIT}`),
		pattern(String.raw`\bstorage\s*[:=-]?\s*(\d+)\b(?![.,]\d)`)
	]
};

// Unit words as written, to the storage unit names in the unit table. Kilobytes are not in that table and are left out.
export const STORAGE_WORDS: Record<string, string> = {
	mb: 'mb',
	megabyte: 'mb',
	megabytes: 'mb',
	meg: 'mb',
	megs: 'mb',
	gb: 'gb',
	gigabyte: 'gb',
	gigabytes: 'gb',
	gig: 'gb',
	gigs: 'gb',
	tb: 'tb',
	terabyte: 'tb',
	terabytes: 'tb'
};

export const EXTRACTED_FIELDS = [
	{ name: 'company', meaning: 'the organisation the note says the contact works for' },
	{ name: 'storage_mb', meaning: 'the storage amount the note states, in megabytes' }
] as const;
