/**
 * The wait behind a confirm dialog that must tell a timeout from a user close.
 *
 * The host's dialog closes with nothing chosen both when its countdown runs out and when the user
 * presses Esc, so the only way to tell the two apart is a timer of our own that aborts the dialog a
 * little before the host's countdown ends. The step-start confirmation and the routing fit gate's
 * confirmation ask the same question with the same answer, so both wait through this one mechanism
 * (spec `managed-commands` / ステップ開始時に振り分けが無効なら確認してから進める).
 */

import { STEP_CONFIRM_TIMEOUT_MS, STEP_CONFIRM_TIMEOUT_SLACK_MS } from "../constants.ts";

/**
 * The two clocks one confirmation runs.
 *
 * The dialog gets the full wait so its countdown reads as the wait the settings name, and this surface's own
 * timer goes {@link STEP_CONFIRM_TIMEOUT_SLACK_MS} earlier and aborts the dialog. A dialog closed by that
 * abort is a timeout and lets the input through; a dialog closed before it is the user's answer and stops it.
 */
export function stepConfirmWait(clock?: { timeoutMs: number; slackMs: number }): {
	timeout: number;
	signal: AbortSignal;
	timedOut(): boolean;
	stop(): void;
} {
	const timeout = clock?.timeoutMs ?? STEP_CONFIRM_TIMEOUT_MS;
	const controller = new AbortController();
	let expired = false;
	const timer = setTimeout(() => {
		expired = true;
		controller.abort();
	}, timeout - (clock?.slackMs ?? STEP_CONFIRM_TIMEOUT_SLACK_MS));
	return {
		timeout,
		signal: controller.signal,
		timedOut: () => expired,
		stop: () => clearTimeout(timer),
	};
}
