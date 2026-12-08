/**
 * Observation probe for the verification report saving measurement.
 *
 * `verify-report.ts` drives the just-built spirits bundle over RPC with the fake provider. This
 * extension is the only place that can see two of the four facts that evidence needs:
 *
 * - whether `spirits_verify_report_save` is **declared to the model** at a run's start
 *   (`getActiveTools()` and the rendered system prompt on `before_agent_start`),
 * - how each run settled (`agent_settled`'s abort flag), and
 * - what each run left as its answer (`agent_end`'s messages: the count, the last role, and how much
 *   text the last assistant message carries). This is the only place that can say whether an aborted
 *   run reaches `agent_end` and `agent_before_settle` at all, which is what the auto-save's interrupt
 *   rule rests on (always-save-deep-verify-report task 5.1).
 *
 * The other two facts (the saved file and the nudge request) are read by the driver from disk and
 * from the fake provider's request log. Everything observed goes to the JSON file named by
 * `MANAGED_PI_COMPAT_VERIFY_REPORT`.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const EVIDENCE_ENV = "MANAGED_PI_COMPAT_VERIFY_REPORT";
/** The tool whose declaration window is measured; spelled here so the probe stands alone. */
const SAVE_TOOL = "spirits_verify_report_save";

interface Evidence {
	mode: string;
	runs: Array<{
		/** Full fixture prompt so the driver can identify the run by its marker. */
		prompt: string;
		messageType: string;
		activeTools: string[];
		promptHasTool: boolean;
	}>;
	/**
	 * One entry per `agent_before_settle`. `outcome` is the host's own verdict on the run, which it derives
	 * from the final assistant message's `stopReason`; it is the fact design Decision 17 reads to tell a run
	 * that finished from one that did not, because `agent_settled` only carries an abort flag.
	 */
	settles: Array<{ entries: number; canContinue: boolean; outcome: string }>;
	settled: Array<{ aborted: boolean }>;
	/**
	 * One entry per `agent_end`: how many messages, the last role, the last message's text length, and the
	 * last message's `stopReason` — the same fact the host reads its outcome from.
	 */
	ends: Array<{ messages: number; lastRole: string; lastTextChars: number; lastStopReason: string }>;
}

function emptyEvidence(): Evidence {
	return { mode: "", runs: [], settles: [], settled: [], ends: [] };
}

/** The plain text an assistant message carries, which is the auto-save's candidate body. */
function textChars(message: unknown): number {
	const content = (message as { content?: unknown } | undefined)?.content;
	if (typeof content === "string") return content.length;
	if (!Array.isArray(content)) return 0;
	return content
		.map((block) =>
			typeof block === "object" && block !== null ? String((block as { text?: unknown }).text ?? "").length : 0,
		)
		.join("").length;
}

function readEvidence(path: string): Evidence {
	try {
		return { ...emptyEvidence(), ...(JSON.parse(readFileSync(path, "utf8")) as Partial<Evidence>) };
	} catch {
		return emptyEvidence();
	}
}

function mutate(path: string | undefined, change: (evidence: Evidence) => void): void {
	if (!path) return;
	const evidence = readEvidence(path);
	change(evidence);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(evidence, null, "\t")}\n`);
}

export default function verifyReportProbe(pi: ExtensionAPI): void {
	const path = process.env[EVIDENCE_ENV];
	pi.on("agent_before_settle", (event) => {
		mutate(path, (evidence) => {
			evidence.settles.push({
				entries: event.entries?.length ?? 0,
				canContinue: event.context.canContinue,
				outcome: String(event.outcome ?? ""),
			});
		});
	});
	pi.on("before_agent_start", (event, ctx) => {
		const prompt = event.messageType === "user" ? event.prompt : "";
		mutate(path, (evidence) => {
			evidence.mode = ctx.mode;
			evidence.runs.push({
				prompt,
				messageType: event.messageType,
				activeTools: pi.getActiveTools(),
				promptHasTool: event.systemPrompt.includes(SAVE_TOOL),
			});
		});
	});
	pi.on("agent_end", (event) => {
		const messages = event.messages ?? [];
		const last = messages[messages.length - 1];
		mutate(path, (evidence) => {
			evidence.ends.push({
				messages: messages.length,
				lastRole: String((last as { role?: string } | undefined)?.role ?? ""),
				lastTextChars: textChars(last),
				lastStopReason: String((last as { stopReason?: string } | undefined)?.stopReason ?? ""),
			});
		});
	});
	pi.on("agent_settled", (event) => {
		mutate(path, (evidence) => {
			evidence.settled.push({ aborted: event.aborted });
		});
	});
}
