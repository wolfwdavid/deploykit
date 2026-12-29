import { z } from 'zod';
import { UNITS } from '../data/heuristics.ts';
import { TargetRecordSchema } from './schemas.ts';

// A mapping rule is data: one target field, one source column, one transform from a fixed set.
export const TransformSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('trim') }),
	z.strictObject({ kind: z.literal('parse_date'), order: z.enum(['dmy', 'mdy']) }),
	z.strictObject({ kind: z.literal('convert_unit'), from: z.enum(UNITS.map((u) => u.unit)) }),
	z.strictObject({ kind: z.literal('split_name'), part: z.enum(['first', 'last']) }),
	z.strictObject({ kind: z.literal('lookup'), table: z.enum(['plan', 'country']) }),
	z.strictObject({ kind: z.literal('default'), value: z.string().min(1) })
]);

export const RuleSchema = z.strictObject({
	target: TargetRecordSchema.keyof(),
	source: z.string().nullable(),
	transform: TransformSchema
});

export type Transform = z.infer<typeof TransformSchema>;
export type Rule = z.infer<typeof RuleSchema>;

// Which unit family a convert_unit rule must be of, per target field it may produce.
const FAMILY: Partial<Record<Rule['target'], string>> = {
	monthly_fee_cents: 'money',
	storage_mb: 'storage'
};

// Returns the rules, or every reason they are refused; rule numbers start at 1.
export function parseRules(
	input: unknown,
	columns: string[]
): { ok: true; rules: Rule[] } | { ok: false; errors: string[] } {
	if (!Array.isArray(input)) return { ok: false, errors: ['rules: expected a list'] };
	const errors: string[] = [];
	const rules: Rule[] = [];
	const seen = new Set<string>();
	input.forEach((item: unknown, index) => {
		const n = index + 1;
		const parsed = RuleSchema.safeParse(item);
		if (!parsed.success) {
			for (const issue of parsed.error.issues) {
				const path = issue.path.join('.');
				errors.push(`rule ${n}${path ? `, ${path}` : ''}: ${issue.message}`);
			}
			return;
		}
		const rule = parsed.data;
		const { target, source, transform } = rule;
		const refuse = (text: string) => errors.push(`rule ${n} (${target}): ${text}`);
		if (source !== null && !columns.includes(source)) {
			refuse(`source column "${source}" is not in this source`);
		}
		if (source === null && transform.kind !== 'default') {
			refuse('only the default transform may have no source column');
		}
		if (seen.has(target)) refuse('a second rule for this target field');
		seen.add(target);
		if (transform.kind === 'parse_date' && target !== 'start_date') {
			refuse('parse_date only produces start_date');
		}
		if (transform.kind === 'convert_unit') {
			const family = FAMILY[target];
			if (family === undefined) refuse('convert_unit only produces monthly_fee_cents or storage_mb');
			else if (UNITS.find((u) => u.unit === transform.from)?.family !== family) {
				refuse(`unit ${transform.from} is not a ${family} unit`);
			}
		}
		if (transform.kind === 'split_name' && target !== `${transform.part}_name`) {
			refuse(`split_name ${transform.part} does not produce ${target}`);
		}
		if (transform.kind === 'lookup' && target !== transform.table) {
			refuse(`the ${transform.table} table does not produce ${target}`);
		}
		rules.push(rule);
	});
	return errors.length ? { ok: false, errors } : { ok: true, rules };
}
