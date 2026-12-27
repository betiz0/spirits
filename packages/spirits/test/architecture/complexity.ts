/**
 * Cognitive-complexity ratchet check (separate entry point from
 * `checkArchitectureConventions`, design decision 1 and 5).
 *
 * The registry's `json registry:complexity` block fixes the threshold, the count of
 * functions above it and their maximum value. Biome runs with a dedicated config that
 * enables only `noExcessiveCognitiveComplexity`, and its plain-reporter stderr is parsed
 * for every offending function's location and score.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { extractBlocks, validateConventionSections, type Violation } from "./registry.ts";

export const COMPLEXITY_RULE_ID = "ARCH-COMPLEXITY";
const COMPLEXITY_TARGET = join("packages", "spirits", "src");
const COMPLEXITY_BLOCKS = ["complexity"] as const;
const COMPLEXITY_CONFIG = join(import.meta.dir, "biome-complexity.json");
const TARGET_PREFIX = `${COMPLEXITY_TARGET}/`;
const DIAGNOSTIC_LINE = /^(\S.*):(\d+):(\d+) (\S+)/;
const COMPLEXITY_DETAIL = /Excessive complexity of (\d+) detected \(max: (\d+)\)\./;
const SUMMARY_LINE = /^Found (\d+) warnings?\.$/;
const CHECKED_FILES = /^Checked \d+ files? in [\d.]+(?:µs|μs|ms|s)\. No fixes applied\.$/;
const EXPECTED_CATEGORY = "lint/complexity/noExcessiveCognitiveComplexity";

function decodeOutput(value: unknown): string {
	if (typeof value === "string") return value;
	if (value instanceof Uint8Array) return new TextDecoder().decode(value);
	if (value instanceof ArrayBuffer) return new TextDecoder().decode(value);
	return "";
}

export interface ComplexityRegistry {
	threshold: number;
	count: number;
	max: number;
}

interface ComplexityFinding {
	/** `path:line:col` as reported by Biome, relative to the repository root. */
	location: string;
	complexity: number;
}

interface ComplexityLoad {
	data?: ComplexityRegistry;
	violations: Violation[];
}

interface ComplexityMeasurement {
	findings: ComplexityFinding[];
	error?: string;
}

interface ComplexityReport {
	violations: Violation[];
	registry?: ComplexityRegistry;
	findings: ComplexityFinding[];
}

function isNonNegativeInteger(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** Load and structurally validate `registry:complexity` and the `ARCH-COMPLEXITY` section. */
function loadComplexityRegistry(registryPath: string): ComplexityLoad {
	let markdown: string;
	try {
		markdown = readFileSync(registryPath, "utf8");
	} catch (error) {
		return { violations: [{ message: `REGISTRY: cannot read convention registry at ${registryPath}: ${(error as Error).message}` }] };
	}

	const violations = validateConventionSections(markdown, [COMPLEXITY_RULE_ID]);
	const blocks = extractBlocks(markdown, COMPLEXITY_BLOCKS);
	if (!blocks.has("complexity")) {
		violations.push({ message: "REGISTRY: required block missing: registry:complexity" });
	}
	if (violations.length > 0) return { violations };

	let parsed: unknown;
	try {
		parsed = JSON.parse(blocks.get("complexity")!);
	} catch (error) {
		return { violations: [{ message: `REGISTRY: block registry:complexity is not valid JSON: ${(error as Error).message}` }] };
	}

	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		return { violations: [{ message: "REGISTRY: registry:complexity must be an object" }] };
	}
	const record = parsed as Record<string, unknown>;
	const { threshold, count, max } = record;
	if (typeof threshold !== "number" || !Number.isInteger(threshold) || threshold <= 0) {
		return { violations: [{ message: "REGISTRY: registry:complexity threshold is not a positive integer" }] };
	}
	if (!isNonNegativeInteger(count)) {
		return { violations: [{ message: "REGISTRY: registry:complexity count is not a non-negative integer" }] };
	}
	if (!isNonNegativeInteger(max)) {
		return { violations: [{ message: "REGISTRY: registry:complexity max is not a non-negative integer" }] };
	}

	return {
		data: { threshold, count, max },
		violations: [],
	};
}

function parseDiagnostics(stderr: string, stdout: string, threshold: number): ComplexityMeasurement {
	const findings: ComplexityFinding[] = [];
	let pending: string | undefined;
	for (const rawLine of stderr.split("\n")) {
		const line = rawLine.trimEnd();
		const diagnostic = line.match(DIAGNOSTIC_LINE);
		if (diagnostic) {
			if (pending !== undefined) {
				return { findings, error: `COMPLEXITY: unable to read the complexity value for ${pending}` };
			}
			if (diagnostic[4] !== EXPECTED_CATEGORY) {
				return { findings, error: `COMPLEXITY: unexpected Biome diagnostic category: ${diagnostic[4]}` };
			}
			const location = `${diagnostic[1]}:${diagnostic[2]}:${diagnostic[3]}`;
			if (!diagnostic[1].replaceAll("\\", "/").startsWith(TARGET_PREFIX)) {
				return { findings, error: `COMPLEXITY: diagnostic outside ${TARGET_PREFIX}: ${location}` };
			}
			pending = location;
			continue;
		}
		const detail = line.match(COMPLEXITY_DETAIL);
		if (detail) {
			if (pending === undefined) {
				return { findings, error: `COMPLEXITY: complexity value without a diagnostic header: ${line.trim()}` };
			}
			if (Number(detail[2]) !== threshold) {
				return {
					findings,
					error: `COMPLEXITY: Biome reported max ${detail[2]} instead of registry:complexity threshold ${threshold}`,
				};
			}
			findings.push({ location: pending, complexity: Number(detail[1]) });
			pending = undefined;
			continue;
		}
	}
	if (pending !== undefined) {
		return { findings, error: `COMPLEXITY: unable to read the complexity value for ${pending}` };
	}
	const summaryLines = stdout.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);
	const checkedLines = summaryLines.filter((line) => CHECKED_FILES.test(line));
	const warningLines = summaryLines.filter((line) => SUMMARY_LINE.test(line));
	if (checkedLines.length !== 1 || warningLines.length > 1 || summaryLines.length !== checkedLines.length + warningLines.length) {
		return { findings, error: "COMPLEXITY: Biome did not report the expected summary" };
	}
	if (warningLines.length === 0) {
		if (stderr.trim() !== "") {
			return { findings, error: "COMPLEXITY: Biome reported unexpected diagnostics without a warning count" };
		}
		return { findings };
	}
	const reportedWarnings = Number(warningLines[0].match(SUMMARY_LINE)![1]);
	if (reportedWarnings !== findings.length) {
		return {
			findings,
			error: `COMPLEXITY: read ${findings.length} diagnostics but Biome reported ${reportedWarnings} warnings`,
		};
	}
	return { findings };
}

/** Run Biome with the complexity-only config against `packages/spirits/src` of `repoRoot`. */
function measureComplexity(repoRoot: string, threshold: number): ComplexityMeasurement {
	const target = join(repoRoot, COMPLEXITY_TARGET);
	if (!existsSync(target) || !statSync(target).isDirectory()) {
		return { findings: [], error: `COMPLEXITY: target directory does not exist: ${target}` };
	}

	let result: ReturnType<typeof spawnSync>;
	try {
		result = spawnSync(
			process.execPath,
			["x", "biome", "lint", `--config-path=${COMPLEXITY_CONFIG}`, "--max-diagnostics=none", "--colors=off", COMPLEXITY_TARGET],
			{ cwd: repoRoot, encoding: "utf8" },
		);
	} catch (error) {
		return { findings: [], error: `COMPLEXITY: cannot execute Biome: ${(error as Error).message}` };
	}
	if (result.error) {
		return { findings: [], error: `COMPLEXITY: cannot execute Biome: ${result.error.message}` };
	}
	if (result.status !== 0) {
		return {
			findings: [],
			error: `COMPLEXITY: Biome exited with code ${result.status}: ${decodeOutput(result.stderr).trim()}`,
		};
	}
	return parseDiagnostics(decodeOutput(result.stderr), decodeOutput(result.stdout), threshold);
}

/**
 * Check the `packages/spirits/src` files of `repoRoot` against `registry:complexity`.
 * Registry and measurement failures are reported without a rule ID, so they cannot be
 * mistaken for a clean measurement (which would ask to lower the registry values).
 */
export function checkComplexityRatchet(repoRoot: string, registryPath: string): ComplexityReport {
	const load = loadComplexityRegistry(registryPath);
	if (load.violations.length > 0) return { violations: load.violations, findings: [] };
	const registry = load.data!;

	const measurement = measureComplexity(repoRoot, registry.threshold);
	if (measurement.error !== undefined) {
		return { violations: [{ message: measurement.error }], registry, findings: [] };
	}
	const findings = measurement.findings;
	const count = findings.length;
	const max = findings.reduce((highest, finding) => Math.max(highest, finding.complexity), 0);
	const detail = findings.map((finding) => `  ${finding.location} (complexity ${finding.complexity})`).join("\n");
	const violations: Violation[] = [];

	if (count > registry.count || max > registry.max) {
		const excess: string[] = [];
		if (count > registry.count) excess.push(`count ${count} exceeds the registry count ${registry.count}`);
		if (max > registry.max) excess.push(`max ${max} exceeds the registry max ${registry.max}`);
		violations.push({
			ruleId: COMPLEXITY_RULE_ID,
			message: `${COMPLEXITY_RULE_ID}: ${excess.join(" and ")} (registry: count ${registry.count}, max ${registry.max}; current: count ${count}, max ${max}); functions with complexity above ${registry.threshold}:\n${detail}`,
		});
	}
	if (count < registry.count || max < registry.max) {
		const reductions: string[] = [];
		if (count < registry.count) reductions.push(`count ${count} is below the registry count ${registry.count}; lower the count in registry:complexity to ${count}`);
		if (max < registry.max) reductions.push(`max ${max} is below the registry max ${registry.max}; lower the max in registry:complexity to ${max}`);
		violations.push({
			ruleId: COMPLEXITY_RULE_ID,
			message: `${COMPLEXITY_RULE_ID}: ${reductions.join("; ")}`,
		});
	}

	return { violations, registry, findings };
}
