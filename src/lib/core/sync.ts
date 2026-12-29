import { BACKOFF_STEPS, BATCH_SIZE, MAX_ATTEMPTS } from '../data/schedule.ts';
import type { TargetRecord } from './schemas.ts';

export type SyncRecord = {
	key: string;
	row: number;
	record: Partial<TargetRecord>;
};
export type Fault = 'timeout_dropped' | 'timeout_applied' | 'rate_limit' | 'partial';
export type ScheduleEntry = {
	batch: number;
	attempt: number;
	fault: Fault;
	accept?: number;
	retryAfter?: number;
};
// The target is an append-only list, so a duplicate is possible and can be counted.
export type Api = {
	target: { key: string; record: Partial<TargetRecord> }[];
	calls: number;
};
export type Outcome = 'ok' | 'partial' | 'timeout' | 'rate_limited';
export type Cause = 'timeout' | 'rate_limited' | 'not_processed';
export type LogEntry = {
	step: number;
	call: number;
	batch: number;
	attempt: number;
	records: number;
	outcome: Outcome;
	written: number;
	replayed: number;
	wait: number;
};
// Plain data: the state is the cursor a stopped run continues from.
export type SyncState = {
	step: number;
	call: number;
	batch: number;
	attempt: number;
	pending: string[];
	wait: number;
	log: LogEntry[];
	failed: { row: number; key: string; cause: Cause; attempts: number }[];
	done: boolean;
};

export const createApi = (): Api => ({ target: [], calls: 0 });

// Batches are consecutive slices in record order, numbered from 1.
const keysOf = (records: SyncRecord[], batch: number) =>
	records.slice((batch - 1) * BATCH_SIZE, batch * BATCH_SIZE).map((record) => record.key);

export function startSync(records: SyncRecord[]): SyncState {
	return {
		step: 0,
		call: 0,
		batch: 1,
		attempt: 1,
		pending: keysOf(records, 1),
		wait: 0,
		log: [],
		failed: [],
		done: records.length === 0
	};
}

// The mock API: writes a record only when its key is not in the target yet, otherwise counts a replay.
function send(api: Api, records: SyncRecord[], entry: ScheduleEntry | undefined) {
	api.calls++;
	const fault = entry?.fault;
	const accepted =
		fault === 'timeout_dropped' || fault === 'rate_limit'
			? 0
			: fault === 'partial'
				? (entry?.accept ?? 0)
				: records.length;
	let [written, replayed] = [0, 0];
	for (const { key, record } of records.slice(0, accepted)) {
		if (api.target.some((item) => item.key === key)) replayed++;
		else {
			api.target.push({ key, record });
			written++;
		}
	}
	// What the caller sees. After a timeout it cannot know whether the write happened.
	const outcome: Outcome =
		fault === undefined
			? 'ok'
			: fault === 'partial'
				? 'partial'
				: fault === 'rate_limit'
					? 'rate_limited'
					: 'timeout';
	const unprocessed =
		outcome === 'ok' ? [] : outcome === 'partial' ? records.slice(accepted) : records;
	return {
		outcome,
		written,
		replayed,
		unprocessed: unprocessed.map((record) => record.key)
	};
}

const CAUSE = {
	partial: 'not_processed',
	timeout: 'timeout',
	rate_limited: 'rate_limited'
} as const;

// Makes exactly one call, after the wait the last one left, and returns the new state.
export function stepSync(
	state: SyncState,
	api: Api,
	records: SyncRecord[],
	schedule: readonly ScheduleEntry[]
): SyncState {
	if (state.done) return state;
	const { batch, attempt } = state;
	const sending = records.filter((record) => state.pending.includes(record.key));
	const entry = schedule.find((e) => e.batch === batch && e.attempt === attempt);
	const { outcome, written, replayed, unprocessed } = send(api, sending, entry);

	const failed = [...state.failed];
	let wait = 0;
	let next = {
		batch: batch + 1,
		attempt: 1,
		pending: keysOf(records, batch + 1)
	};
	if (outcome !== 'ok' && unprocessed.length > 0) {
		if (attempt >= MAX_ATTEMPTS) {
			for (const record of sending) {
				if (unprocessed.includes(record.key)) {
					failed.push({
						row: record.row,
						key: record.key,
						cause: CAUSE[outcome],
						attempts: attempt
					});
				}
			}
		} else {
			wait = BACKOFF_STEPS[attempt - 1];
			if (outcome === 'rate_limited') wait = Math.max(wait, entry?.retryAfter ?? 0);
			next = { batch, attempt: attempt + 1, pending: unprocessed };
		}
	}
	const step = state.step + state.wait + 1;
	const call = state.call + 1;
	return {
		step,
		call,
		...next,
		wait,
		log: [
			...state.log,
			{
				step,
				call,
				batch,
				attempt,
				records: sending.length,
				outcome,
				written,
				replayed,
				wait
			}
		],
		failed,
		done: wait === 0 && next.pending.length === 0
	};
}

export function runSync(
	state: SyncState,
	api: Api,
	records: SyncRecord[],
	schedule: readonly ScheduleEntry[]
): SyncState {
	let current = state;
	while (!current.done) current = stepSync(current, api, records, schedule);
	return current;
}

// Lost: sent, but neither in the target nor listed as failed. Duplicate: in the target more than once.
export function checkTarget(records: SyncRecord[], api: Api, state: SyncState) {
	const times = new Map<string, number>();
	for (const { key } of api.target) times.set(key, (times.get(key) ?? 0) + 1);
	const failed = new Set(state.failed.map((item) => item.key));
	return {
		sent: records.length,
		once: records.filter((record) => times.get(record.key) === 1).length,
		failed: state.failed.length,
		duplicates: [...times].filter(([, n]) => n > 1).map(([key]) => key),
		lost: records.filter((r) => !times.has(r.key) && !failed.has(r.key)).map((r) => r.key)
	};
}

export function summarise(state: SyncState, schedule: readonly ScheduleEntry[]) {
	const firsts = state.log.filter((entry) => entry.attempt === 1);
	const calls = (outcome: Outcome) => state.log.filter((entry) => entry.outcome === outcome).length;
	return {
		sent: firsts.reduce((sum, entry) => sum + entry.records, 0),
		calls: state.log.length,
		// Calls beyond the first of each batch.
		retries: state.log.length - firsts.length,
		failedCalls: {
			timeout: calls('timeout'),
			rate_limited: calls('rate_limited'),
			partial: calls('partial')
		},
		waited: state.log.reduce((sum, entry) => sum + entry.wait, 0),
		finalStep: state.step,
		unreached: schedule.filter(
			(e) => !state.log.some((entry) => entry.batch === e.batch && entry.attempt === e.attempt)
		).length
	};
}
