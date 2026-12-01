/** Narrow an unknown value to a non-null object for defensive property access. */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/**
 * Whether `value` is thenable, which is what decides whether something has to be waited for.
 *
 * Both ends of the child channel ask the same question — the parent before it answers a synchronous host call, the
 * child before it refuses a value the channel cannot carry — and the two answers may not differ (d-verify3 W-4).
 */
export function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
	if (value === null || typeof value !== "object") {
		return false;
	}
	return typeof (value as { then?: unknown }).then === "function";
}
