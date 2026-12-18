/**
 * Deep verification reports the digest is built from.
 *
 * {@link DEEP_VERIFY_SAMPLE} follows `openspec/changes/archive/2026-12-14-add-openspec-bootstrap/
 * d-verify1.md`: its verdict and its finding entries as that report writes them (CRITICAL with bold
 * headings, WARNING and SPEC as single lines ending in the inline `Ruling:`), its Findings Not Counted,
 * its empty SUGGESTION and Unverified Items, its Next Steps, and its `### Fix Instructions` fence. The
 * body and the counts are the archived report's; only the headings, field names, and values are English.
 * The sections the digest never reads — Totals, per-path evidence, Seams, Intent Comparison, Comparison
 * with verify1 — are left out: they cost nothing to parse and would only widen the fixture without
 * changing one digest line.
 *
 * {@link USER_DECISION_SPEC_SAMPLE} is synthetic and holds the shape d-verify1 has none of: SPEC entries
 * whose `Ruling:` is `needs user decision` — one bare, one closed with `.`, one with `。` — asking with
 * their own `- Question:` / `- Options:` lines rather than the review report's numbered options (spec
 * 判断が要る SPEC は省略しない, output-language / 句点でも読む).
 */

/** d-verify1 (add-openspec-bootstrap) in the English vocabulary, trimmed to the sections a digest reads. */
export const DEEP_VERIFY_SAMPLE = [
	"## Deep Verification Report: add-openspec-bootstrap",
	"",
	"### Verdict",
	"**FAIL — archive 不可。** 実際の端末では導入の質問が入力待ちの後に出る。固定 OpenSpec 2.4.1 ではルート無しの応答が終了コード 1 のため初期化確認に進まない。その判定を直すだけでは、既存のプロジェクトスキルを消しうる経路が残る。また、`/tmp` とインストール先が別ファイルシステムだと、検証済みの配布物でも配置できない。",
	"",
	"### Findings",
	"",
	"#### CRITICAL",
	"- **[C-1] インストーラは質問を表示する前に入力を待つ。**",
	"- **[C-2] 本物の未初期化応答をエラーとして捨てる。**",
	"- **[C-3] 同意後の保護判定が OpenSpec の実際の変更範囲を覆っていない。**",
	"- **[C-4] 検証済み CLI の配置が別ファイルシステムで `EXDEV` になる。**",
	"- **[C-5] `/reload` は同じ Pi プロセス内でも検出を繰り返す。**",
	"- **[C-6] 成功通知だけ制御文字の無害化を通らない。**",
	"- **[C-7] 配置先に既存ファイルがある場合でも、実行ビットがないと導入を提案する。**",
	"- **[C-8] spec 外の環境指定で制御端末を通らず導入できる。**",
	"- **[C-9] 全スイート初回の tmux テストに失敗 1。**",
	"- **[C-10] 完了済みの 4.3 / 5.3 / 8.4 が求めた障害・配置の統合テストがない。**",
	"",
	"#### WARNING",
	"- **[W-1] 供給の自動テストは一部の境界を通らない。**",
	"- **[W-2] タイマーと help の知識が重複する。**",
	"- **[W-3] digest の宣言と実際にハッシュする名前が違う。**",
	"- **[W-4] 計画の調査記録が古い。**",
	"- **[W-5] 既存ルート向けの手動手順が README に無い。**",
	"",
	"#### SPEC",
	"- **[S-1] `--` の透過シナリオが同じ要件の本文と矛盾する。** Ruling: decided.",
	"- **[S-2] telemetry 要件が変更しない既存呼び出しまで含む。** Ruling: decided.",
	"- **[S-3] init 通知の成功・失敗の区別が欠けている。** Ruling: decided.",
	"- **[S-4] 対応しない starter の無操作保証が通常の Pi 入力まで及ぶ。** Ruling: decided.",
	"- **[S-5] bundled prompt の存在シナリオに必要条件がない。** Ruling: decided.",
	"- **[S-6] 無効化の実装が Decision 10 の入口を二重化している。** Ruling: decided.",
	"- **[S-7] 実装を通らないテスト用の継ぎ目が増えた。** Ruling: decided.",
	"- **[S-8] PATH 案内の要件とシナリオで案内の目的が異なる。** Ruling: decided.",
	"",
	"#### SUGGESTION",
	"なし。",
	"",
	"### Findings Not Counted",
	"- **[X-1] 別プロジェクトの拒否を書き込む瞬間が重なると、一方を失いうる。**（reference: WARNING / reason: Rare composition）",
	"- **[X-2] PATH の特殊な表記で shadow 判定が実際の検索とずれる。**（reference: WARNING / reason: Rare composition）",
	"",
	"### Unverified Items",
	"なし。最初の一括実行で残った tmux ケースは専用の単体実行と一括再実行で完走した。実機確認は隔離 HOME、固定 Pi と確認済み OpenSpec を用い、モデルのリクエストは送信していない。",
	"",
	"### Next Steps",
	"修正指示の項目だけを apply で直し、本レポートを指定して再検証する。archive、sync、git 操作は行わない。",
	"",
	"### Fix Instructions",
	"~~~text",
	"/skill:openspec-apply-change add-openspec-bootstrap",
	"深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。",
	"",
	"## Decisions",
	"- [S-1] `specs/binary-distribution/spec.md:112`：区切り以降の `openspec` と `--help` は両方ともホストに渡ると書く（規則 2）。",
	"",
	"## Fix implementation",
	"- [C-1・C-7・C-8] `scripts/install.sh:205`：配置先の不在と実制御端末の open を先に確かめ、質問後に読み取る（規則 2・4）。",
	"",
	"## Not Fixing",
	"- 次の候補: W-1、W-2、W-3、X-1、X-2。",
	"~~~",
].join("\n");

/** The finding IDs of {@link DEEP_VERIFY_SAMPLE}: 10 CRITICAL, 8 SPEC, 5 WARNING. */
export const DEEP_VERIFY_IDS = [
	"C-1",
	"C-2",
	"C-3",
	"C-4",
	"C-5",
	"C-6",
	"C-7",
	"C-8",
	"C-9",
	"C-10",
	"S-1",
	"S-2",
	"S-3",
	"S-4",
	"S-5",
	"S-6",
	"S-7",
	"S-8",
	"W-1",
	"W-2",
	"W-3",
	"W-4",
	"W-5",
];

/** One SPEC entry asking a person, in the report's own shape — no review-style numbered options. */
const ASKING_SPEC = [
	"- **[S-9] 旧環境変数を残すか落とすか。**",
	"  - Location: `scripts/install.sh:10`",
	"  - Question: 現行のインストールは旧変数名をもう一方のリリースまで読み続けるべきか。",
	"  - Options: 一年保持 / 今すぐ落とす（後者はコードが少ない）",
	"  - Ruling: needs user decision",
];

/** A report with one decided and one asking SPEC entry, one CRITICAL, empty other groups. */
export const USER_DECISION_SPEC_SAMPLE = [
	"## Deep Verification Report: synthetic-ask",
	"",
	"### Verdict",
	"**FAIL — synthetic.** testing that an asking SPEC is quoted whole.",
	"",
	"### Findings",
	"",
	"#### CRITICAL",
	"- **[C-1] something broken here.**",
	"",
	"#### WARNING",
	"なし。",
	"",
	"#### SPEC",
	"- **[S-1] decided spec issue.** Ruling: decided.",
	...ASKING_SPEC,
	// Both sentence ends cut the ruling value: an English-closed and a Japanese-closed asking SPEC are
	// quoted the same way (output-language / 句点でも読む).
	"- **[S-10] 設定ファイルの名前を替えるか。** The move would break existing installs. Ruling: needs user decision.",
	"- **[S-11] 旧設定を読み続ける期間。** Both names for a year, or drop them now. Ruling: needs user decision。",
	"",
	"#### SUGGESTION",
	"なし。",
	"",
	"### Next Steps",
	"**BLOCKED**: ask the user about the `needs user decision` SPEC items.",
].join("\n");

/** The asking SPEC entry as whole lines, for the verbatim-quoted assertions. */
export const ASKING_SPEC_LINES = ASKING_SPEC;

/**
 * A synthetic report of `critical` and `warning` items with summaries padded to `pad` characters.
 *
 * {@link overBudgetWideWarnings} and friends vary only this, so the merging cases differ in one number:
 * enough WARNING lines push the digest past {@link DIGEST_CHAR_BUDGET}, and only removing them brings it
 * back (spec 超過の統合).
 */
export function paddedReport(critical: number, warning: number, pad: number): string {
	const filler = "x".repeat(pad);
	const items = (prefix: string, count: number): string[] => {
		const out: string[] = [];
		for (let index = 1; index <= count; index += 1) out.push(`- **[${prefix}-${index}] ${filler}。**`);
		return out;
	};
	return [
		"### Verdict",
		"**FAIL — synthetic.** the padding stands for a real summary.",
		"",
		"### Findings",
		"",
		"#### CRITICAL",
		...items("C", critical),
		"",
		"#### WARNING",
		...items("W", warning),
		"",
		"#### SPEC",
		"なし。",
		"",
		"### Next Steps",
		"修正指示の項目だけを apply で直し、本レポートを指定して再検証する。",
	].join("\n");
}
