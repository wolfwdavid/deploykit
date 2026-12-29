import { expect, test, type Page } from '@playwright/test';

let failedResponses: string[];
let consoleErrors: string[];
let offOriginRequests: string[];

test.beforeEach(({ page, baseURL }) => {
	const origin = new URL(baseURL ?? '').origin + '/';
	failedResponses = [];
	consoleErrors = [];
	offOriginRequests = [];
	page.on('response', (response) => {
		if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
	});
	page.on('console', (message) => {
		if (message.type() === 'error') consoleErrors.push(message.text());
	});
	page.on('request', (request) => {
		if (!request.url().startsWith(origin)) offOriginRequests.push(request.url());
	});
});

test.afterEach(() => {
	expect(failedResponses).toEqual([]);
	expect(consoleErrors).toEqual([]);
	expect(offOriginRequests).toEqual([]);
});

// Body rows of a table found by its caption, as lists of cell texts.
async function rows(page: Page, caption: string): Promise<string[][]> {
	return page
		.getByRole('table', { name: caption })
		.locator('tbody tr')
		.evaluateAll((trs) =>
			trs.map((tr) =>
				[...tr.querySelectorAll('th, td')].map((cell) => (cell.textContent ?? '').trim())
			)
		);
}

// Column header texts of a table found by its caption.
async function headers(page: Page, caption: string): Promise<string[]> {
	return page
		.getByRole('table', { name: caption })
		.locator('thead th')
		.evaluateAll((ths) => ths.map((th) => (th.textContent ?? '').trim()));
}

// The page also has a region labelled Source, so the selects are found by role and exact name.
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true });

async function choose(page: Page, customer: string, source?: string): Promise<void> {
	await page.locator('form[data-ready]').waitFor();
	await select(page, 'Customer').selectOption({ label: customer });
	if (source !== undefined) await select(page, 'Source').selectOption({ label: source });
}

// The cells of one named column of the source table.
async function column(page: Page, name: string): Promise<string[]> {
	const index = (await headers(page, 'Source records')).indexOf(name);
	expect(index).toBeGreaterThanOrEqual(0);
	return (await rows(page, 'Source records')).map((row) => row[index]);
}

const TALLOW = 'Tallow & Pine Supply';
const QUILL = 'Quillfeather Labs';
const MARROWBY = 'Marrowby Freight';

const VIEWS: [string, string][] = [
	[TALLOW, 'CSV export'],
	[QUILL, 'JSON API dump'],
	[MARROWBY, 'CSV export'],
	[MARROWBY, 'Account notes']
];

const optionTexts = (page: Page, label: string) =>
	select(page, label).locator('option').allTextContents();

test('loads under the base path with the invented-data notice', async ({ page }) => {
	await page.goto('./');
	expect(new URL(page.url()).pathname).toBe('/deploykit/');
	await expect(page.locator('h1')).toHaveText('Customer onboarding');
	await expect(page.getByText('All data on this page is invented.')).toBeVisible();
	await expect(page.locator('body')).toContainText('.example');
});

test('the target schema lists every field', async ({ page }) => {
	await page.goto('./');
	expect(await headers(page, 'Target schema')).toEqual(['Field', 'Type', 'Required', 'Meaning']);
	const body = await rows(page, 'Target schema');
	expect(body.map((row) => row[0])).toEqual([
		'external_id',
		'first_name',
		'last_name',
		'email',
		'company',
		'plan',
		'monthly_fee_cents',
		'storage_mb',
		'start_date',
		'country'
	]);
	for (const [field, type, required, meaning] of body) {
		expect(required).toBe(field === 'company' || field === 'storage_mb' ? 'optional' : 'required');
		expect(type).not.toBe('');
		expect(meaning).not.toBe('');
	}
});

test("each customer's source is listed in full", async ({ page }) => {
	await page.goto('./');
	await page.locator('form[data-ready]').waitFor();
	expect(await optionTexts(page, 'Customer')).toEqual([TALLOW, QUILL, MARROWBY]);

	const numbers = Array.from({ length: 120 }, (_, i) => String(i + 1));
	const expectFull = async () => {
		await expect(
			page.getByRole('table', { name: 'Source records' }).locator('tbody tr')
		).toHaveCount(120);
		expect((await rows(page, 'Source records')).map((row) => row[0])).toEqual(numbers);
		await expect(page.locator('main')).toContainText('120 records');
	};

	await choose(page, TALLOW);
	expect(await optionTexts(page, 'Source')).toEqual(['CSV export']);
	await expectFull();
	expect(await headers(page, 'Source records')).toEqual([
		'Row',
		'Account #',
		'Customer Name',
		'E-mail',
		'Company',
		'Plan',
		'Monthly Fee (USD)',
		'Storage',
		'Start Date',
		'Country',
		'Sales Rep',
		'Last Invoice'
	]);

	await choose(page, QUILL);
	expect(await optionTexts(page, 'Source')).toEqual(['JSON API dump']);
	await expectFull();
	const quill = await headers(page, 'Source records');
	expect(quill[0]).toBe('Row');
	expect(quill.slice(1).sort()).toEqual(
		[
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
		].sort()
	);

	await choose(page, MARROWBY);
	expect(await optionTexts(page, 'Source')).toEqual(['CSV export', 'Account notes']);
	await expectFull();
	expect(await headers(page, 'Source records')).toEqual([
		'Row',
		'Client Ref',
		'Given Name',
		'Surname',
		'Unnamed: 3',
		'Tier',
		'Fee',
		'Joined',
		'Country Code',
		'Account Mgr',
		'Renewal'
	]);

	await choose(page, MARROWBY, 'Account notes');
	await expectFull();
	expect(await headers(page, 'Source records')).toEqual(['Row', 'Ref', 'Note']);
	for (const note of await column(page, 'Note')) expect(note).not.toBe('');
});

test('the mess is visible', async ({ page }) => {
	await page.goto('./');
	const some = (cells: string[], pattern: RegExp) =>
		expect(cells.filter((cell) => pattern.test(cell)).length).toBeGreaterThan(0);

	await choose(page, TALLOW);
	const dates = await column(page, 'Start Date');
	some(dates, /^\d{2}\/\d{2}\/\d{4}$/);
	some(dates, /^\d{4}-\d{2}-\d{2}$/);
	some(dates, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
	const storage = await column(page, 'Storage');
	some(storage, /MB$/);
	some(storage, /GB$/);

	await choose(page, MARROWBY);
	const fees = await column(page, 'Fee');
	some(fees, /USD$/);
	some(fees, /cents$/);

	for (const [customer, source] of VIEWS) {
		await choose(page, customer, source);
		const cells = (await rows(page, 'Source records')).flat();
		for (const cell of cells.filter((text) => text.includes('@'))) {
			expect(cell).toMatch(/\.example$/);
		}
	}
});

test('the same after a reload', async ({ page }) => {
	await page.goto('./');
	await choose(page, QUILL);
	const before = await rows(page, 'Source records');
	expect(before).toHaveLength(120);
	await page.reload();
	await choose(page, QUILL);
	expect(await rows(page, 'Source records')).toEqual(before);
});

test('no expected record is shown', async ({ page }) => {
	await page.goto('./');
	for (const [customer, source] of VIEWS) {
		await choose(page, customer, source);
		expect(await page.locator('main').innerText()).not.toMatch(
			/\bexpected\b|\btruth\b|\bduplicate\b|\bconflict/i
		);
	}
});
