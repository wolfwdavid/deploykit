import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Lints a short probe as if it were the named file, with the project's own config.
const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../../', import.meta.url)) });

async function banned(source: string, filePath: string, ruleId: string): Promise<boolean> {
	const [result] = await eslint.lintText(source + '\n', { filePath });
	return result.messages.some((message) => message.ruleId === ruleId && message.severity === 2);
}

const importOf = (specifier: string) => `import { x } from '${specifier}';`;
const inPage = (source: string) => `<script lang="ts">\n\t${source}\n</script>`;
const probe = { timeout: 30000 };

const core = (name: string) => `src/lib/core/${name}`;
const MAPPING = ['table.ts', 'rules.ts', 'transforms.ts', 'suggest.ts', 'dryrun.ts', 'extract.ts', 'sync.ts', 'onboard.ts'].map(core);
const PAGE = 'src/routes/+page.svelte';
const E2E = 'e2e/app.spec.ts';
const IMPORTS = 'no-restricted-imports';
const SYNTAX = 'no-restricted-syntax';
const NAMING = [
	'const truth = 1;',
	'const x = generate().truth;',
	"import type { Truth } from './generator.ts';"
];

describe('mapping and dry-run code sees only what it is passed', () => {
	for (const file of MAPPING) {
		for (const specifier of ['./truth.ts', './generator.ts', './customers.ts']) {
			it(`${file} may not import ${specifier}`, probe, async () => {
				expect(await banned(importOf(specifier), file, IMPORTS)).toBe(true);
			});
		}
		for (const specifier of ['./schemas.ts', '../data/heuristics.ts']) {
			it(`${file} may import ${specifier}`, probe, async () => {
				expect(await banned(importOf(specifier), file, IMPORTS)).toBe(false);
			});
		}
	}
});

describe('only the generator, truth.ts and tests read or name the truth record', () => {
	for (const file of [core('customers.ts'), core('schemas.ts')]) {
		it(`${file} may not import ./truth.ts`, probe, async () => {
			expect(await banned(importOf('./truth.ts'), file, IMPORTS)).toBe(true);
		});
	}

	it('customers.ts may import the generator', probe, async () => {
		expect(await banned(importOf('./generator.ts'), core('customers.ts'), IMPORTS)).toBe(false);
	});

	for (const file of [...MAPPING, core('customers.ts')]) {
		for (const source of NAMING) {
			it(`${file} may not say: ${source}`, probe, async () => {
				expect(await banned(source, file, SYNTAX)).toBe(true);
			});
		}
	}

	for (const file of [core('truth.ts'), core('generator.test.ts')]) {
		for (const source of NAMING) {
			it(`${file} may say: ${source}`, probe, async () => {
				expect(await banned(source, file, SYNTAX)).toBe(false);
			});
		}
	}
});

describe('pages, UI, data and the browser tests never reach the truth record', () => {
	const files: [string, (source: string) => string][] = [
		[PAGE, inPage],
		['src/lib/ui/probe.ts', (source) => source],
		['src/lib/data/heuristics.ts', (source) => source],
		[E2E, (source) => source]
	];
	for (const [file, wrap] of files) {
		for (const specifier of ['#lib/core/truth.ts', '#lib/core/generator.ts']) {
			it(`${file} may not import ${specifier}`, probe, async () => {
				expect(await banned(wrap(importOf(specifier)), file, IMPORTS)).toBe(true);
			});
		}
	}

	for (const specifier of ['../src/lib/core/truth.ts', '../src/lib/core/generator.ts']) {
		it(`${E2E} may not import ${specifier}`, probe, async () => {
			expect(await banned(importOf(specifier), E2E, IMPORTS)).toBe(true);
		});
	}

	for (const name of ['customers.ts', 'table.ts', 'suggest.ts', 'dryrun.ts']) {
		it(`the page may import #lib/core/${name}`, probe, async () => {
			expect(await banned(inPage(importOf(`#lib/core/${name}`)), PAGE, IMPORTS)).toBe(false);
		});
	}

	it('the page may not name the truth record', probe, async () => {
		expect(await banned(inPage('const truth = 1;'), PAGE, SYNTAX)).toBe(true);
	});

	it('the browser tests may not name the truth record', probe, async () => {
		expect(await banned('const truth = 1;', E2E, SYNTAX)).toBe(true);
	});
});

describe('the earlier bans still hold', () => {
	const LOGIC = [core('suggest.ts'), core('dryrun.ts'), core('generator.ts')];
	const inLogic: [string, string][] = [
		['Math.random();', 'no-restricted-properties'],
		['Date.now();', 'no-restricted-properties'],
		['new Date();', SYNTAX],
		['const y = 2 ** 3;', SYNTAX],
		['(1).toLocaleString();', SYNTAX],
		[importOf('svelte'), IMPORTS],
		[importOf('../ui/contrast.ts'), IMPORTS]
	];
	const everywhere: [string, string][] = [
		["eval('1');", 'no-eval'],
		["new Function('return 1');", 'no-new-func'],
		["localStorage.getItem('a');", 'no-restricted-globals'],
		["sessionStorage.getItem('a');", 'no-restricted-globals'],
		["console.log('a');", 'no-console']
	];

	for (const file of LOGIC) {
		for (const [source, rule] of [...inLogic, ...everywhere]) {
			it(`${file} may not say: ${source}`, probe, async () => {
				expect(await banned(source, file, rule)).toBe(true);
			});
		}
	}

	for (const [source, rule] of everywhere) {
		it(`the page may not say: ${source}`, probe, async () => {
			expect(await banned(inPage(source), PAGE, rule)).toBe(true);
		});
	}
});
