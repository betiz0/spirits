/**
 * Fixture tests for the cognitive-complexity ratchet check. Two fixtures only: one with a
 * single function above the threshold and one with no function above it (spec requirement).
 * The check is exercised with temporary registries built in the same format as the real
 * convention registry, so existing architecture fixtures stay untouched.
 */
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkComplexityRatchet, COMPLEXITY_RULE_ID, type ComplexityRegistry } from "./architecture/complexity.ts";

const ABOVE_FIXTURE = join(import.meta.dir, "fixtures", "architecture", "complexity-above");
const CLEAN_FIXTURE = join(import.meta.dir, "fixtures", "architecture", "complexity-clean");
const ABOVE_LOCATION = "packages/spirits/src/complex.ts:1:17";
const ABOVE_MAX = 39;

const tempDirs: string[] = [];
afterAll(() => {
	for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function registryFile(content: string): string {
	const dir = mkdtempSync(join(tmpdir(), "complexity-ratchet-"));
	tempDirs.push(dir);
	const path = join(dir, "convention-registry.md");
	writeFileSync(path, content);
	return path;
}

function registryMarkdown({ threshold, count, max }: ComplexityRegistry): string {
	return `# フィクスチャ規約正本

\`\`\`json registry:complexity
${JSON.stringify({ threshold, count, max }, null, 2)}
\`\`\`

## ${COMPLEXITY_RULE_ID}: 関数の認知的複雑度の ratchet

- **強度**: SHALL
- **内容**: しきい値を超える関数の件数と最大値が registry:complexity と一致する。
- **例外**: 1 回直しても収まらず理由を design.md に書いた場合に限り値を上げてよい。
- **判定方法**: 認知的複雑度の診断を数えて照合する。
- **根拠**: design decision 1・2。
`;
}

test("一致: 違反ありフィクスチャが正本の 3 値と一致すれば通る", () => {
	const path = registryFile(registryMarkdown({ threshold: 15, count: 1, max: ABOVE_MAX }));
	const report = checkComplexityRatchet(ABOVE_FIXTURE, path);

	expect(report.violations).toEqual([]);
	expect(report.findings.length).toBe(1);
	expect(report.findings[0]).toEqual({ location: ABOVE_LOCATION, complexity: ABOVE_MAX });
});

test("超過(件数): ARCH-COMPLEXITY、正本と現在の値、全関数の場所と値を報告する", () => {
	const path = registryFile(registryMarkdown({ threshold: 15, count: 0, max: ABOVE_MAX }));
	const report = checkComplexityRatchet(ABOVE_FIXTURE, path);

	expect(report.violations.length).toBe(1);
	const violation = report.violations[0]!;
	expect(violation.ruleId).toBe(COMPLEXITY_RULE_ID);
	expect(violation.message).toContain(COMPLEXITY_RULE_ID);
	expect(violation.message).toContain("count 1 exceeds the registry count 0");
	expect(violation.message).toContain(`registry: count 0, max ${ABOVE_MAX}; current: count 1, max ${ABOVE_MAX}`);
	expect(violation.message).toContain(`${ABOVE_LOCATION} (complexity ${ABOVE_MAX})`);
});

test("超過(最大値): 件数が一致しても最大値の増加を報告する", () => {
	const path = registryFile(registryMarkdown({ threshold: 15, count: 1, max: ABOVE_MAX - 1 }));
	const report = checkComplexityRatchet(ABOVE_FIXTURE, path);

	expect(report.violations.length).toBe(1);
	const violation = report.violations[0]!;
	expect(violation.ruleId).toBe(COMPLEXITY_RULE_ID);
	expect(violation.message).toContain(`max ${ABOVE_MAX} exceeds the registry max ${ABOVE_MAX - 1}`);
	expect(violation.message).toContain(`${ABOVE_LOCATION} (complexity ${ABOVE_MAX})`);
});

test("下回: ARCH-DUP と同じく正本の値を下げるよう報告して失敗する", () => {
	const path = registryFile(registryMarkdown({ threshold: 15, count: 99, max: 99 }));
	const report = checkComplexityRatchet(CLEAN_FIXTURE, path);

	expect(report.violations.length).toBe(1);
	const violation = report.violations[0]!;
	expect(violation.ruleId).toBe(COMPLEXITY_RULE_ID);
	expect(violation.message).toContain("count 0 is below the registry count 99; lower the count in registry:complexity to 0");
	expect(violation.message).toContain("max 0 is below the registry max 99; lower the max in registry:complexity to 0");
	expect(report.findings).toEqual([]);
});

test("一致: 違反なしフィクスチャは 0/0 の正本で通る", () => {
	const path = registryFile(registryMarkdown({ threshold: 15, count: 0, max: 0 }));
	const report = checkComplexityRatchet(CLEAN_FIXTURE, path);

	expect(report.violations).toEqual([]);
});

test("不正な正本は実測値と照合せず形式の誤りとして失敗する", () => {
	const path = registryFile(registryMarkdown({ threshold: 15, count: 1, max: 0 }).replace('"count": 1', '"count": "1"'));
	const report = checkComplexityRatchet(ABOVE_FIXTURE, path);

	expect(report.findings).toEqual([]);
	expect(report.violations.some((violation) => violation.ruleId === undefined && violation.message.includes("registry:complexity"))).toBe(true);
	expect(report.violations.some((violation) => violation.message.includes(COMPLEXITY_RULE_ID))).toBe(false);
});

test("存在しない対象ディレクトリは 0 件と数えず計測の失敗として失敗する", () => {
	const path = registryFile(registryMarkdown({ threshold: 15, count: 1, max: ABOVE_MAX }));
	const emptyRoot = mkdtempSync(join(tmpdir(), "complexity-ratchet-empty-"));
	tempDirs.push(emptyRoot);
	const report = checkComplexityRatchet(emptyRoot, path);

	expect(report.findings).toEqual([]);
	expect(report.violations.length).toBe(1);
	const violation = report.violations[0]!;
	expect(violation.ruleId).toBeUndefined();
	expect(violation.message).toContain("COMPLEXITY:");
	expect(violation.message).not.toContain("lower the");
});

test("実リポジトリ: 規約正本の registry:complexity と実測が一致する", () => {
	const repoRoot = resolve(import.meta.dir, "..", "..", "..");
	const report = checkComplexityRatchet(repoRoot, join(repoRoot, "docs", "architecture", "convention-registry.md"));

	expect(report.violations).toEqual([]);
});
