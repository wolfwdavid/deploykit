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
			/\bexpected\b|\btruth\b/i
		);
	}
});

const TABULAR = VIEWS.filter(([, source]) => source !== 'Account notes');
const FIELDS = [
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
];
const DRY_RUN =
	/^Dry run for (.+), (.+): 120 records: (\d+) mapped, (\d+) mapped with warnings, (\d+) rejected\.$/;

// Runs the dry run and returns the announced counts: mapped, warned, rejected.
async function dryRun(page: Page, customer: string, source: string): Promise<number[]> {
	await page.getByRole('button', { name: 'Run dry run' }).click();
	const status = page.getByRole('status');
	await expect(status).toHaveText(DRY_RUN);
	const match = DRY_RUN.exec((await status.innerText()).trim());
	expect(match?.[1]).toBe(customer);
	expect(match?.[2]).toBe(source);
	return [Number(match?.[3]), Number(match?.[4]), Number(match?.[5])];
}

test('a suggested mapping with reasons for every target field', async ({ page }) => {
	await page.goto('./');
	for (const [customer, source] of TABULAR) {
		await choose(page, customer, source);
		expect(await headers(page, 'Suggested mapping')).toEqual([
			'Target field',
			'Source column',
			'Transform',
			'Reason'
		]);
		const columns = (await headers(page, 'Source records')).slice(1);
		const body = await rows(page, 'Suggested mapping');
		expect(body.map((row) => row[0])).toEqual(FIELDS);
		for (const [field, column, transform, reason] of body) {
			expect(reason).not.toBe('');
			if (column === 'Unmapped') {
				expect(transform).toBe('none');
				expect(reason).toBe('no header or value evidence');
			} else expect(columns, `${customer} ${field}`).toContain(column);
		}
		if (customer === MARROWBY) {
			expect(body[FIELDS.indexOf('company')][1]).toBe('Unmapped');
			expect(body[FIELDS.indexOf('storage_mb')][1]).toBe('Unmapped');
		}
	}
});

test('notes have no columns to map', async ({ page }) => {
	await page.goto('./');
	await choose(page, MARROWBY, 'Account notes');
	await expect(page.getByText('Notes are free text; they have no columns to map.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Run dry run' })).toHaveCount(0);
});

test('a dry run accounts for every record', async ({ page }) => {
	await page.goto('./');
	for (const [customer, source] of TABULAR) {
		await choose(page, customer, source);
		const [mapped, warned, rejected] = await dryRun(page, customer, source);
		expect(mapped + warned + rejected).toBe(120);
		expect(await rows(page, 'Dry run outcome')).toEqual([
			['mapped', String(mapped)],
			['mapped with warnings', String(warned)],
			['rejected', String(rejected)],
			['total', '120']
		]);
	}
});

test('every record needing attention is listed with field and reason', async ({ page }) => {
	await page.goto('./');
	for (const [customer, source] of TABULAR) {
		await choose(page, customer, source);
		const [, warned, rejected] = await dryRun(page, customer, source);
		if (warned + rejected === 0) {
			await expect(page.getByText('No record needs attention.')).toBeVisible();
			continue;
		}
		expect(await headers(page, 'Records needing attention')).toEqual([
			'Row',
			'Outcome',
			'Field',
			'Reason',
			'Clashes with'
		]);
		const body = await rows(page, 'Records needing attention');
		const rejectedRows = new Set<string>();
		const warnedRows = new Set<string>();
		for (const [row, outcome, field, reason, clashes] of body) {
			expect(['mapped with warnings', 'rejected']).toContain(outcome);
			(outcome === 'rejected' ? rejectedRows : warnedRows).add(row);
			expect(FIELDS).toContain(field);
			expect(reason).not.toBe('');
			const clash = /^(?:duplicate of|conflicts with) row (\d+)/.exec(reason);
			if (clash) {
				expect(clashes).toBe(`row ${clash[1]}`);
				expect(Number(clash[1])).toBeGreaterThanOrEqual(1);
				expect(Number(clash[1])).toBeLessThanOrEqual(120);
			} else expect(clashes).toBe('none');
		}
		expect(rejectedRows.size).toBe(rejected);
		expect([...warnedRows].filter((row) => !rejectedRows.has(row))).toHaveLength(warned);
	}
});

test('picking another customer clears the dry run and is announced', async ({ page }) => {
	await page.goto('./');
	await choose(page, TALLOW);
	await dryRun(page, TALLOW, 'CSV export');
	await expect(page.getByRole('table', { name: 'Dry run outcome' })).toHaveCount(1);
	await choose(page, QUILL);
	await expect(page.getByRole('status')).toHaveText(
		'Showing Quillfeather Labs, JSON API dump: 120 records.'
	);
	await expect(page.getByRole('table', { name: 'Dry run outcome' })).toHaveCount(0);
});

test('mapping and dry run from the keyboard alone', async ({ page }) => {
	await page.goto('./');
	await page.locator('form[data-ready]').waitFor();
	const outlined = () =>
		page.evaluate(() => {
			const style = getComputedStyle(document.activeElement ?? document.body);
			return style.outlineStyle !== 'none' && style.outlineWidth !== '0px';
		});
	const focused = (locator: ReturnType<typeof select>) =>
		locator.evaluate((element) => element === document.activeElement);

	const customer = select(page, 'Customer');
	for (let i = 0; i < 10 && !(await focused(customer)); i++) await page.keyboard.press('Tab');
	await expect(customer).toBeFocused();
	expect(await outlined()).toBe(true);
	await page.keyboard.press('ArrowDown');

	await page.keyboard.press('Tab');
	await expect(select(page, 'Source')).toBeFocused();
	expect(await outlined()).toBe(true);

	await page.keyboard.press('Tab');
	const button = page.getByRole('button', { name: 'Run dry run' });
	await expect(button).toBeFocused();
	expect(await outlined()).toBe(true);

	await page.keyboard.press('Enter');
	await expect(page.getByRole('status')).toHaveText(DRY_RUN);
	await expect(button).toBeFocused();
});

test('one status region', async ({ page }) => {
	await page.goto('./');
	await expect(page.locator('[role="status"]')).toHaveCount(1);
	// The framework adds its own route announcer, which only speaks on a navigation between pages.
	// This app has one page: nothing else may be a live region, and that announcer must stay silent.
	await choose(page, QUILL);
	await dryRun(page, QUILL, 'JSON API dump');
	await expect(
		page.locator('[aria-live]:not(#svelte-announcer), [role="alert"]')
	).toHaveCount(0);
	await expect(page.locator('#svelte-announcer')).toHaveText('');
	await expect(page.locator('[role="status"]')).toHaveCount(1);
});

test('the dry run is the same after a reload', async ({ page }) => {
	await page.goto('./');
	await choose(page, QUILL);
	await dryRun(page, QUILL, 'JSON API dump');
	const before = await page.getByRole('status').innerText();
	await page.reload();
	await choose(page, QUILL);
	await dryRun(page, QUILL, 'JSON API dump');
	expect(await page.getByRole('status').innerText()).toBe(before);
});
