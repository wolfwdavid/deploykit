import { PLANS, type Customer, type TargetField, type TargetRecord } from './schemas.ts';

// Three invented customers and, beside them, the records a correct mapping should produce.
// Every name below is made up. Arithmetic is + - * / % and Math.floor only, so every engine agrees.

export const SEED = 20261228;

// Park-Miller: the product stays below 2^53, so it is exact in a double.
export function lehmer(seed: number): () => number {
	let s = seed;
	return () => {
		s = (s * 48271) % 2147483647;
		return s;
	};
}

export type TruthRow = {
	entity: string;
	kind: 'base' | 'duplicate' | 'conflict';
	changed: TargetField | null;
	missing: TargetField | null;
};
export type Truth = Record<string, { entities: Record<string, TargetRecord>; rows: TruthRow[] }>;

const FIRST = [
	'Ada', 'Bram', 'Cora', 'Dell', 'Edda', 'Finn', 'Greta', 'Hale', 'Ines', 'Jory',
	'Kiva', 'Lars', 'Mina', 'Nico', 'Opal', 'Pax', 'Quin', 'Rhea', 'Sol', 'Tess',
	'Uma', 'Vale', 'Wren', 'Xan', 'Yara', 'Zeke', 'Alba', 'Birk', 'Cleo', 'Dax',
	'Elke', 'Faye', 'Gus', 'Hana', 'Ivo', 'Juno', 'Kit', 'Lena', 'Milo', 'Nell'
];
const FIRST_TWO = ['Mary Anne', 'Jean Luc', 'Anna Lise', 'Juan Pablo', 'Lee Ann', 'Rose Marie'];
const LAST = [
	'Okafor', 'Lindqvist', 'Marsh', 'Tanaka', 'Brandt', 'Castell', 'Dufour', 'Eklund', 'Farrow', 'Grieve',
	'Halloran', 'Ibsen', 'Jarvie', 'Kestrel', 'Lomax', 'Moreau', 'Nakata', 'Orlov', 'Pryce', 'Quarry',
	'Rasku', 'Sorrel', 'Thackeray', 'Underhill', 'Varga', 'Whitlock', 'Yoder', 'Zamora', 'Abara', 'Bexley',
	'Corwin', 'Draycott', 'Ennis', 'Fenwick', 'Galloway', 'Hartnell', 'Iwata', 'Jessop', 'Kovac', 'Lund'
];
const LAST_MULTI = ['de la Cruz', 'van Dijk', 'Le Roux', 'von Arx', 'Ben Amar', 'Del Rio'];
const WORD_A = [
	'Amber', 'Birch', 'Cinder', 'Dapple', 'Ember', 'Fallow', 'Gossamer', 'Harbor',
	'Indigo', 'Juniper', 'Kelp', 'Larkspur', 'Mossy', 'Nettle', 'Osprey', 'Pebble'
];
const WORD_B = [
	'Lantern', 'Mill', 'Works', 'Foundry', 'Orchard', 'Signal', 'Harvest', 'Anchor',
	'Thread', 'Kiln', 'Loom', 'Bridge', 'Meadow', 'Granary', 'Beacon', 'Compass'
];
const SUFFIX = [' Ltd', ' Inc', ' Co', ' Group', ' & Sons', ', LLC'];
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const STORAGE = {
	starter: [512, 1024, 2048, 5120],
	team: [10240, 51200, 102400],
	enterprise: [512000, 1048576, 2097152]
};

// Planted mess, in the order it is handed out.
const MISSING: TargetField[] = [
	'email',
	'last_name',
	'start_date',
	'plan',
	'monthly_fee_cents',
	'external_id',
	'country'
];
const CHANGED: TargetField[] = ['email', 'monthly_fee_cents', 'plan', 'start_date', 'country'];

type Plan = (typeof PLANS)[number];
type Entity = {
	id: string;
	first: string;
	last: string;
	email: string;
	domain: string;
	company: string | undefined;
	plan: Plan;
	fee: number;
	storage: number;
	year: number;
	month: number;
	day: number;
	country: string;
};
// slot: the position of the missing field in MISSING, or -1.
type Row = Omit<TruthRow, 'entity'> & { entity: Entity; slot: number };
type Draws = number[];

const two = (n: number) => (n < 10 ? '0' : '') + n;
const three = (n: number) => (n < 100 ? '0' : '') + two(n);
const iso = (e: Entity) => `${e.year}-${two(e.month)}-${two(e.day)}`;
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const letters = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');
const tier = (e: Entity) => PLANS.indexOf(e.plan);

const dollars = (cents: number) => Math.floor(cents / 100) + '.' + two(cents % 100);
// One comma is enough: no fee reaches a million dollars.
function dollarsWithComma(cents: number): string {
	const whole = Math.floor(cents / 100);
	const text = whole < 1000 ? String(whole) : Math.floor(whole / 1000) + ',' + three(whole % 1000);
	return text + '.' + two(cents % 100);
}

function storageText(mb: number, inMb: boolean): string {
	if (inMb) return mb + ' MB';
	if (mb % 524288 === 0) return mb / 1048576 + ' TB';
	if (mb % 512 === 0) return mb / 1024 + ' GB';
	return mb + ' MB';
}

const csv = (lines: string[][]) =>
	lines
		.map((line) =>
			line.map((cell) => (/[,"]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell)).join(',')
		)
		.join('\n');

const TALLOW_COUNTRY: Record<string, string[]> = {
	US: ['United States', 'USA', 'U.S.'],
	CA: ['Canada', 'Canada', 'CA'],
	GB: ['United Kingdom', 'UK', 'Great Britain'],
	BR: ['Brazil', 'Brasil', 'BR']
};

function tallowLine({ entity: e, missing, slot }: Row, [r1, r2, r3, r4, r5, r6, r7, r8]: Draws): string[] {
	const blank = slot <= 4 ? '' : 'N/A';
	const put = (field: TargetField, text: string) => (missing === field ? blank : text);
	// One name column: a missing last name leaves the first name alone.
	let name =
		missing === 'last_name'
			? e.first
			: r1 % 100 < 15
				? `${e.last}, ${e.first}`
				: `${e.first} ${e.last}`;
	if (r2 % 10 === 0) name = ` ${name} `;
	const p = r3 % 10;
	const plan =
		p <= 5
			? capital(e.plan)
			: p <= 7
				? e.plan.toUpperCase()
				: p === 8
					? ['Basic', 'Pro', 'Ent.'][tier(e)]
					: `${e.plan} plan`;
	const d = r6 % 10;
	const started =
		d <= 6
			? `${two(e.month)}/${two(e.day)}/${e.year}`
			: d <= 8
				? iso(e)
				: `${MONTH_ABBR[e.month - 1]} ${e.day}, ${e.year}`;
	return [
		put('external_id', e.id),
		name,
		put('email', e.email),
		e.company ?? '',
		put('plan', plan),
		put('monthly_fee_cents', (r4 % 10 < 3 ? '$' : '') + dollarsWithComma(e.fee)),
		storageText(e.storage, r5 % 5 === 0),
		put('start_date', started),
		put('country', TALLOW_COUNTRY[e.country][r7 % 3]),
		FIRST[r8 % 40],
		`${two(1 + (r8 % 11))}/${two(1 + (r1 % 28))}/2026`
	];
}

function quillObject({ entity: e, missing, slot }: Row, r: Draws, index: number): object {
	// A left-out key (undefined is dropped by JSON.stringify) or a null value.
	const blank = slot <= 3 ? undefined : null;
	const put = <T>(field: TargetField, value: T) => (missing === field ? blank : value);
	const d = r[5] % 20;
	const started =
		d <= 14 ? iso(e) : d <= 17 ? `${iso(e)}T00:00:00Z` : `${e.day} ${MONTH_ABBR[e.month - 1]} ${e.year}`;
	return {
		account: { id: put('external_id', Number(e.id)), org: e.company },
		contact: {
			givenName: e.first,
			familyName: put('last_name', e.last),
			emailAddress: put('email', e.email)
		},
		subscription: {
			tier: put('plan', r[2] % 10 < 9 ? e.plan : `T${tier(e) + 1}`),
			amount: put('monthly_fee_cents', e.fee),
			quotaMb: e.storage,
			startedAt: put('start_date', started)
		},
		address: { country: put('country', r[6] % 10 === 0 ? e.country.toLowerCase() : e.country) },
		meta: { source: 'crm-export', batch: 1 + Math.floor(index / 40) }
	};
}

function marrowbyLine({ entity: e, missing, slot }: Row, r: Draws): string[] {
	const blank = slot <= 4 ? '' : slot === 5 ? '-' : 'n/a';
	const put = (field: TargetField, text: string) => (missing === field ? blank : text);
	const p = r[2] % 10;
	const d = r[5] % 20;
	const dd = two(e.day);
	const mm = two(e.month);
	return [
		put('external_id', e.id),
		e.first,
		put('last_name', r[1] % 10 === 0 ? ` ${e.last} ` : e.last),
		put('email', e.email),
		put('plan', p <= 6 ? capital(e.plan) : p <= 8 ? e.plan : ['S', 'T', 'E'][tier(e)]),
		put('monthly_fee_cents', r[3] % 5 < 4 ? `${dollars(e.fee)} USD` : `${e.fee} cents`),
		// A second office writes the month first.
		put(
			'start_date',
			d <= 11 ? `${dd}/${mm}/${e.year}` : d <= 16 ? `${dd}.${mm}.${e.year}` : `${mm}/${dd}/${e.year}`
		),
		put('country', e.country === 'GB' && r[6] % 2 === 0 ? 'UK' : e.country),
		FIRST[r[7] % 40],
		`${dd}/${mm}/2027`
	];
}

function marrowbyNote({ entity: e }: Row, r: Draws): string {
	const storage = storageText(e.storage, r[4] % 5 === 0);
	let n = r[0] % 6;
	if (e.company === undefined && n <= 3) n = 4;
	const text = [
		`Works at ${e.company}. Asked for ${storage} of storage.`,
		`${storage} quota agreed on the kickoff call; company is ${e.company}.`,
		`Company: ${e.company} / storage ${storage}`,
		`Called twice about invoices. Employer ${e.company}. Needs ${storage}.`,
		`Storage: ${storage}. No other notes.`,
		'Prefers email contact. Call back in 2 weeks.'
	][n];
	return `[${e.id}] ${text}`;
}

const SPECS = [
	{
		id: 'tallow-pine',
		name: 'Tallow & Pine Supply',
		about: 'A building-supplies wholesaler. Its accounts arrive as one export from a billing spreadsheet.',
		countries: ['US', 'US', 'US', 'US', 'US', 'US', 'CA', 'CA', 'GB', 'BR'],
		externalId: (e: number) => `AC-${10000 + 7 * e}`
	},
	{
		id: 'quillfeather',
		name: 'Quillfeather Labs',
		about: 'A software company. Its accounts arrive as a dump from the API of its customer system.',
		countries: ['US', 'US', 'US', 'DE', 'DE', 'JP', 'JP', 'FR', 'GB', 'CA'],
		externalId: (e: number) => String(50000 + 13 * e)
	},
	{
		id: 'marrowby',
		name: 'Marrowby Freight',
		about:
			'A freight forwarder. Its accounts arrive as a spreadsheet export; company and storage are only in free-text account notes.',
		countries: ['GB', 'GB', 'GB', 'GB', 'DE', 'DE', 'NL', 'NL', 'FR', 'US'],
		externalId: (e: number) => `K${1000 + 3 * e}`
	}
];

function conflicting(e: Entity, field: TargetField): Entity {
	if (field === 'email') return { ...e, email: `accounts@${e.domain}` };
	if (field === 'monthly_fee_cents') return { ...e, fee: e.fee + 1000 };
	if (field === 'plan') return { ...e, plan: PLANS[(tier(e) + 1) % PLANS.length] };
	if (field === 'start_date') return { ...e, year: e.year === 2026 ? 2025 : e.year + 1 };
	return { ...e, country: e.country === 'US' ? 'CA' : 'US' };
}

function expected(e: Entity): TargetRecord {
	return {
		external_id: e.id,
		first_name: e.first,
		last_name: e.last,
		email: e.email,
		...(e.company === undefined ? {} : { company: e.company }),
		plan: e.plan,
		monthly_fee_cents: e.fee,
		storage_mb: e.storage,
		start_date: iso(e),
		country: e.country
	};
}

export function generate(): { customers: Customer[]; truth: Truth } {
	const next = lehmer(SEED);
	const pick = (n: number) => next() % n;
	const shuffle = <T>(list: T[]): T[] => {
		for (let i = list.length - 1; i >= 1; i--) {
			const j = pick(i + 1);
			[list[i], list[j]] = [list[j], list[i]];
		}
		return list;
	};
	const truth: Truth = {};

	const customers = SPECS.map((spec): Customer => {
		// Step 1: 105 entities, 17 draws each, every draw made even when unused.
		const entities: Entity[] = [];
		for (let e = 0; e < 105; e++) {
			const [a1, a2, a3] = [pick(10), pick(40), pick(6)];
			const [b1, b2, b3] = [pick(10), pick(40), pick(6)];
			const [c1, c2, c3, c4] = [pick(10), pick(16), pick(16), pick(6)];
			const p = pick(10);
			const f = next();
			const s = next();
			const [y, m, d] = [pick(4), pick(12), pick(28)];
			const k = pick(10);
			const first = a1 === 0 ? FIRST_TWO[a3] : FIRST[a2];
			const last = b1 === 0 ? LAST_MULTI[b3] : LAST[b2];
			const company = c1 === 0 ? undefined : `${WORD_A[c2]} ${WORD_B[c3]}${SUFFIX[c4]}`;
			const domain = company === undefined ? 'mail.example' : `${letters(WORD_A[c2] + WORD_B[c3])}.example`;
			const plan: Plan = p <= 4 ? 'starter' : p <= 7 ? 'team' : 'enterprise';
			const fee =
				plan === 'starter'
					? 1500 + 50 * (f % 60)
					: plan === 'team'
						? 9900 + 50 * (f % 200)
						: 49900 + 100 * (f % 1500);
			const year = 2023 + y;
			entities.push({
				id: spec.externalId(e),
				first,
				last,
				email: `${letters(first)}.${letters(last)}@${domain}`,
				domain,
				company,
				plan,
				fee,
				storage: STORAGE[plan][s % STORAGE[plan].length],
				year,
				month: year === 2026 ? 1 + (m % 11) : 1 + m,
				day: 1 + d,
				country: spec.countries[k]
			});
		}

		// Step 2: who gets a duplicate row, a conflicting row, a missing value.
		const order = shuffle(entities.map((_, index) => index));
		const base = entities.map((entity): Row => ({ entity, kind: 'base', changed: null, missing: null, slot: -1 }));
		order.slice(15, 22).forEach((e, slot) => {
			base[e] = { ...base[e], missing: MISSING[slot], slot };
		});
		const duplicates = order
			.slice(0, 10)
			.map((e): Row => ({ entity: entities[e], kind: 'duplicate', changed: null, missing: null, slot: -1 }));
		const conflicts = order.slice(10, 15).map(
			(e, i): Row => ({
				entity: conflicting(entities[e], CHANGED[i]),
				kind: 'conflict',
				changed: CHANGED[i],
				missing: null,
				slot: -1
			})
		);

		// Step 3: the order the visitor sees.
		const rows = shuffle([...base, ...duplicates, ...conflicts]);

		// Step 4: 8 draws per row, then its cells.
		const draws = rows.map((): Draws => [next(), next(), next(), next(), next(), next(), next(), next()]);

		truth[spec.id] = {
			entities: Object.fromEntries(entities.map((e) => [e.id, expected(e)])),
			rows: rows.map(({ entity, kind, changed, missing }) => ({ entity: entity.id, kind, changed, missing }))
		};

		const { id, name, about } = spec;
		if (id === 'tallow-pine') {
			const header =
				'Account #,Customer Name,E-mail,Company,Plan,Monthly Fee (USD),Storage,Start Date,Country,Sales Rep,Last Invoice';
			const text = csv([header.split(','), ...rows.map((row, i) => tallowLine(row, draws[i]))]);
			return { id, name, about, sources: [{ id: 'csv', label: 'CSV export', format: 'csv', text }] };
		}
		if (id === 'quillfeather') {
			const text = JSON.stringify(
				rows.map((row, i) => quillObject(row, draws[i], i)),
				null,
				2
			);
			return { id, name, about, sources: [{ id: 'json', label: 'JSON API dump', format: 'json', text }] };
		}
		const header = 'Client Ref,Given Name,Surname,Unnamed: 3,Tier,Fee,Joined,Country Code,Account Mgr,Renewal';
		return {
			id,
			name,
			about,
			sources: [
				{
					id: 'csv',
					label: 'CSV export',
					format: 'csv',
					text: csv([header.split(','), ...rows.map((row, i) => marrowbyLine(row, draws[i]))])
				},
				{
					id: 'notes',
					label: 'Account notes',
					format: 'notes',
					text: rows.map((row, i) => marrowbyNote(row, draws[i])).join('\n')
				}
			]
		};
	});

	return { customers, truth };
}
