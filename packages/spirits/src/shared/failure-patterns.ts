/**
 * The failure-pattern store: parse, merge, select, and the sections built from it.
 *
 * A failure pattern is one kind of CRITICAL a deep verification re-confirmed in another change. Four
 * readers and one writer meet on this module and none may look at each other's copy: the propose,
 * review, and apply steps take the supply section (name + avoidance + three cautions), the deep
 * verification takes a names-only list for pattern naming, the `/spirits-apply` briefing puts its own
 * English-headed block into the fixed part (`commands/apply-prompt.ts`, design Decision 3), and
 * `verify/register.ts` merges a saved re-verification report's `### Failure Patterns` lines back into the store
 * (spec `failure-patterns`). The three step layers and the verify layer are siblings
 * (`docs/architecture/convention-registry.md` / `registry:layers`), so the rules that all of them
 * apply — the ` | ` line form, the merge, the 10-then-5 selection — live here once.
 *
 * The store is plain text, one pattern per line, and a line that does not parse is dropped without
 * stopping its neighbours (design Decision 8): the file keeps room for a human heading and notes, and
 * a typo in one line must not silence every later record. A merge therefore rewrites only the rows it
 * touches and leaves every other byte where it was — "更新する行以外は変えない" (spec 既にある型は
 * change 名と日付だけ動く).
 */

import { realpath } from "node:fs/promises";
import path from "node:path";
import {
	FAIL_PATTERN_REPORT_SECTION,
	FAIL_PATTERN_STEP_HEADING,
	FAIL_PATTERNS_FILE_NAME,
	OPENSPEC_ROOT_DIRECTORY_NAME,
} from "../constants.ts";
import { contentLines, fields } from "./markdown-sections.ts";
import { readRegularTextFile } from "./regular-file.ts";

/** The field separator of stored and reported pattern lines. */
const FIELD_SEPARATOR = " | ";

/** Fields of a stored row: name, stages, avoidance, change names, last date. */
const STORED_FIELD_COUNT = 5;

/** Fields of one report line: name, stages, avoidance, previous report ID (the store adds the other two). */
const REPORTED_FIELD_COUNT = 4;

/** How many of a stage's patterns stay in the recency window before counting picks. */
const RECENCY_WINDOW = 10;

/** The most patterns one supply section carries. */
const SUPPLY_MAX = 5;

/** The workflow stages a pattern may name; a row naming anything else does not parse. */
const STAGES = ["propose", "review", "apply"] as const;

/** One of the three workflow stages. */
export type FailurePatternStage = (typeof STAGES)[number];

/** The heading written over the first lines of a store this module creates (design Decision 8). */
const STORE_HEADER = "# 失敗の型";

/** The three cautions placed over a supply section (intent A4), in the steps' Japanese. */
const SUPPLY_CAUTIONS = [
	"- この change が触る処理に当てはまる型だけを確かめる。",
	"- 当てはまらない型のために、要件・タスク・テスト・指摘を足さない。",
	"- 依頼の範囲とスキルの規則を優先する。",
].join("\n");

/** The heading of the names-only list the deep verification gets for naming (spec 名前だけが出る). */
const NAMES_HEADING = "### 既にある失敗の型";

/** The line saying the names list is a naming aid and not evidence. */
const NAMES_USAGE = "- この一覧は「失敗の型」の行の型の名前を選ぶときにだけ使い、指摘や判定の根拠にはしない。";

/** The date form one stored row ends with; `YYYY-MM-DD` sorts lexicographically like it sorts in time. */
const STORED_DATE = /^\d{4}-\d{2}-\d{2}$/u;

/** The bullet marker a report line may start with, removed before the fields are split. */
const BULLET_HEAD = /^[ \t]*-[ \t]+/u;

/** The byte an existing CRLF row ends with, kept when that row is rewritten. */
const CARRIAGE_RETURN = "\r";

/** One row of the store, as {@link parseStoredFailurePatterns} reads it. */
export interface StoredFailurePattern {
	/** The pattern's name, the key a merge matches on — trimmed exact match (design Decision 2). */
	readonly name: string;
	/** The workflow stages this pattern bites, one or more of {@link STAGES}. */
	readonly stages: readonly FailurePatternStage[];
	/** One sentence on how to avoid the pattern next time. */
	readonly avoidance: string;
	/** The change names that produced it, in the row's order. Its length is the count (spec 回数は change 名の数). */
	readonly changes: readonly string[];
	/** The last date the pattern appeared, `YYYY-MM-DD`. */
	readonly date: string;
}

/** One line of a re-verification report's `### Failure Patterns` section: a stored row without changes and date. */
export interface ReportedFailurePattern {
	readonly name: string;
	readonly stages: readonly FailurePatternStage[];
	readonly avoidance: string;
	/** The previous report the confirmation was read out of. */
	readonly previousReportId: string;
}

/**
 * The trimmed fields of a ` | ` line, or nothing when it does not hold exactly `count` non-empty fields.
 *
 * A name containing `|` breaks its field count and drops the row, which is why the store documents the
 * separator as a name constraint (design Decision 7).
 */
function splitFields(line: string, count: number): string[] | undefined {
	const parts = line.split(FIELD_SEPARATOR);
	if (parts.length !== count) return undefined;
	const trimmed = parts.map((part) => part.trim());
	if (trimmed.some((part) => part === "")) return undefined;
	return trimmed;
}

/** One named stage, or nothing for anything outside {@link STAGES}. */
function stageOf(name: string): FailurePatternStage | undefined {
	return STAGES.find((stage) => stage === name);
}

/** The stage list `a, b`, or nothing when a part is empty or names anything outside {@link STAGES}. */
function parseStages(text: string): FailurePatternStage[] | undefined {
	const stages: FailurePatternStage[] = [];
	for (const part of text.split(",")) {
		const stage = stageOf(part.trim());
		if (stage === undefined) return undefined;
		if (!stages.includes(stage)) stages.push(stage);
	}
	return stages.length > 0 ? stages : undefined;
}

/** The change-name list `a, b`, deduplicated and in order, or nothing when a name is empty. */
function parseChanges(text: string): string[] | undefined {
	const names: string[] = [];
	for (const part of text.split(",")) {
		const name = part.trim();
		if (name === "") return undefined;
		if (!names.includes(name)) names.push(name);
	}
	return names.length > 0 ? names : undefined;
}

/** One stored row, or nothing for any line that is not in the five-field form: heading, note, blank, broken. */
function parseStoredLine(line: string): StoredFailurePattern | undefined {
	const parts = splitFields(line, STORED_FIELD_COUNT);
	if (parts === undefined) return undefined;
	const [name, stagesText, avoidance, changesText, date] = parts;
	if (name === undefined || avoidance === undefined || date === undefined || !STORED_DATE.test(date)) {
		return undefined;
	}
	const stages = parseStages(stagesText ?? "");
	const changes = parseChanges(changesText ?? "");
	if (stages === undefined || changes === undefined) return undefined;
	return { name, stages, avoidance, changes, date };
}

/** The store's readable rows, in file order; broken lines drop without stopping the rest (spec 壊れた行は他の行を止めない). */
export function parseStoredFailurePatterns(text: string): StoredFailurePattern[] {
	const patterns: StoredFailurePattern[] = [];
	for (const raw of text.split("\n")) {
		const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
		const pattern = parseStoredLine(line);
		if (pattern !== undefined) patterns.push(pattern);
	}
	return patterns;
}

/**
 * Where the store may be opened for a project root, or nothing when that location leaves the root.
 *
 * The root is the OpenSpec CLI's answer and the store belongs to **that** tree, so the check runs on the
 * entities: `realpath` of the root, then of `<root>/openspec`, which must be the root itself or below it.
 * `O_NOFOLLOW` — used by every open here — refuses only the **last** element, so an
 * `openspec -> /elsewhere` link would otherwise feed another tree's file into a prompt and let the
 * recording create and truncate files inside it (design Decision 6, spec プロジェクトルート外へ出る経路は無い).
 * Nothing is opened before this answers, which is why the supply side reads nothing and the recording side
 * costs one notice line.
 */
export async function failurePatternStoreLocation(projectRoot: string): Promise<string | undefined> {
	let root: string;
	let directory: string;
	try {
		root = await realpath(projectRoot);
		directory = await realpath(path.join(root, OPENSPEC_ROOT_DIRECTORY_NAME));
	} catch {
		return undefined;
	}
	const boundary = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
	return directory.startsWith(boundary) ? path.join(directory, FAIL_PATTERNS_FILE_NAME) : undefined;
}

/**
 * The stored patterns of a project, or none at all.
 *
 * A missing file, an `openspec` that is not this root's own, and a store that opens as no regular file all
 * answer the same way — empty (spec ファイルが無ければ空): the supply side never creates the store and never
 * reaches outside the resolved root; only the recording side writes (design Decision 6).
 */
export async function readFailurePatterns(projectRoot: string): Promise<StoredFailurePattern[]> {
	const store = await failurePatternStoreLocation(projectRoot);
	if (store === undefined) return [];
	const text = await readRegularTextFile(store);
	return text === undefined ? [] : parseStoredFailurePatterns(text);
}

/** The rank {@link contentLines} gives a line that is not a heading. */
const NOT_A_HEADING_RANK = 0;

/** The rank of the `### Failure Patterns` heading, and the deepest heading a report head may hold. */
const PATTERN_SECTION_HEADING_RANK = 3;

/** The report's header lines: every content line before the first third-level heading. */
function headLines(markdown: string): string[] {
	const head: string[] = [];
	for (const entry of contentLines(markdown)) {
		if (entry.rank >= PATTERN_SECTION_HEADING_RANK) break;
		head.push(entry.line);
	}
	return head;
}

/** Whether the report was written by a re-verification run, read off the header's `- Mode:` value alone. */
function isReverificationReport(markdown: string): boolean {
	return (fields(headLines(markdown)).get("Mode") ?? "").startsWith("reverification");
}

/** The lines of the real `### Failure Patterns` section, its heading excluded, fenced content dropped. */
function failureSectionLines(markdown: string): string[] {
	const lines: string[] = [];
	let inside = false;
	for (const entry of contentLines(markdown)) {
		if (entry.rank > NOT_A_HEADING_RANK && entry.rank <= PATTERN_SECTION_HEADING_RANK) {
			inside = entry.rank === PATTERN_SECTION_HEADING_RANK && entry.line.trim() === FAIL_PATTERN_REPORT_SECTION;
			continue;
		}
		if (inside) lines.push(entry.line);
	}
	return lines;
}

/**
 * The pattern lines a re-verification report actually contains.
 *
 * Nothing for a normal-mode report and nothing for a report whose `- Mode:` the header does not hold,
 * because recording is gated on re-verification before it looks at any section (spec 節が無い・「なし」では変わらない).
 * What it does read is the real section only: `### Failure Patterns` quoted inside a fenced template copy
 * is content, and so is one under `### Comparison with verify1` (spec 模板引用の見出しと行は記録しない). A
 * line in the section that is not in the four-field form — including `None` — carries nothing.
 */
export function readReportedFailurePatterns(markdown: string): ReportedFailurePattern[] {
	if (!isReverificationReport(markdown)) return [];
	const found: ReportedFailurePattern[] = [];
	for (const raw of failureSectionLines(markdown)) {
		const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
		const parts = splitFields(line.replace(BULLET_HEAD, ""), REPORTED_FIELD_COUNT);
		if (parts === undefined) continue;
		const [name, stagesText, avoidance, previousReportId] = parts;
		if (name === undefined || avoidance === undefined || previousReportId === undefined) continue;
		const stages = parseStages(stagesText ?? "");
		if (stages === undefined) continue;
		found.push({ name, stages, avoidance, previousReportId });
	}
	return found;
}

/** One stored row as the file writes it. */
function storedLine(pattern: StoredFailurePattern): string {
	return [
		pattern.name,
		pattern.stages.join(", "),
		pattern.avoidance,
		pattern.changes.join(", "),
		pattern.date,
	].join(FIELD_SEPARATOR);
}

/**
 * The whole new store text after a report is recorded into it, or nothing when nothing would change.
 *
 * A reported four-field line becomes a stored row by the two facts the report does not carry: the
 * pinned change name and the save date. An existing row of the same name keeps its place, its avoidance,
 * and its stages — only its change set gains the name (when it was missing) and its date moves, so a
 * second report of the same change counts one and can still refresh the date (design Decision 2, spec
 * 同じ change の 2 回目で回数は増えない). A new name is appended after the last row. Every other line —
 * heading, notes, the rows not mentioned — stays exactly as it was, and returning nothing when no row
 * moved is what lets a「なし」report leave the file untouched.
 *
 * `originalText` undefined is the absent store, which recording creates with the header. An existing
 * location that is not a regular file, and one that exists but cannot be read, never reach this function:
 * the recording side asks {@link readRegularTextFileForUpdate}, which tells absence from every other
 * failure (spec 既在で読めない保管では元の内容とレポートが残る, design Decision 6).
 *
 * The rewrite happens on the file's own line breaks: a touched row keeps the separator it had, appended
 * rows go after the last row that holds content — a CRLF store's blank line is a lone `\r`, as empty as
 * `""` — and take the newline form of the row they follow, so the same append lands at the same place in
 * an LF and a CRLF store. Whatever the text ended with — a newline, a blank final line, nothing — is what
 * the new text ends with.
 */
export function mergeFailurePatterns(
	originalText: string | undefined,
	reported: readonly ReportedFailurePattern[],
	changeName: string,
	saveDate: string,
): string | undefined {
	if (reported.length === 0 || changeName === "" || !STORED_DATE.test(saveDate)) return undefined;

	const created = originalText === undefined;
	const lines = created ? [STORE_HEADER, ""] : originalText.split("\n");
	// Where each stored row sits, by name. The first row of a name wins, same as the match rule.
	const rows = new Map<string, { pattern: StoredFailurePattern; line: string; index: number }>();
	for (let index = 0; index < lines.length; index += 1) {
		const raw = lines[index] ?? "";
		const pattern = parseStoredLine(raw.endsWith(CARRIAGE_RETURN) ? raw.slice(0, -CARRIAGE_RETURN.length) : raw);
		if (pattern !== undefined && !rows.has(pattern.name)) rows.set(pattern.name, { pattern, line: raw, index });
	}

	const appended: string[] = [];
	// The names this one report put into the store. A report may cite the same new kind in two rows (the
	// C-1 and C-2 CRITICALs of one report are the same pattern); its first row is the one that stands, so a
	// second would leave the store holding two rows for one pattern and let the next change move only one.
	const appendedNames = new Set<string>();
	let changed = created;
	for (const entry of reported) {
		const row = rows.get(entry.name);
		if (row === undefined) {
			if (appendedNames.has(entry.name)) continue;
			appendedNames.add(entry.name);
			appended.push(storedLine({ name: entry.name, stages: entry.stages, avoidance: entry.avoidance, changes: [changeName], date: saveDate }));
			changed = true;
			continue;
		}
		const changes = row.pattern.changes.includes(changeName)
			? row.pattern.changes
			: [...row.pattern.changes, changeName];
		const merged = storedLine({ ...row.pattern, changes, date: saveDate });
		if (merged !== row.line) {
			// The separator the row had is its own, not the merge's: a CRLF store keeps CRLF when a row moves.
			lines[row.index] = merged + (row.line.endsWith(CARRIAGE_RETURN) ? CARRIAGE_RETURN : "");
			changed = true;
		}
	}
	if (!changed) return undefined;

	if (appended.length > 0) {
		// After the last row that holds content, so the trailing blank lines — `""` in an LF store, the lone
		// `"\r"` of a CRLF one included — keep their place at the end rather than moving before the new rows.
		let at = lines.length;
		while (at > 0) {
			const last = lines[at - 1] ?? "";
			if (last !== "" && last !== CARRIAGE_RETURN) break;
			at -= 1;
		}
		// The new rows end like the row they follow, so a CRLF store does not gain an LF-terminated row in the
		// middle of its CRLF lines.
		const ending = at > 0 && (lines[at - 1] ?? "").endsWith(CARRIAGE_RETURN) ? CARRIAGE_RETURN : "";
		lines.splice(at, 0, ...appended.map((line) => line + ending));
	}
	// And the file's ending survives: an existing store keeps whatever its last line ended with, and only a
	// store written here for the first time gains a final newline of its own.
	const body = lines.join("\n");
	return created ? `${body}\n` : body;
}

/**
 * The stage's patterns the supply picks: newest ten by last date, then at most five of those by count.
 *
 * Both sorts are stable, so equal dates keep file order and equal counts keep the date order inside the
 * window (spec 日付 10 件から回数順に 5 件 (境界): a highly-cited row outside the ten-date window is not
 * picked, and a row for another stage never enters it either).
 */
export function selectFailurePatterns(
	patterns: readonly StoredFailurePattern[],
	stage: FailurePatternStage,
): StoredFailurePattern[] {
	const forStage = patterns.filter((pattern) => pattern.stages.includes(stage));
	const newestFirst = [...forStage].sort((left, right) => (left.date < right.date ? 1 : left.date > right.date ? -1 : 0));
	const window = newestFirst.slice(0, RECENCY_WINDOW);
	return [...window].sort((left, right) => right.changes.length - left.changes.length).slice(0, SUPPLY_MAX);
}

/**
 * The supply section for one workflow step's run, or nothing when there is no pattern to name.
 *
 * Name and avoidance only — no stages, counts, dates, or change names — under the three cautions that
 * bound what a pattern may ask of the run (spec ワークフローのステップへの供給). An empty pick means no
 * section at all, which keeps a store-less project's prompt exactly as it was.
 */
export function buildFailurePatternSection(patterns: readonly StoredFailurePattern[]): string | undefined {
	if (patterns.length === 0) return undefined;
	const lines = [FAIL_PATTERN_STEP_HEADING, "", SUPPLY_CAUTIONS, ""];
	for (const pattern of patterns) lines.push(`- ${pattern.name}: ${pattern.avoidance}`);
	return lines.join("\n");
}

/**
 * The names-only list for the deep verification's run.
 *
 * Every readable row is listed with its name and nothing else — no stage filter, no window, no cap —
 * because the list exists so the report reuses an existing name instead of inventing a second one for
 * the same failure (spec 有効な行をすべて載せる). It is a naming aid only, never evidence for a finding.
 */
export function buildFailurePatternNamesSection(patterns: readonly StoredFailurePattern[]): string | undefined {
	if (patterns.length === 0) return undefined;
	const lines = [NAMES_HEADING, NAMES_USAGE, ""];
	for (const pattern of patterns) lines.push(`- ${pattern.name}`);
	return lines.join("\n");
}
