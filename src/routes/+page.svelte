<script lang="ts">
	import { CUSTOMERS } from '#lib/core/customers.ts';
	import { dryRun, type DryRun } from '#lib/core/dryrun.ts';
	import { parseRules, type Transform } from '#lib/core/rules.ts';
	import { TARGET_FIELDS } from '#lib/core/schemas.ts';
	import { suggest } from '#lib/core/suggest.ts';
	import { toTable } from '#lib/core/table.ts';
	import { announce } from '#lib/ui/status.svelte.ts';

	let form: HTMLFormElement | undefined = $state();
	let customer = $state.raw(CUSTOMERS[0]);
	let source = $state.raw(CUSTOMERS[0].sources[0]);
	let result = $state.raw<DryRun | null>(null);
	let refusals = $state.raw<string[]>([]);
	const table = $derived(toTable(source));
	const tabular = $derived(source.format !== 'notes');
	const suggestions = $derived(tabular ? suggest(table) : []);
	// One line per issue of every record that was not simply mapped, in row order.
	const attention = $derived(
		(result?.records ?? []).flatMap((record) => record.issues.map((issue) => ({ record, issue })))
	);

	const OUTCOME = { mapped: 'mapped', warned: 'mapped with warnings', rejected: 'rejected' };

	// Tells the browser tests that the form is live.
	$effect(() => {
		form?.setAttribute('data-ready', '');
	});

	function shown() {
		result = null;
		refusals = [];
		void announce(`Showing ${customer.name}, ${source.label}: ${table.rows.length} records.`);
	}
	function pickCustomer(id: string) {
		customer = CUSTOMERS.find((c) => c.id === id) ?? CUSTOMERS[0];
		source = customer.sources[0];
		shown();
	}
	function pickSource(id: string) {
		source = customer.sources.find((s) => s.id === id) ?? customer.sources[0];
		shown();
	}

	function inWords(transform: Transform | undefined): string {
		if (!transform) return 'none';
		switch (transform.kind) {
			case 'trim':
				return 'trim';
			case 'parse_date':
				return `parse date, ${transform.order === 'dmy' ? 'day-first' : 'month-first'}`;
			case 'convert_unit':
				return `convert unit from ${transform.from}`;
			case 'split_name':
				return `split name, ${transform.part} part`;
			case 'lookup':
				return `lookup in the ${transform.table} table`;
			case 'default':
				return `default "${transform.value}"`;
		}
	}

	// The rules are validated before every dry run. Focus is left where it is: on the button.
	function run(event: SubmitEvent) {
		event.preventDefault();
		if (!tabular) return;
		try {
			refusals = [];
			const rules = suggestions.flatMap((suggestion) => suggestion.rule ?? []);
			const parsed = parseRules(rules, table.columns);
			if (!parsed.ok) {
				result = null;
				refusals = parsed.errors;
				void announce(`Rules refused: ${parsed.errors[0]}`);
				return;
			}
			result = dryRun(table, parsed.rules);
			void announce(
				`Dry run for ${customer.name}, ${source.label}: ${result.total} records: ${result.mapped} mapped, ${result.warned} mapped with warnings, ${result.rejected} rejected.`
			);
		} catch (error) {
			void announce(`Dry run failed: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
</script>

<svelte:head>
	<title>Customer onboarding - deploykit</title>
</svelte:head>

<h1>Customer onboarding</h1>

<p>
	All data on this page is invented. The three customers and every person and company in them come
	from a seeded generator in the repository; emails are on the reserved .example domain.
</p>

<form bind:this={form} class="fields" onsubmit={run}>
	<label for="customer">Customer</label>
	<select
		id="customer"
		value={customer.id}
		onchange={(event) => pickCustomer(event.currentTarget.value)}
	>
		{#each CUSTOMERS as c (c.id)}
			<option value={c.id}>{c.name}</option>
		{/each}
	</select>
	<label for="source">Source</label>
	<select id="source" value={source.id} onchange={(event) => pickSource(event.currentTarget.value)}>
		{#each customer.sources as s (s.id)}
			<option value={s.id}>{s.label}</option>
		{/each}
	</select>
	{#if tabular}
		<button type="submit">Run dry run</button>
	{/if}
</form>

{#if refusals.length > 0}
	<section aria-labelledby="refused-heading">
		<h2 id="refused-heading">Rules refused</h2>
		<ul>
			{#each refusals as refusal (refusal)}
				<li>{refusal}</li>
			{/each}
		</ul>
	</section>
{/if}

<section aria-labelledby="schema-heading">
	<h2 id="schema-heading">Target schema</h2>
	<table>
		<caption>Target schema</caption>
		<thead>
			<tr>
				<th scope="col">Field</th>
				<th scope="col">Type</th>
				<th scope="col">Required</th>
				<th scope="col">Meaning</th>
			</tr>
		</thead>
		<tbody>
			{#each TARGET_FIELDS as field (field.name)}
				<tr>
					<th scope="row">{field.name}</th>
					<td>{field.type}</td>
					<td>{field.required ? 'required' : 'optional'}</td>
					<td>{field.meaning}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>

<section aria-labelledby="mapping-heading">
	<h2 id="mapping-heading">Suggested mapping</h2>
	{#if tabular}
		<p>
			These suggestions are the default mapping. They come from header names and value patterns that
			were fixed before the sample data was generated, and they are applied as they stand.
		</p>
		<table>
			<caption>Suggested mapping</caption>
			<thead>
				<tr>
					<th scope="col">Target field</th>
					<th scope="col">Source column</th>
					<th scope="col">Transform</th>
					<th scope="col">Reason</th>
				</tr>
			</thead>
			<tbody>
				{#each suggestions as suggestion (suggestion.target)}
					<tr>
						<th scope="row">{suggestion.target}</th>
						<td>{suggestion.rule?.source ?? 'Unmapped'}</td>
						<td>{inWords(suggestion.rule?.transform)}</td>
						<td>{suggestion.reason}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p>Notes are free text; they have no columns to map.</p>
	{/if}
</section>

{#if result}
	<section aria-labelledby="dryrun-heading">
		<h2 id="dryrun-heading">Dry run</h2>
		<table>
			<caption>Dry run outcome</caption>
			<thead>
				<tr>
					<th scope="col">Outcome</th>
					<th scope="col">Records</th>
				</tr>
			</thead>
			<tbody>
				<tr><th scope="row">mapped</th><td>{result.mapped}</td></tr>
				<tr><th scope="row">mapped with warnings</th><td>{result.warned}</td></tr>
				<tr><th scope="row">rejected</th><td>{result.rejected}</td></tr>
				<tr><th scope="row">total</th><td>{result.total}</td></tr>
			</tbody>
		</table>
		{#if attention.length > 0}
			<!-- A scrolling region must take focus, or a keyboard user cannot scroll a wide table. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="scroll" role="region" aria-labelledby="dryrun-heading" tabindex="0">
				<table>
					<caption>Records needing attention</caption>
					<thead>
						<tr>
							<th scope="col">Row</th>
							<th scope="col">Outcome</th>
							<th scope="col">Field</th>
							<th scope="col">Reason</th>
							<th scope="col">Clashes with</th>
						</tr>
					</thead>
					<tbody>
						{#each attention as { record, issue }, index (index)}
							<tr>
								<th scope="row">{record.row}</th>
								<td>{OUTCOME[record.outcome]}</td>
								<td>{issue.field}</td>
								<td>{issue.reason}</td>
								<td>{issue.clashesWith === null ? 'none' : `row ${issue.clashesWith}`}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p>No record needs attention.</p>
		{/if}
	</section>
{/if}

<section aria-labelledby="source-heading">
	<h2 id="source-heading">Source</h2>
	<p>{customer.about}</p>
	<p>{source.label}: {table.rows.length} records, {table.columns.length} columns</p>
	<!-- A scrolling region must take focus, or a keyboard user cannot scroll a wide table. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="scroll" role="region" aria-labelledby="source-heading" tabindex="0">
		<table>
			<caption>Source records</caption>
			<thead>
				<tr>
					<th scope="col">Row</th>
					{#each table.columns as column (column)}
						<th scope="col">{column}</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each table.rows as row, index (index)}
					<tr>
						<th scope="row">{index + 1}</th>
						{#each row as cell, at (at)}
							<td>{cell === null ? '(absent)' : cell === '' ? '(empty)' : cell}</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>
