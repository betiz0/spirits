/**
 * The prompt section that tells a verification run its target (design Decision 6 of the auto-select
 * change). The section exists only while a verifying step is open, carries the target the opening
 * line decided — the fixed name, or the candidates / the reason it is not fixed — and touches no
 * other section. It is an instruction: what the layer guarantees without it is the pin, the save
 * refusals, and the one-time display.
 */

import { expect, test } from "bun:test";
import type { BeforeAgentStartEvent } from "@earendil-works/pi-coding-agent";
import { VERIFY_TARGET_PROMPT_SECTION, VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON, type VerifyTargetState } from "../src/constants.ts";
import { registerVerifyTargetPrompt } from "../src/verify/prompt.ts";
import { asExtensionApi, fakeBeforeAgentStartEvent, fakeSystemPromptOptions } from "./host/fake-pi.ts";
import { FakePi } from "./routing/fake-pi.ts";
import { makeToolContext } from "./support.ts";

function phaseWithStep(name: string | undefined): { step: () => { name: string } | undefined } {
	return { step: () => (name === undefined ? undefined : { name }) };
}

async function fireTarget(
	stepName: string | undefined,
	target: VerifyTargetState,
	sections: Record<string, string> = {},
): Promise<BeforeAgentStartEvent> {
	const pi = new FakePi();
	registerVerifyTargetPrompt(asExtensionApi(pi), { phase: phaseWithStep(stepName), target: () => target });
	const event = fakeBeforeAgentStartEvent({
		prompt: "",
		messageType: "user",
		systemPromptOptions: fakeSystemPromptOptions({ sections, cwd: "/work" }),
	});
	await pi.fire("before_agent_start", event, makeToolContext());
	expect(pi.errors).toEqual([]);
	return event;
}

const sectionOf = (event: BeforeAgentStartEvent): string | undefined => event.systemPromptOptions.sections[VERIFY_TARGET_PROMPT_SECTION];

test("a verifying step with a fixed target is told which change it verifies", async () => {
	for (const step of ["opsx-verify", "sprt-opsx-verify-deep"] as const) {
		const section = sectionOf(await fireTarget(step, { kind: "pinned", name: "alpha" }));
		expect(section).toContain("alpha");
		expect(section).toContain("この検証のレポートはその変更を対象とする");
		// d-verify2 C-1: the pin is the target; the generated steps' own re-read of the list must
		// not re-choose a change other than the pinned one.
		expect(section).toContain("選び直さない");
	}
});

test("an un-fixed target carries the candidates and the stop, not a choice", async () => {
	const section = sectionOf(await fireTarget("opsx-verify", { kind: "candidates", names: ["alpha", "beta"] }));
	expect(section).toContain("alpha");
	expect(section).toContain("beta");
	expect(section).toContain("対象が確定するまで検証の本体を進めない");
	// The section states the candidates; it does not pick one for the run.
	expect(section).not.toContain("対象: alpha");
});

test("an unresolvable target carries the reason and the stop", async () => {
	const section = sectionOf(
		await fireTarget("opsx-verify", { kind: "unresolved", reason: VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON }),
	);
	expect(section).toContain(VERIFY_REPORT_NO_ACTIVE_CHANGES_REASON);
	expect(section).toContain("対象が確定するまで検証の本体を進めない");
});

test("a target that is neither fixed nor explained still stops the run", async () => {
	// An explicit name the list does not hold, an answer that matched nothing, a restored step: no
	// candidates and no reason to show, so the stop rule is all this run can be told.
	const section = sectionOf(await fireTarget("opsx-verify", { kind: "unsettled" }));
	expect(section).toContain("対象が確定するまで検証の本体を進めない");
	expect(section).not.toContain("候補");
});

test("no section outside a verifying step, and no other section is touched", async () => {
	for (const step of [undefined, "opsx-apply", "opsx-propose"] as const) {
		const event = await fireTarget(step, { kind: "pinned", name: "alpha" }, { spirits: "code mode" });
		expect(sectionOf(event)).toBeUndefined();
		expect(event.systemPromptOptions.sections.spirits).toBe("code mode");
	}
});
