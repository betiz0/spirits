import { expect, test } from "bun:test";
import { RLM_MAX_CHILD_DURATION_MS, RLM_MAX_PARALLEL_CHILDREN, RLM_MAX_TOOL_CALLS } from "../src/rlm/depth.ts";
import { buildRlmGuidance } from "../src/rlm/guidance.ts";

test("guidance root covers await, string, timeout, serial, limits", () => {
	const text = buildRlmGuidance({ depth: 0, maxDepth: 2 });
	expect(text).toContain("await rlm(");
	expect(text).toContain("文字列");
	expect(text).toContain("親の REPL 変数を見られません");
	expect(text).toContain("timeout");
	expect(text).toContain("直列");
	expect(text).toContain("深度上限は 2");
	expect(text).toContain(`${RLM_MAX_TOOL_CALLS} 回`);
});

test("guidance explains parallel for read-only children and the fixed limit", () => {
	const text = buildRlmGuidance({ depth: 0, maxDepth: 2 });
	expect(text).toContain("parallel: true");
	expect(text).toContain("読むだけの子エージェント");
	expect(text).toContain(`同時に ${RLM_MAX_PARALLEL_CHILDREN} つまで`);
	expect(text).toContain(`${RLM_MAX_PARALLEL_CHILDREN + 1} つ目からは空きを待ちます`);
	expect(text).toContain("parallel: false");
	expect(text).toContain("指定がない場合");
	expect(text).toContain("互いに待ち合わせません");
});

test("guidance shows the configured duration limit, not just the default constant", () => {
	const text = buildRlmGuidance({ depth: 0, maxDepth: 2, maxChildDurationMs: 90000 });
	expect(text).toContain("90000ms");
	expect(text).not.toContain(String(RLM_MAX_CHILD_DURATION_MS));
});

test("guidance mentions the child duration limit", () => {
	const text = buildRlmGuidance({ depth: 0, maxDepth: 2 });
	expect(text).toContain(String(RLM_MAX_CHILD_DURATION_MS));
	expect(text).toContain("実行時間");
	expect(text).toContain("上限");
	expect(text).toContain("例外");
	expect(text).toContain("セルに `timeout`");
});

test("guidance at depth limit omits usage example", () => {
	const text = buildRlmGuidance({ depth: 2, maxDepth: 2 });
	expect(text).toContain("呼ぶことはできません");
	expect(text).toContain("2");
	expect(text).not.toContain("await rlm(");
});

test("guidance child states parent and string return", () => {
	const text = buildRlmGuidance({ depth: 1, maxDepth: 2 });
	expect(text).toContain("親エージェントが `rlm` で起動した子");
	expect(text).toContain("文字列として返ります");
});

test("guidance child at depth limit keeps child note", () => {
	const text = buildRlmGuidance({ depth: 2, maxDepth: 2 });
	expect(text).toContain("親エージェントが `rlm` で起動した子");
	expect(text).not.toContain("await rlm(");
});

test("guidance uses depth constants", () => {
	const text = buildRlmGuidance({ depth: 0, maxDepth: 2 });
	expect(text).toContain(`${RLM_MAX_TOOL_CALLS} 回`);
});

test("guidance states maxDepth is absolute depth", () => {
	const root = buildRlmGuidance({ depth: 0, maxDepth: 2 });
	expect(root).toContain("絶対深度");

	const atLimit = buildRlmGuidance({ depth: 2, maxDepth: 2 });
	expect(atLimit).not.toContain("絶対深度");
});
