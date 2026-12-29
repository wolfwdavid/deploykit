import { describe, expect, it } from 'vitest';
import { SCHEDULE } from '../data/schedule.ts';
import {
	checkTarget,
	createApi,
	runSync,
	startSync,
	stepSync,
	summarise,
	type Api,
	type ScheduleEntry,
	type SyncRecord,
	type SyncState
} from './sync.ts';

const two = (n: number) => (n < 10 ? '0' : '') + n;
const make = (n: number): SyncRecord[] =>
	Array.from({ length: n }, (_, i) => ({
		key: `k${two(i + 1)}`,
		row: i + 1,
		record: { external_id: `k${two(i + 1)}` }
	}));
const RECORDS = make(50);

function run(records: SyncRecord[], schedule: readonly ScheduleEntry[]) {
	const api = createApi();
	const state = runSync(startSync(records), api, records, schedule);
	return { api, state };
}

/*
50 records, batches of 20, 20, 10, on the real schedule. A call happens one step after the wait before it.
 call step batch attempt records outcome       written replayed wait
  1    1    1     1       20      timeout       20      0        1   written, response lost; backoff 1
  2    3    1     2       20      ok            0       20       0   replay: nothing written twice
  3    4    2     1       20      partial       17      0        1   k38..k40 not processed
  4    6    2     2       3       rate_limited  0       0        3   larger of backoff 2 and retryAfter 3
  5    10   2     3       3       timeout       0       0        4
  6    15   2     4       3       timeout       0       0        0   attempts used up: k38..k40 failed
  7    16   3     1       10      rate_limited  0       0        5   larger of backoff 1 and retryAfter 5
  8    22   3     2       10      timeout       0       0        2
  9    25   3     3       10      ok            10      0        0
Target 20 + 17 + 10 = 47; failed 3; waited 1+1+3+4+5+2 = 16; retries 9 - 3 = 6;
failed calls: timeout 4, rate limited 2, partial 1; the two batch 4 entries are never reached.
*/
describe('50 records on the real schedule', () => {
	const { api, state } = run(RECORDS, SCHEDULE);

	it('logs every call as computed by hand', () => {
		expect(
			state.log.map((e) => [
				e.call,
				e.step,
				e.batch,
				e.attempt,
				e.records,
				e.outcome,
				e.written,
				e.replayed,
				e.wait
			])
		).toEqual([
			[1, 1, 1, 1, 20, 'timeout', 20, 0, 1],
			[2, 3, 1, 2, 20, 'ok', 0, 20, 0],
			[3, 4, 2, 1, 20, 'partial', 17, 0, 1],
			[4, 6, 2, 2, 3, 'rate_limited', 0, 0, 3],
			[5, 10, 2, 3, 3, 'timeout', 0, 0, 4],
			[6, 15, 2, 4, 3, 'timeout', 0, 0, 0],
			[7, 16, 3, 1, 10, 'rate_limited', 0, 0, 5],
			[8, 22, 3, 2, 10, 'timeout', 0, 0, 2],
			[9, 25, 3, 3, 10, 'ok', 10, 0, 0]
		]);
		expect(state.done).toBe(true);
		expect(state.step).toBe(25);
		expect(api.calls).toBe(9);
	});

	it('lists the three records that ran out of attempts and keeps them out of the target', () => {
		expect(state.failed).toEqual([
			{ row: 38, key: 'k38', cause: 'timeout', attempts: 4 },
			{ row: 39, key: 'k39', cause: 'timeout', attempts: 4 },
			{ row: 40, key: 'k40', cause: 'timeout', attempts: 4 }
		]);
		const keys = api.target.map((item) => item.key);
		expect(keys).toHaveLength(47);
		expect(new Set(keys).size).toBe(47);
		for (const key of ['k38', 'k39', 'k40']) expect(keys).not.toContain(key);
		expect(keys.slice(0, 20)).toEqual(RECORDS.slice(0, 20).map((r) => r.key));
	});

	it('has no duplicate and no lost record', () => {
		expect(checkTarget(RECORDS, api, state)).toEqual({
			sent: 50,
			once: 47,
			failed: 3,
			duplicates: [],
			lost: []
		});
	});

	it('summarises the run', () => {
		expect(summarise(state, SCHEDULE)).toEqual({
			sent: 50,
			calls: 9,
			retries: 6,
			failedCalls: { timeout: 4, rate_limited: 2, partial: 1 },
			waited: 16,
			finalStep: 25,
			unreached: 2
		});
	});

	it('gives the same log, failed list and target when stopped after any call and resumed from JSON', () => {
		for (let stop = 0; stop <= 9; stop++) {
			const resumedApi = createApi();
			let current = startSync(RECORDS);
			for (let k = 0; k < stop; k++) current = stepSync(current, resumedApi, RECORDS, SCHEDULE);
			current = JSON.parse(JSON.stringify(current)) as SyncState;
			while (!current.done) current = stepSync(current, resumedApi, RECORDS, SCHEDULE);
			expect(current, `stopped after call ${stop}`).toEqual(state);
			expect(resumedApi).toEqual(api);
		}
	});
});

describe('edges', () => {
	it('an empty schedule gives one ok call per batch', () => {
		const { api, state } = run(RECORDS, []);
		expect(
			state.log.map((e) => [e.step, e.batch, e.attempt, e.records, e.outcome, e.written])
		).toEqual([
			[1, 1, 1, 20, 'ok', 20],
			[2, 2, 1, 20, 'ok', 20],
			[3, 3, 1, 10, 'ok', 10]
		]);
		expect(checkTarget(RECORDS, api, state)).toEqual({
			sent: 50,
			once: 50,
			failed: 0,
			duplicates: [],
			lost: []
		});
	});

	it('zero records gives zero calls and is done at once', () => {
		const start = startSync([]);
		expect(start.done).toBe(true);
		const api = createApi();
		expect(runSync(start, api, [], SCHEDULE)).toEqual(start);
		expect(api.calls).toBe(0);
	});

	// 6 scheduled faults on batch 1, but only 4 attempts are made: steps 1, 3, 6, 11; then batch 2 at step 12.
	it('no record is ever in more than 4 calls', () => {
		const always = [1, 2, 3, 4, 5, 6].map((attempt): ScheduleEntry => ({
			batch: 1,
			attempt,
			fault: 'rate_limit'
		}));
		const records = make(25);
		const { api, state } = run(records, always);
		expect(state.log.map((e) => [e.step, e.batch, e.attempt])).toEqual([
			[1, 1, 1],
			[3, 1, 2],
			[6, 1, 3],
			[11, 1, 4],
			[12, 2, 1]
		]);
		expect(state.failed).toHaveLength(20);
		expect(state.failed.every((f) => f.cause === 'rate_limited' && f.attempts === 4)).toBe(true);
		expect(checkTarget(records, api, state)).toEqual({
			sent: 25,
			once: 5,
			failed: 20,
			duplicates: [],
			lost: []
		});
		expect(summarise(state, always).unreached).toBe(2);
	});

	// 5 records, 2 accepted on every attempt of a shrinking remainder: 5, 3, 1 -> the third call finishes the batch.
	it('a partial batch sends only what was not processed', () => {
		const partial = [1, 2, 3].map((attempt): ScheduleEntry => ({
			batch: 1,
			attempt,
			fault: 'partial',
			accept: 2
		}));
		const records = make(5);
		const { api, state } = run(records, partial);
		expect(state.log.map((e) => [e.records, e.outcome, e.written, e.replayed])).toEqual([
			[5, 'partial', 2, 0],
			[3, 'partial', 2, 0],
			[1, 'partial', 1, 0]
		]);
		expect(api.target.map((item) => item.key)).toEqual(['k01', 'k02', 'k03', 'k04', 'k05']);
		expect(state.failed).toEqual([]);
	});

	it('a remainder never processed fails as not processed', () => {
		const partial = [1, 2, 3, 4].map((attempt): ScheduleEntry => ({
			batch: 1,
			attempt,
			fault: 'partial',
			accept: 0
		}));
		const { state } = run(make(2), partial);
		expect(state.failed.map((f) => [f.key, f.cause, f.attempts])).toEqual([
			['k01', 'not_processed', 4],
			['k02', 'not_processed', 4]
		]);
	});
});

describe('checkTarget', () => {
	it('reports exactly the duplicate key and the lost key of a hand-built target', () => {
		const records = make(4);
		// k01 twice, k02 once, k03 neither written nor failed, k04 failed.
		const api: Api = {
			target: [records[0], records[1], records[0]].map(({ key, record }) => ({
				key,
				record
			})),
			calls: 3
		};
		const state: SyncState = {
			...startSync(records),
			failed: [{ row: 4, key: 'k04', cause: 'timeout', attempts: 4 }],
			done: true
		};
		expect(checkTarget(records, api, state)).toEqual({
			sent: 4,
			once: 1,
			failed: 1,
			duplicates: ['k01'],
			lost: ['k03']
		});
	});
});
