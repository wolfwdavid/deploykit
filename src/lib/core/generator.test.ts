import { describe, expect, it } from 'vitest';
import { EMPTY_TOKENS } from '../data/heuristics.ts';
import { generate, lehmer } from './generator.ts';
import { TargetRecordSchema, type Source, type TargetField } from './schemas.ts';
import { toTable } from './table.ts';
import { TRUTH } from './truth.ts';

const { customers, truth } = generate();
const source = (customer: string, id: string): Source => {
	const found = customers.find((c) => c.id === customer)?.sources.find((s) => s.id === id);
	if (!found) throw new Error(`no source ${customer}/${id}`);
	return found;
};
const ALL: [string, string][] = [
	['tallow-pine', 'csv'],
	['quillfeather', 'json'],
	['marrowby', 'csv'],
	['marrowby', 'notes']
];
const cells = (customer: string, id: string, column: string): (string | null)[] => {
	const table = toTable(source(customer, id));
	const index = table.columns.indexOf(column);
	expect(index, column).toBeGreaterThanOrEqual(0);
	return table.rows.map((row) => row[index]);
};
const count = (list: (string | null)[], pattern: RegExp) =>
	list.filter((cell) => cell !== null && pattern.test(cell)).length;

const TALLOW_HEADER =
	'Account #,Customer Name,E-mail,Company,Plan,Monthly Fee (USD),Storage,Start Date,Country,Sales Rep,Last Invoice';
const MARROWBY_HEADER =
	'Client Ref,Given Name,Surname,Unnamed: 3,Tier,Fee,Joined,Country Code,Account Mgr,Renewal';
const QUILL_PATHS = [
	'account.id',
	'account.org',
	'contact.givenName',
	'contact.familyName',
	'contact.emailAddress',
	'subscription.tier',
	'subscription.amount',
	'subscription.quotaMb',
	'subscription.startedAt',
	'address.country',
	'meta.source',
	'meta.batch'
];

// Which source column carries each field that can go missing, per tabular source.
const COLUMN_OF: Record<string, Partial<Record<TargetField, string>>> = {
	'tallow-pine': {
		external_id: 'Account #',
		email: 'E-mail',
		plan: 'Plan',
		monthly_fee_cents: 'Monthly Fee (USD)',
		start_date: 'Start Date',
		country: 'Country'
	},
	quillfeather: {
		external_id: 'account.id',
		last_name: 'contact.familyName',
		email: 'contact.emailAddress',
		plan: 'subscription.tier',
		monthly_fee_cents: 'subscription.amount',
		start_date: 'subscription.startedAt',
		country: 'address.country'
	},
	marrowby: {
		external_id: 'Client Ref',
		last_name: 'Surname',
		email: 'Unnamed: 3',
		plan: 'Tier',
		monthly_fee_cents: 'Fee',
		start_date: 'Joined',
		country: 'Country Code'
	}
};

describe('random numbers', () => {
	it('matches the published Park-Miller value', () => {
		const next = lehmer(1);
		let value = 0;
		for (let i = 0; i < 10000; i++) value = next();
		expect(value).toBe(399268537);
	});
});

describe('generated customers', () => {
	it('are the same on every call', () => {
		expect(generate()).toEqual({ customers, truth });
	});

	it('are the three customers with their sources', () => {
		expect(customers.map((c) => [c.id, c.sources.map((s) => s.id)])).toEqual([
			['tallow-pine', ['csv']],
			['quillfeather', ['json']],
			['marrowby', ['csv', 'notes']]
		]);
	});

	it('have 120 rows per source under the stated headers', () => {
		for (const [customer, id] of ALL) {
			expect(toTable(source(customer, id)).rows, `${customer}/${id}`).toHaveLength(120);
		}
		expect(source('tallow-pine', 'csv').text.split('\n')[0]).toBe(TALLOW_HEADER);
		expect(toTable(source('tallow-pine', 'csv')).columns).toEqual(TALLOW_HEADER.split(','));
		expect(source('marrowby', 'csv').text.split('\n')[0]).toBe(MARROWBY_HEADER);
		expect(toTable(source('marrowby', 'csv')).columns).toEqual(MARROWBY_HEADER.split(','));
		expect([...toTable(source('quillfeather', 'json')).columns].sort()).toEqual([...QUILL_PATHS].sort());
		expect(cells('marrowby', 'notes', 'Ref')).toEqual(truth.marrowby.rows.map((row) => row.entity));
	});

	it('show nothing of the planted mess and only .example addresses', () => {
		for (const [customer, id] of ALL) {
			const text = source(customer, id).text;
			expect(text).not.toMatch(/duplicate|conflict|truth|expected/i);
			for (const address of text.match(/@[^\s",\]]+/g) ?? []) expect(address).toMatch(/\.example$/);
		}
	});
});

describe('truth record', () => {
	const MISSING = [
		'email',
		'last_name',
		'start_date',
		'plan',
		'monthly_fee_cents',
		'external_id',
		'country'
	];
	const CHANGED = ['email', 'monthly_fee_cents', 'plan', 'start_date', 'country'];

	it.each(['tallow-pine', 'quillfeather', 'marrowby'])('has the stated counts for %s', (customer) => {
		const { entities, rows } = truth[customer];
		expect(rows).toHaveLength(120);
		const of = (kind: string) => rows.filter((row) => row.kind === kind);
		expect(of('base')).toHaveLength(105);
		expect(of('duplicate')).toHaveLength(10);
		expect(of('conflict')).toHaveLength(5);

		const ids = Object.keys(entities);
		expect(ids).toHaveLength(105);
		for (const id of ids) {
			expect(TargetRecordSchema.safeParse(entities[id]).success, id).toBe(true);
			expect(entities[id].external_id).toBe(id);
			expect(of('base').filter((row) => row.entity === id)).toHaveLength(1);
		}

		const missing = rows.filter((row) => row.missing !== null);
		const changed = rows.filter((row) => row.changed !== null);
		expect(missing.every((row) => row.kind === 'base')).toBe(true);
		expect(missing.map((row) => row.missing).sort()).toEqual([...MISSING].sort());
		expect(changed).toEqual(of('conflict'));
		expect(changed.map((row) => row.changed).sort()).toEqual([...CHANGED].sort());

		const touched = [...of('duplicate'), ...of('conflict'), ...missing].map((row) => row.entity);
		expect(touched).toHaveLength(22);
		expect(new Set(touched).size).toBe(22);
		for (const id of touched) expect(ids).toContain(id);
	});

	it('leaves each missing value really blank in the source', () => {
		for (const customer of ['tallow-pine', 'quillfeather', 'marrowby']) {
			const table = toTable(source(customer, customer === 'quillfeather' ? 'json' : 'csv'));
			truth[customer].rows.forEach((row, index) => {
				if (row.missing === null) return;
				if (customer === 'tallow-pine' && row.missing === 'last_name') {
					const name = table.rows[index][table.columns.indexOf('Customer Name')];
					expect(name?.trim()).toMatch(/^[^ ,]+$/);
					return;
				}
				const column = COLUMN_OF[customer][row.missing];
				expect(column, `${customer} ${row.missing}`).toBeDefined();
				const cell = table.rows[index][table.columns.indexOf(column ?? '')];
				expect(
					cell === null || EMPTY_TOKENS.includes(cell.trim().toLowerCase()),
					`${customer} row ${index + 1} ${row.missing}: ${cell}`
				).toBe(true);
			});
		}
	});

	it('is what truth.ts exports', () => {
		expect(TRUTH).toEqual(truth);
	});
});

describe('format mix', () => {
	it('mixes three date shapes per date column', () => {
		const tallow = cells('tallow-pine', 'csv', 'Start Date');
		expect(count(tallow, /^\d{2}\/\d{2}\/\d{4}$/)).toBeGreaterThan(0);
		expect(count(tallow, /^\d{4}-\d{2}-\d{2}$/)).toBeGreaterThan(0);
		expect(count(tallow, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/)).toBeGreaterThan(0);

		const quill = cells('quillfeather', 'json', 'subscription.startedAt');
		expect(count(quill, /^\d{4}-\d{2}-\d{2}$/)).toBeGreaterThan(0);
		expect(count(quill, /^\d{4}-\d{2}-\d{2}T00:00:00Z$/)).toBeGreaterThan(0);
		expect(count(quill, /^\d{1,2} [A-Z][a-z]{2} \d{4}$/)).toBeGreaterThan(0);

		const marrowby = cells('marrowby', 'csv', 'Joined');
		expect(count(marrowby, /^\d{2}\/\d{2}\/\d{4}$/)).toBeGreaterThan(0);
		expect(count(marrowby, /^\d{2}\.\d{2}\.\d{4}$/)).toBeGreaterThan(0);
		expect(count(marrowby, /^(0\d|1[0-2])\/(0\d|1[0-2])\/\d{4}$/)).toBeGreaterThan(0);
	});

	it('mixes storage units', () => {
		const storage = cells('tallow-pine', 'csv', 'Storage');
		expect(count(storage, /MB$/)).toBeGreaterThan(0);
		expect(count(storage, /GB$/)).toBeGreaterThan(0);
	});
});

// These literals pin the generator. They were recorded once, from the first run that passed
// everything above, and are never edited to make a later change pass.
describe('pin', () => {
	const checksum = (text: string) => {
		let sum = 0;
		for (let i = 0; i < text.length; i++) sum = (sum + text.charCodeAt(i)) % 2147483647;
		return sum;
	};
	const lines = (customer: string, id: string, n: number) =>
		source(customer, id).text.split('\n').slice(0, n);

	it('pins the first lines of every source', () => {
		expect(lines('tallow-pine', 'csv', 4)).toMatchInlineSnapshot(`
			[
			  "Account #,Customer Name,E-mail,Company,Plan,Monthly Fee (USD),Storage,Start Date,Country,Sales Rep,Last Invoice",
			  "AC-10602,Uma Galloway,uma.galloway@larkspursignal.example,Larkspur Signal Ltd,Starter,$17.00,2 GB,01/06/2026,CA,Lars,04/08/2026",
			  "AC-10385,Lena Underhill,lena.underhill@mail.example,,Team,150.00,10 GB,2023-11-27,BR,Xan,07/11/2026",
			  "AC-10273,Hale Moreau,hale.moreau@embercompass.example,Ember Compass & Sons,Team,111.00,10240 MB,08/04/2024,Canada,Ines,06/02/2026",
			]
		`);
		expect(JSON.parse(source('quillfeather', 'json').text)[0]).toMatchInlineSnapshot(`
			{
			  "account": {
			    "id": 50169,
			    "org": "Cinder Thread Co",
			  },
			  "address": {
			    "country": "us",
			  },
			  "contact": {
			    "emailAddress": "elke.underhill@cinderthread.example",
			    "familyName": "Underhill",
			    "givenName": "Elke",
			  },
			  "meta": {
			    "batch": 1,
			    "source": "crm-export",
			  },
			  "subscription": {
			    "amount": 18400,
			    "quotaMb": 10240,
			    "startedAt": "2024-02-02",
			    "tier": "team",
			  },
			}
		`);
		expect(lines('marrowby', 'csv', 4)).toMatchInlineSnapshot(`
			[
			  "Client Ref,Given Name,Surname,Unnamed: 3,Tier,Fee,Joined,Country Code,Account Mgr,Renewal",
			  "K1150,Hale,Draycott,hale.draycott@mail.example,Starter,26.00 USD,06/01/2025,UK,Uma,06/01/2027",
			  "K1177,Alba, Whitlock ,alba.whitlock@kelpharvest.example,S,20.50 USD,25/08/2024,NL,Zeke,25/08/2027",
			  "K1165,Cora,Jessop,cora.jessop@larkspurfoundry.example,Team,106.00 USD,05/04/2023,GB,Greta,05/04/2027",
			]
		`);
		expect(lines('marrowby', 'notes', 3)).toMatchInlineSnapshot(`
			[
			  "[K1150] Storage: 0.5 GB. No other notes.",
			  "[K1177] Company: Kelp Harvest Ltd / storage 0.5 GB",
			  "[K1165] Works at Larkspur Foundry Ltd. Asked for 100 GB of storage.",
			]
		`);
	});

	it('pins the length and checksum of every source text', () => {
		expect(
			ALL.map(([customer, id]) => {
				const text = source(customer, id).text;
				return `${customer}/${id} ${text.length} ${checksum(text)}`;
			})
		).toMatchInlineSnapshot(`
			[
			  "tallow-pine/csv 15744 1224553",
			  "quillfeather/json 56260 3684052",
			  "marrowby/csv 11872 923832",
			  "marrowby/notes 6850 554276",
			]
		`);
	});
});
