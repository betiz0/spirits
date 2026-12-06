/**
 * The `before_agent_start` section that tells a verification run which change it is verifying.
 *
 * The save destination is decided on the opening line and the model cannot move it (design Decision
 * 1 of the auto-select change), but the verification itself is the model's: the generated verify
 * prompt lets it pick a target from the conversation, and nothing in the tool refuses a report about
 * a change other than the pinned one — it saves that report under the pinned change. The section is
 * how the two meet: the target the opening line decided is placed in the run's own prompt, so the
 * verification starts on the change the report will land under (design Decision 6).
 *
 * The section is an instruction, not a hard stop. What the layer guarantees without it stays the
 * pin, the save refusals, and the one-time display of the target, its candidates, or the reason. A
 * run that never passes through `before_agent_start` (a nudge continuation, a host that skips the
 * event) simply verifies without the reminder and still saves to the pinned change.
 *
 * The section is raised only while a verifying step is open, through the same route
 * `harness/intent/prompt.ts` uses (`systemPromptOptions.sections`, `host:pi-coding-agent` only), so
 * every other step and every run outside a step keeps the prompt it had.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { VERIFY_REPORT_PREFIXES, VERIFY_TARGET_PROMPT_SECTION, verifyTargetSection, type VerifyTargetState } from "../constants.ts";

/** The one read this layer makes of the phase: the running step, by name. */
interface StepPhase {
	step(): { name: string } | undefined;
}

interface VerifyTargetPromptOptions {
	/** The routing phase, read-only: the section follows the running step. */
	phase: StepPhase;
	/**
	 * The target the opening line decided, read when the run starts. The state comes from the pin
	 * and the auto-select outcome the registration holds, so this reads no CLI and moves nothing.
	 */
	target(): VerifyTargetState;
}

/** Register the verification target section for this runtime. Never throws, and never edits other sections. */
export function registerVerifyTargetPrompt(pi: ExtensionAPI, options: VerifyTargetPromptOptions): void {
	pi.on("before_agent_start", (event) => {
		const step = options.phase.step();
		if (step === undefined || VERIFY_REPORT_PREFIXES[step.name] === undefined) return;
		event.systemPromptOptions.sections[VERIFY_TARGET_PROMPT_SECTION] = verifyTargetSection(options.target());
		return undefined;
	});
}
