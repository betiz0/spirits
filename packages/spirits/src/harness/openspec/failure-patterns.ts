/**
 * The `before_agent_start` sections that hand a workflow step the project's stored failure patterns.
 *
 * A deep verification keeps meeting the same kind of CRITICAL in change after change, so the ones it
 * re-confirmed are kept once per project in `openspec/failure-patterns.md` and handed forward to the steps
 * that could still avoid them (spec `failure-patterns` / ワークフローのステップへの供給): `opsx-propose`,
 * the pre-implementation review, and a plain `/opsx-apply` get the selected patterns — name, one sentence
 * of avoidance, and the three cautions that bound what a pattern may ask of the run. The deep verification
 * itself gets only the names of every readable row, unfiltered and uncapped, so its report reuses an
 * existing pattern name instead of inventing a second one for the same failure (spec 深い検証のステップには
 * 名の一览だけ).
 *
 * Two gates decide whether a run hears anything at all: the step, named by the routing phase like
 * `harness/intent/prompt.ts` reads it, and the store's location, which only the OpenSpec CLI's own
 * resolution names (`verify/change-root.ts` — no walk-up from a change directory). A chunk of
 * `/spirits-apply` is a run of the apply step **with** a briefing, and its patterns already stand inside
 * that fixed part (`commands/apply-prompt.ts`), so this handler stays quiet for it: one supply per entry
 * point, never two sections about the same store in one prompt.
 *
 * Everything else the step does not get: no section for any other step and none outside a step, none when
 * the store is missing or unreadable, and none for an empty selection — a project that has never recorded a
 * pattern keeps the prompt it had. The handler never throws, because a `before_agent_start` that throws
 * takes the run down with it.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	FAIL_PATTERN_PROMPT_SECTION,
	REVIEW_STEP_NAME,
	STEP_NAME_OPSX_APPLY,
	STEP_NAME_OPSX_PROPOSE,
	STEP_NAME_VERIFY_DEEP,
} from "../../constants.ts";
import {
	buildFailurePatternNamesSection,
	buildFailurePatternSection,
	readFailurePatterns,
	selectFailurePatterns,
	type FailurePatternStage,
	type StoredFailurePattern,
} from "../../shared/failure-patterns.ts";

/** The steps that take the supply section, each with the stage its selection filters on. */
const SUPPLY_STAGES: readonly [string, FailurePatternStage][] = [
	[STEP_NAME_OPSX_PROPOSE, "propose"],
	[REVIEW_STEP_NAME, "review"],
	[STEP_NAME_OPSX_APPLY, "apply"],
];

/** The one read this layer makes of the routing phase: the running step, by name. */
interface StepPhase {
	step(): { name: string } | undefined;
}

/**
 * The one read this layer makes of the chunked-apply orchestrator: whether this run carries a brief.
 *
 * Structural, because `commands` is a sibling layer (`registry:layers`) and may not be imported here — the
 * entry hands the orchestrator itself over, and {@link ApplyOrchestrator.briefing} is exactly the read that
 * says "this apply run is a chunk", which is when this layer must not add its own section.
 */
interface BriefingHolder {
	briefing(): unknown;
}

export interface FailurePatternPromptOptions {
	/** The routing phase, read-only: both sections follow the running step. */
	phase: StepPhase;
	/** Where the store sits: the OpenSpec project root of this session, or nothing for a tree without one. */
	projectRoot?: () => Promise<string | undefined>;
	/** The chunked apply's orchestrator, for the apply step's briefing gate. Absent means no chunk exists. */
	apply?: BriefingHolder;
}

/**
 * Register the failure-pattern sections for this runtime.
 *
 * One `before_agent_start` and one store read per supplied run: the file is re-read every run so a pattern
 * recorded by an earlier verification reaches the next step of the same session (design Decision 5), while
 * the project root behind it is asked once.
 */
export function registerFailurePatternPrompt(pi: ExtensionAPI, options: FailurePatternPromptOptions): void {
	pi.on("before_agent_start", async (event) => {
		try {
			const step = options.phase.step();
			if (step === undefined) return;
			if (step.name === STEP_NAME_VERIFY_DEEP) {
				const names = buildFailurePatternNamesSection(await patternsOf(options));
				if (names !== undefined) event.systemPromptOptions.sections[FAIL_PATTERN_PROMPT_SECTION] = names;
				return;
			}
			const stage = SUPPLY_STAGES.find((entry) => entry[0] === step.name)?.[1];
			if (stage === undefined) return;
			// A chunk of `/spirits-apply` is supplied inside its brief, so the apply step keeps quiet while one
			// is in flight — otherwise that run would carry the same patterns twice (spec 同じ run に別の独立節を
			// もう入れない).
			if (stage === "apply" && options.apply?.briefing() !== undefined) return;
			const selected = selectFailurePatterns(await patternsOf(options), stage);
			const section = buildFailurePatternSection(selected);
			if (section !== undefined) event.systemPromptOptions.sections[FAIL_PATTERN_PROMPT_SECTION] = section;
		} catch {
			// A store this session cannot reach, a phase that would not say, a listing that threw: no section,
			// and no run lost over it — the reason the layer is registered through `attempt` in the entry.
		}
	});
}

/**
 * The store's readable rows, or none at all.
 *
 * No project root and an unreadable store both answer empty, which is what keeps a project without a store
 * at the prompt it had before this layer existed (spec ファイルが無ければ空).
 */
async function patternsOf(options: FailurePatternPromptOptions): Promise<StoredFailurePattern[]> {
	const projectRoot = await options.projectRoot?.();
	if (projectRoot === undefined) return [];
	return await readFailurePatterns(projectRoot);
}
