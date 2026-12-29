import { z } from 'zod';

export const PLANS = ['starter', 'team', 'enterprise'] as const;

// The one target schema every customer maps onto.
export const TargetRecordSchema = z.strictObject({
	external_id: z.string().min(1),
	first_name: z.string().min(1),
	last_name: z.string().min(1),
	email: z.email(),
	company: z.string().min(1).optional(),
	plan: z.enum(PLANS),
	monthly_fee_cents: z.int().nonnegative(),
	storage_mb: z.int().positive().optional(),
	start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	country: z.string().regex(/^[A-Z]{2}$/)
});

export type TargetRecord = z.infer<typeof TargetRecordSchema>;
export type TargetField = keyof TargetRecord;

export const TARGET_FIELDS: { name: TargetField; type: string; required: boolean; meaning: string }[] =
	[
		{ name: 'external_id', type: 'text', required: true, meaning: "the customer's own id for the account" },
		{ name: 'first_name', type: 'text', required: true, meaning: "the contact's given name" },
		{ name: 'last_name', type: 'text', required: true, meaning: "the contact's family name" },
		{ name: 'email', type: 'email address', required: true, meaning: "the contact's email" },
		{ name: 'company', type: 'text', required: false, meaning: 'the organisation the contact works for' },
		{
			name: 'plan',
			type: 'one of starter, team, enterprise',
			required: true,
			meaning: 'the subscription plan'
		},
		{
			name: 'monthly_fee_cents',
			type: 'whole number of US cents',
			required: true,
			meaning: 'what the account pays each month'
		},
		{
			name: 'storage_mb',
			type: 'whole number of megabytes',
			required: false,
			meaning: 'the storage the account may use'
		},
		{
			name: 'start_date',
			type: 'date as YYYY-MM-DD',
			required: true,
			meaning: 'the day the subscription began'
		},
		{
			name: 'country',
			type: 'two-letter country code',
			required: true,
			meaning: "the account's country"
		}
	];

export type Source = { id: string; label: string; format: 'csv' | 'json' | 'notes'; text: string };
export type Customer = { id: string; name: string; about: string; sources: Source[] };
