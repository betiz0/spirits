/**
 * Deep verification reports the digest is built from.
 *
 * {@link DEEP_VERIFY_SAMPLE} is copied from `openspec/changes/archive/2026-12-14-add-openspec-bootstrap/
 * d-verify1.md`: its verdict and its finding entries as that report writes them (CRITICAL with bold
 * headings, WARNING and SPEC as single lines ending in the inline `判断:`), its 判定に数えない指摘, its
 * empty SUGGESTION and 未検証の項目, its 次の手順, and its `### 修正指示` fence. The sections the digest never
 * reads — 集計, 経路ごとの証拠, 継ぎ目一覧, 意図からの照合, verify1 との突き合わせ — are left out: they cost
 * nothing to parse and would only widen the fixture without changing one digest line.
 *
 * {@link USER_DECISION_SPEC_SAMPLE} is synthetic and holds the shape d-verify1 has none of: a SPEC entry
 * whose `判断:` is `利用者の判断が要る`, asking with its own `- 問い:` / `- 選択肢:` lines rather than the
 * review report's numbered options (spec 判断が要る SPEC は省略しない).
 */

/** d-verify1 (add-openspec-bootstrap), trimmed to the sections a digest reads. */
export const DEEP_VERIFY_SAMPLE = [
	"## Deep Verification Report: add-openspec-bootstrap",
	"",
	"### 判定",
	"**FAIL — archive 不可。** 実際の端末では導入の質問が入力待ちの後に出る。固定 OpenSpec 2.4.1 ではルート無しの応答が終了コード 1 のため初期化確認に進まない。その判定を直すだけでは、既存のプロジェクトスキルを消しうる経路が残る。また、`/tmp` とインストール先が別ファイルシステムだと、検証済みの配布物でも配置できない。",
	"",
	"### 指摘",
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
	"- **[S-1] `--` の透過シナリオが同じ要件の本文と矛盾する。** 判断: 決定。",
	"- **[S-2] telemetry 要件が変更しない既存呼び出しまで含む。** 判断: 決定。",
	"- **[S-3] init 通知の成功・失敗の区別が欠けている。** 判断: 決定。",
	"- **[S-4] 対応しない starter の無操作保証が通常の Pi 入力まで及ぶ。** 判断: 決定。",
	"- **[S-5] bundled prompt の存在シナリオに必要条件がない。** 判断: 決定。",
	"- **[S-6] 無効化の実装が Decision 10 の入口を二重化している。** 判断: 決定。",
	"- **[S-7] 実装を通らないテスト用の継ぎ目が増えた。** 判断: 決定。",
	"- **[S-8] PATH 案内の要件とシナリオで案内の目的が異なる。** 判断: 決定。",
	"",
	"#### SUGGESTION",
	"なし。",
	"",
	"### 判定に数えない指摘",
	"- **[X-1] 別プロジェクトの拒否を書き込む瞬間が重なると、一方を失いうる。**（参考: WARNING / 置き理由: まれな構成）",
	"- **[X-2] PATH の特殊な表記で shadow 判定が実際の検索とずれる。**（参考: WARNING / 置き理由: まれな構成）",
	"",
	"### 未検証の項目",
	"なし。最初の一括実行で残った tmux ケースは専用の単体実行と一括再実行で完走した。実機確認は隔離 HOME、固定 Pi と確認済み OpenSpec を用い、モデルのリクエストは送信していない。",
	"",
	"### 次の手順",
	"修正指示の項目だけを apply で直し、本レポートを指定して再検証する。archive、sync、git 操作は行わない。",
	"",
	"### 修正指示",
	"~~~text",
	"/skill:openspec-apply-change add-openspec-bootstrap",
	"深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。",
	"",
	"## 決めた事項",
	"- [S-1] `specs/binary-distribution/spec.md:112`：区切り以降の `openspec` と `--help` は両方ともホストに渡ると書く（規則 2）。",
	"",
	"## 実装を直す",
	"- [C-1・C-7・C-8] `scripts/install.sh:205`：配置先の不在と実制御端末の open を先に確かめ、質問後に読み取る（規則 2・4）。",
	"",
	"## 直さないもの",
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
	"  - 場所: `scripts/install.sh:10`",
	"  - 問い: 現行のインストールは旧変数名をもう一方のリリースまで読み続けるべきか。",
	"  - 選択肢: 一年保持 / 今すぐ落とす（後者はコードが少ない）",
	"  - 判断: 利用者の判断が要る",
];

/** A report with one decided and one asking SPEC entry, one CRITICAL, empty other groups. */
export const USER_DECISION_SPEC_SAMPLE = [
	"## Deep Verification Report: synthetic-ask",
	"",
	"### 判定",
	"**FAIL — synthetic.** testing that an asking SPEC is quoted whole.",
	"",
	"### 指摘",
	"",
	"#### CRITICAL",
	"- **[C-1] something broken here.**",
	"",
	"#### WARNING",
	"なし。",
	"",
	"#### SPEC",
	"- **[S-1] decided spec issue.** 判断: 決定。",
	...ASKING_SPEC,
	"",
	"#### SUGGESTION",
	"なし。",
	"",
	"### 次の手順",
	"BLOCKED：「利用者の判断が要る」SPEC について利用者の判断を仰ぐ。",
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
		"### 判定",
		"**FAIL — synthetic.** the padding stands for a real summary.",
		"",
		"### 指摘",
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
		"### 次の手順",
		"修正指示の項目だけを apply で直し、本レポートを指定して再検証する。",
	].join("\n");
}
