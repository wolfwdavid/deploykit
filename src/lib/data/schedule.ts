// The one failure schedule of the simulated sync, fixed before any sync was run.

export const BATCH_SIZE = 20;
export const MAX_ATTEMPTS = 4;
// Steps waited after the 1st, 2nd and 3rd failed attempt; a rate limit waits the larger of this and its retryAfter.
export const BACKOFF_STEPS = [1, 2, 4];

// Built to show a lost response answered by a replay, a partial batch whose remainder runs out of attempts, and recoveries after mixed faults.
export const SCHEDULE = [
	{ batch: 1, attempt: 1, fault: 'timeout_applied' },
	{ batch: 2, attempt: 1, fault: 'partial', accept: 17 },
	{ batch: 2, attempt: 2, fault: 'rate_limit', retryAfter: 3 },
	{ batch: 2, attempt: 3, fault: 'timeout_dropped' },
	{ batch: 2, attempt: 4, fault: 'timeout_dropped' },
	{ batch: 3, attempt: 1, fault: 'rate_limit', retryAfter: 5 },
	{ batch: 3, attempt: 2, fault: 'timeout_dropped' },
	{ batch: 4, attempt: 1, fault: 'timeout_applied' },
	{ batch: 4, attempt: 2, fault: 'rate_limit', retryAfter: 2 }
] as const;
