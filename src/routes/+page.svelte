<script lang="ts">
	import { CUSTOMERS } from '#lib/core/customers.ts';
	import { TARGET_FIELDS } from '#lib/core/schemas.ts';
	import { toTable } from '#lib/core/table.ts';

	let form: HTMLFormElement | undefined = $state();
	let customer = $state.raw(CUSTOMERS[0]);
	let source = $state.raw(CUSTOMERS[0].sources[0]);
	const table = $derived(toTable(source));

	// Tells the browser tests that the form is live.
	$effect(() => {
		form?.setAttribute('data-ready', '');
	});

	function pickCustomer(id: string) {
		customer = CUSTOMERS.find((c) => c.id === id) ?? CUSTOMERS[0];
		source = customer.sources[0];
	}
	function pickSource(id: string) {
		source = customer.sources.find((s) => s.id === id) ?? customer.sources[0];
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

<form bind:this={form} class="fields" onsubmit={(event) => event.preventDefault()}>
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
</form>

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
