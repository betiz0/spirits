/**
 * Compiled bundled-skill definition.
 *
 * The Markdown is a real file in this directory and is inlined as a string by Bun's
 * `with { type: "text" }` import (design Decision 2). `files[].path` is relative to
 * `<agentDir>/bundled-skills/<version>/<name>/`, matching the layout pi scans.
 */

import sprtArchitectureGuardsCheckGeneration from "./sprt-architecture-guards/references/check-generation.md" with {
	type: "text",
};
import sprtArchitectureGuardsConventionRegistry from "./sprt-architecture-guards/references/convention-registry.md" with {
	type: "text",
};
import sprtArchitectureGuardsPrinciples from "./sprt-architecture-guards/references/principles.md" with { type: "text" };
import sprtArchitectureGuardsSkill from "./sprt-architecture-guards/SKILL.md" with { type: "text" };
import sprtOpsxApplySkill from "./sprt-opsx-apply/SKILL.md" with { type: "text" };
import sprtOpsxIntentSkill from "./sprt-opsx-intent/SKILL.md" with { type: "text" };
import sprtOpsxReviewChangeSkill from "./sprt-opsx-review-change/SKILL.md" with { type: "text" };
import sprtOpsxVerifyDeepSkill from "./sprt-opsx-verify-deep/SKILL.md" with { type: "text" };
import { APPLY_SKILL_NAME } from "../../constants.ts";
import type { BundledSkill } from "./index.ts";

/**
 * Directory name of the intent skill.
 *
 * The prompt section that carries its `SKILL.md` into an `opsx-propose` run reads this same name,
 * so the definition and the section cannot drift apart.
 */
export const INTENT_SKILL_NAME = "sprt-opsx-intent";

/** Bundled skills compiled into the binary. */
export function createBundledSkills(): BundledSkill[] {
	return [
		{
			name: "sprt-architecture-guards",
			files: [
				{ path: "SKILL.md", content: sprtArchitectureGuardsSkill },
				{ path: "references/check-generation.md", content: sprtArchitectureGuardsCheckGeneration },
				{ path: "references/convention-registry.md", content: sprtArchitectureGuardsConventionRegistry },
				{ path: "references/principles.md", content: sprtArchitectureGuardsPrinciples },
			],
		},
		{
			name: INTENT_SKILL_NAME,
			files: [{ path: "SKILL.md", content: sprtOpsxIntentSkill }],
		},
		// The skill `/spirits-apply` starts once per task group. It is supplied here rather than registered
		// by the command's own layer because the written tree below is what `getCommands()` reports, and the
		// chunk launch checks that report for a file under it (`commands/apply-run.ts`).
		{
			name: APPLY_SKILL_NAME,
			files: [{ path: "SKILL.md", content: sprtOpsxApplySkill }],
		},
		{
			name: "sprt-opsx-review-change",
			files: [{ path: "SKILL.md", content: sprtOpsxReviewChangeSkill }],
		},
		{
			name: "sprt-opsx-verify-deep",
			files: [{ path: "SKILL.md", content: sprtOpsxVerifyDeepSkill }],
		},
	];
}
