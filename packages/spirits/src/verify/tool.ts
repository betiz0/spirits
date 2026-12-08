/**
 * The `spirits_verify_report_save` tool: the one write path a verification report has.
 *
 * The model passes the final report body and nothing else. Where it goes is decided above the tool:
 * the running verification step says which series (`verify` / `d-verify`) the name takes, and the
 * pinned change says which directory (design Decisions 1 and 12 of the report-saving change). The
 * execution-time guard is what makes "registered ≠ allowed" hold: the active set can also gain this
 * tool through an explicit `--tools` / `defaultTools` selection or a restored session, and a save
 * outside a running verification is then still refused before anything is written.
 */

import { Type } from "typebox";
import { defineTool } from "@earendil-works/pi-coding-agent";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import {
	escapeTerminalControlChars,
	isInteractiveMode,
	TOOL_NAME_VERIFY_REPORT_SAVE,
	VERIFY_REPORT_FAILED_BODY_RETRY_REASON,
	VERIFY_REPORT_NOT_VERIFYING_REASON,
	VERIFY_REPORT_SAVE_FAILED_HEADER,
	VERIFY_REPORT_UNPINNED_REASON,
} from "../constants.ts";
import type { SaveReportResult } from "./save.ts";

/** One-line entry in the system prompt's tool list. pi omits a custom tool without it. */
const PROMPT_SNIPPET = "検証の最終レポートを対象変更ディレクトリへ連番の新規ファイルとして保存する";

/**
 * Guideline bullets shown while the tool is active, which is the whole open verification context.
 *
 * The first bullet fixes the order (design Decision 3, d-verify1 C-2): the body goes to the save
 * **before** it goes anywhere else, because a chat output the tool did not write cannot be taken
 * back by a later save. "Pass the report you printed" asked for that earlier output and is gone.
 *
 * The third bullet used to read "do not save if the verification did not actually finish", and the
 * description said the same. Both were discretion to skip the save, which is exactly what
 * always-save-deep-verify-report removes (spec `verification-report-saving` /
 * レポート本文は保存の先にチャットへ出さない): the tool is visible on the ordinary route too, so a
 * sentence there is where the omission came back. What stays is the rule against inventing a report.
 */
const PROMPT_GUIDELINES: readonly string[] = [
	"検証を完了したら、レポート本文をまず spirits_verify_report_save へ渡し、保存が成功したあとは保存先と判定だけを伝える。全文をもう一度出力しない。渡していない検証は未完了",
	"保存先とファイル名は spirits が決める(検証対象と実行中の検証種別から)。パス・ファイル名・変更名のパラメータは無い",
	"判定が FAIL・BLOCKED・UNVERIFIED でも、未検証の項目が残っていても、レポートは必ず保存する。spirits が自動保存した本文はもう渡さない(保存に失敗して拒否された本文も run の終わりで spirits が保存する。上書きはされないが、次の番号に重ねて増える)。別の内容のレポートは検証を開き直して書く。レポートを捏造しない",
];

const parameters = Type.Object({
	body: Type.String({
		description: "検証レポートの全文。作成した本文を、チャットへ出さずにそのまま渡す(先頭の markdown 見出しから最後の行まで)",
	}),
});

export type VerifyReportParameters = typeof parameters;

/** What the tool asks the layer around it: the running step, the pinned change, and the save. */
export interface VerifyReportToolDeps {
	/** The report series the running step maps to; undefined when no verifying step is open. */
	activePrefix(): string | undefined;
	/** The change the verification pinned, or undefined while it is still un-pinned. */
	pinned(): string | undefined;
	/** The store the opening line named with `--store`, if any (design Decision 3). */
	storeId(): string | undefined;
	/** Resolve, number, and create the file. */
	save(body: string, changeName: string, prefix: string, storeId?: string): Promise<SaveReportResult>;
	/** Note that this verification's report is on disk, which ends the nudge obligation. */
	onSaved(): void;
	/** Note that the save was attempted and failed, which spends the nudge obligation without a nudge. */
	onSaveFailed(): void;
	/**
	 * Whether this exact body already failed to save in the running verification step. Spending the
	 * obligation stops the product's own nudge but not the model's next call, which passes the same
	 * guards and reaches the saver again (design Decision 4, d-verify1 C-3): a body that failed is
	 * refused for the rest of the step, and a reopened verification starts clean.
	 */
	alreadyFailed(body: string): boolean;
	/** Record a body whose save failed, so this step refuses that body from now on. */
	noteFailedBody(body: string): void;
	/** Where the failure goes when no person can answer the session (stderr; stdout keeps its shape). */
	writeStderr(line: string): void;
}

/** Build the tool definition. Kept apart from registration so the test drives `execute` directly. */
export function createVerifyReportSaveTool(deps: VerifyReportToolDeps) {
	return defineTool({
		name: TOOL_NAME_VERIFY_REPORT_SAVE,
		label: "Verify report save",
		description:
			"検証の最終レポートを、検証対象の変更ディレクトリへ連番の新規ファイルとして保存する。" +
			"引数はレポート本文だけ。保存先・ファイル名・対象変更は spirits が決める(開いている検証と、ユーザー入力から固定された検証対象)。" +
			"既存ファイルは上書きしない。判定とかかわらず必ず保存すること。spirits が自動保存した本文は再保存しないこと。",
		promptSnippet: PROMPT_SNIPPET,
		promptGuidelines: [...PROMPT_GUIDELINES],
		parameters,
		exposure: "direct",
		// Registered on every load, declared to the model only while a verification step is open
		// (`verify/register.ts` adds it to the active set and takes it back).
		defaultActive: false,
		async execute(_toolCallId, params, _signal, _onUpdate, ctx): Promise<AgentToolResult<unknown>> {
			const prefix = deps.activePrefix();
			if (prefix === undefined) return refuse(VERIFY_REPORT_NOT_VERIFYING_REASON);
			const changeName = deps.pinned();
			if (changeName === undefined) return refuse(VERIFY_REPORT_UNPINNED_REASON);
			// The retry refusal, and its answer is the reason only: the failed body is already on
			// screen from the attempt that failed, so printing it a second time would bury the reason.
			if (deps.alreadyFailed(params.body)) return refuse(VERIFY_REPORT_FAILED_BODY_RETRY_REASON);
			const result = await deps.save(params.body, changeName, prefix, deps.storeId());
			if (result.kind === "error") {
				// The failure display: the reason and the body the model prepared, unsaved. The
				// obligation is spent — no nudge, no retry, no re-run ask (design Decision 4 of the
				// auto-select change). The body stays on screen instead of being lost with the save.
				// The display is escaped at the boundary (d-verify2 C-6): the reason may carry CLI
				// diagnostics with control characters, and the body keeps its line structure while
				// every other control character is neutralized for the terminal.
				const text =
					`${VERIFY_REPORT_SAVE_FAILED_HEADER} ${escapeTerminalControlChars(result.reason)}` +
					`\n\n${escapeTerminalControlChars(params.body, { keepNewlines: true })}`;
				deps.onSaveFailed();
				deps.noteFailedBody(params.body);
				// A mode with no one to answer would otherwise lose the failure with the tool result
				// (print writes no tool result to stdout), so the same text rides stderr there. The
				// branch is the one every other verify notice uses; json carries the text twice, which
				// design Decision 4 accepts to keep a single rule.
				if (!isInteractiveMode(ctx.mode)) deps.writeStderr(text);
				return {
					content: [{ type: "text", text }],
					details: { reason: result.reason },
					isError: true,
				};
			}
			deps.onSaved();
			// The screen report: the saved body itself, once, with its destination. TUI shows it on
			// the tool result line and RPC/JSON carry it in the tool result event; print keeps its
			// stdout shape and gives no display guarantee (design Decision 3, mode split). The model
			// is told the destination and the state; re-outputting the full text is not asked.
			return {
				content: [{ type: "text", text: `saved: ${result.path}\n\n${params.body}` }],
				details: { path: result.path, changeName, prefix },
			};
		},
	});
}

/** The one result shape every refusal takes. */
function refuse(reason: string): AgentToolResult<unknown> {
	return { content: [{ type: "text", text: reason }], details: { reason }, isError: true };
}
