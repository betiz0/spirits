/**
 * The review report a review page is built from.
 *
 * Both review test files read this fixture instead of writing their own report: what the page shows, and
 * what the tests count, has to be one document. It carries the shapes the parser is judged on — two
 * questions with numbered options, one without any, one without a recommendation, a mechanical finding, a
 * plain `needs decision` one, and one whose verdict merely mentions mechanicality inside a hedged wording,
 * plus the same heading shapes quoted inside a fence. That last group is what makes "a heading in a quote is
 * content" a tested rule rather than an assumption, and {@link NESTED_FENCE_FIXTURE} holds the harder half
 * of it.
 *
 * The vocabulary is the English one the translated skill writes (`design` D1) and the bodies stay Japanese:
 * a report with English headings over a Japanese body is the shape every reader has to keep parsing
 * (spec `output-language` / 本文の言語と値の区切りによらず読む).
 */

/** One question of {@link REVIEW_FIXTURE}, as the page holds it after parsing. */
export interface FixtureQuestion {
	readonly id: string;
	readonly title: string;
	readonly ask: string;
	readonly rationale: string;
	readonly recommendation: string;
	readonly options: readonly { name: string; description: string }[];
}

/** The overview section {@link REVIEW_FIXTURE} opens with, shared with the digest tests' assertions. */
export const FIXTURE_OVERVIEW_LINES = [
	"## Summary",
	"",
	"- **Blocker: R-1**。Major: R-2。Minor: R-3。",
	"- **実装開始: NO。** 判断事項 Q-1 が先に残る。",
];

/** A review report in the shape `sprt-opsx-review-change` 3. Output Format writes. */
export const REVIEW_FIXTURE = [
	...FIXTURE_OVERVIEW_LINES,
	"",
	"## Collection Log",
	"",
	"- openspec 1.11.0",
	"- 読んだファイル: proposal.md, tasks.md",
	"",
	"## Findings",
	"",
	"### [R-1] Blocker | B6",
	"- Target: specs/opsx-review-html/spec.md の `## 判定`",
	"- Problem: MODIFIED のヘッダが現行 spec と違う",
	"- Ruling: mechanical",
	"- Fix direction: 現行のヘッダに揃える",
	"",
	"### [R-2] Major | F3",
	"- Target: design.md Decision 2",
	"- Problem: 代替案が比較されていない",
	"- Ruling: needs decision",
	"- Fix direction: needs the user's decision (Q-1)",
	"",
	"### [R-3] Minor | B6",
	"- Target: README.md",
	"- Problem: 文言が古い",
	"- Ruling: needs decision (cannot be settled mechanically)",
	"- Fix direction: 実装に揃える",
	"",
	"## User Decisions",
	"",
	"### [Q-1] R-2",
	"- Question: 配信をレビューでも起こすか",
	"- Options:",
	"  1. 既存の待ち受けを共用する: 新しいポートを増やさない",
	"  2. 対象外にする: レビューページを作らずパスだけ通知する",
	"- Facts: 既定の待ち受けは 0.0.0.0 で、意図とは別の起動元になる",
	"- Recommendation: 既存の待ち受けを共用する",
	"- Reference: 他の候補",
	"  1. 新しいポートをもう 1 個立てる",
	"  2. ページを作らない",
	"",
	"### [Q-2] R-1",
	"- Question: 範囲の基準をどこに置くか",
	"- Options:",
	"  1. intent.md: 意図が既にある",
	"  2. proposal の Why: 意図が無い変更ではそれが正本",
	"- Facts: 現行 spec は proposal を基準にしている",
	"",
	"### [Q-3] R-2",
	"- Question: 選択肢の無い問いは自由入力だけか",
	"- Facts: SKILL.md の 3. Output Format が番号付き行を定める",
	"",
	"## Quoted",
	"",
	"```md",
	"### [Q-9] R-9",
	"- Question: 引用の中の見出しなので Q ではない",
	"### [R-9] Minor | B4",
	"- Ruling: mechanical",
	"</script>",
	"```",
	"",
	"引用外の本文にも ``` と ```` の連を含む。",
	"",
].join("\n");

/** The two questions that carry options, in the order the fixture writes them. */
export const FIXTURE_OPTIONED: readonly FixtureQuestion[] = [
	{
		id: "Q-1",
		title: "R-2",
		ask: "配信をレビューでも起こすか",
		rationale: "既定の待ち受けは 0.0.0.0 で、意図とは別の起動元になる",
		recommendation: "既存の待ち受けを共用する",
		options: [
			{ name: "既存の待ち受けを共用する", description: "新しいポートを増やさない" },
			{ name: "対象外にする", description: "レビューページを作らずパスだけ通知する" },
		],
	},
	{
		id: "Q-2",
		title: "R-1",
		ask: "範囲の基準をどこに置くか",
		rationale: "現行 spec は proposal を基準にしている",
		recommendation: "",
		options: [
			{ name: "intent.md", description: "意図が既にある" },
			{ name: "proposal の Why", description: "意図が無い変更ではそれが正本" },
		],
	},
];

/**
 * A report whose quoted headings sit in a backtick fence that wraps a tilde fence, closed by an indented
 * line.
 *
 * Three things are pinned here. A `~~~` block a reader does not know about would let both quoted findings
 * through; the backtick lines inside it are contents, because only the character that opened a fence closes
 * it; and a closing line that is not flush left is legal Markdown, so the heading written after that block
 * has to be read again.
 */
export const NESTED_FENCE_FIXTURE = [
	"## Findings",
	"",
	"~~~markdown",
	"```",
	"### [R-8] Minor | B6",
	"- Target: 内側のフェンスの中",
	"- Ruling: mechanical",
	"```",
	"### [R-9] Major | B6",
	"- Target: チルダのフェンスの中",
	"- Ruling: mechanical",
	"   ~~~",
	"",
	"### [R-1] Blocker | B6",
	"- Target: tasks.md",
	"- Ruling: mechanical",
	"",
].join("\n");

/**
 * The same report written with the Japanese headings the skill wrote before `add-output-language`.
 *
 * The readers name the English headings only, so this is a document with no questions and no findings
 * (spec `output-language` / 旧い日本語の見出しは読まない). It is a fixture rather than a case-local string
 * because the page, the digest, and the shared parser are all judged on it.
 */
export const LEGACY_JAPANESE_FIXTURE = [
	"## 総評",
	"",
	"- **Blocker: R-1**。",
	"",
	"## 指摘",
	"",
	"### [R-1] Blocker | B6",
	"- 対象: tasks.md",
	"- 問題: 旧い見出しの報告",
	"- 判断: 機械的",
	"- 修正の方向性: 現行のヘッダに揃える",
	"",
	"## 利用者の判断事項",
	"",
	"### [Q-1] R-1",
	"- 問い: 旧い見出しの問い",
	"- 選択肢:",
	"  1. あい: 説明",
	"- 判断材料: 旧い見出しの事実",
	"- 推奨: あい",
	"",
].join("\n");

/** The mechanical finding of {@link REVIEW_FIXTURE}, which is the one the list shows. */
export const FIXTURE_MECHANICAL = { id: "R-1", severity: "Blocker", target: "specs/opsx-review-html/spec.md の `## 判定`", direction: "現行のヘッダに揃える" };

/**
 * A review report copied from `openspec/changes/archive/2026-12-14-add-openspec-bootstrap/review.html`.
 *
 * The real report's sections the digest never reads — Collection Log, validate Result, Intent Comparison,
 * Seams, Findings Not Counted, Viewpoint Check — are left out, exactly as `verify-digest-fixtures.ts` trims
 * the real `d-verify1.md`: what stays is the overview, all eighteen findings with their severity headings
 * and their `- Problem:` lines, and the one question of `- Options:` shape. The digest of this report is the
 * budget case of spec `opsx-review-digest` / 予算内の要点はそのまま: every ID named, nothing merged, under
 * 2500 characters.
 */
export const REVIEW_REPORT_SAMPLE = [
	"## Summary",
	"",
	"- **Blocker: R-1〜R-14**。Major: R-15〜R-17。Minor: R-18。",
	"- 判定に数えない指摘: 1 件。要判断: Q-1。継ぎ目: 9 件、判断事項に載せたものは N-7。",
	"- **実装開始: NO。** 先に、引数の引き渡し、初期化の判定と既存ファイルの保護、ランチャーの互換性を計画へ反映する必要がある。",
	"- 未確認事項: 固定する v2.4.1 資産の実物、`@fission-ai/openspec` と下限 2.1.0 の挙動は未確認。読み取り専用レビューのため `init`・インストーラ・TUI は実行していない。",
	"",
	"## Findings",
	"",
	"### [R-1] Blocker | B4・C5・D3",
	"- Problem: スキル本文の写しだけでは、`/opsx-propose add-example` の `add-example` がモデルに届かない。",
	"",
	"### [R-2] Blocker | A3・A6・D3",
	"- Problem: `openspec` を新たに予約すると、これまで Pi に渡った引数が拒否される一方、archive 後も本仕様には透過義務が残る。",
	"",
	"### [R-3] Blocker | A6・B5・D3・E3",
	"- Problem: 末尾に TTY 判定だけを足すと、導入済みでも質問し、同版の再実行では質問の箇所に届かず、旧 `VERSION` では未対応の引数を Pi に渡し得る。",
	"",
	"### [R-4] Blocker | B5・C5・D3",
	"- Problem: `root` が見つからないことだけでは、初期化してよいとは判定できない。",
	"",
	"### [R-5] Blocker | B5・C5・D3",
	"- Problem: 「対話 UI がある」だけで起動時に `confirm` を待つと、RPC は応答を読めず、TUI も無応答から復帰する期限がない。",
	"",
	"### [R-6] Blocker | C3・C5・D3",
	"- Problem: CLI に委譲するだけでは、設定不変も、同意前に利用統計を送らないことも保証できない。",
	"",
	"### [R-7] Blocker | B5・C3・C5",
	"- Problem: `--scope global` は追加専用ではなく、現在の確認文では既存ファイルの削除・更新を防げない。",
	"",
	"### [R-8] Blocker | B5・C5・D3",
	"- Problem: `init` が非ゼロでも、成功した分の新規スキルや記録は残り得る。",
	"",
	"### [R-9] Blocker | B5・C3",
	"- Problem: CLI の診断を「そのまま」端末へ渡すと、外部出力の制御文字まで描画経路に入る。",
	"",
	"### [R-10] Blocker | B4・C5・D3",
	"- Problem: 空の環境で初回の `init` に成功しても、その起動のプロンプト供給には新規スキルが間に合わない。",
	"",
	"### [R-11] Blocker | B4・E3",
	"- Problem: 差分が spirits の供給分だけでなく、Pi のコマンド一覧と通常入力まで変えることを要求している。",
	"",
	"### [R-12] Blocker | B5・C3・D3",
	"- Problem: `~/.spirits/bin/openspec` が存在しても、`~/.agents/skills/openspec-*` が spirits 由来とは限らない。",
	"",
	"### [R-13] Blocker | B4・C5・D3",
	"- Problem: 本文だけのハッシュでは、異なる生成物が同じ置き場を使う。",
	"",
	"### [R-14] Blocker | F2・D4",
	"- Problem: モジュール分割と無効化スイッチに Decision がなく、無効化を初期化確認へ適用する配線も計画されていない。",
	"",
	"### [R-15] Major | C1・F2・F4",
	"- Problem: 既存の責務を再利用するか写すかが決まっておらず、関連する Decision に撤回条件も記録されていない。",
	"",
	"### [R-16] Major | B4・C5・D2",
	"- Problem: 対応する CLI 実物と配布資産の確認が、偽の版番号や fetch だけで通る計画になっている。",
	"",
	"### [R-17] Major | D2・D3・E3",
	"- Problem: 計画どおりにチェックを付けても、決定した挙動を確認したことにならない箇所がある。",
	"",
	"### [R-18] Minor | B9",
	"- Problem: 既存 capability の差分にある Purpose は archive 時に取り込まれない。",
	"",
	"## User Decisions",
	"",
	"### [Q-1] R-2",
	"- Question: `spirits` の先頭引数 `openspec` を予約し、これまでの入力には `--` を付ける変更を受け入れますか？",
	"- Options:",
	"  1. 予約を受け入れる: `spirits openspec install` を維持し、BREAKING と `spirits -- openspec …` への移行を明記する。透過の例外を本仕様の差分とテストに反映する。",
	"  2. 対象外にする: ランチャーの継ぎ目とインストーラの自動導入を追加せず、CLI は手動導入のままとする。導入済み環境でのプロンプト供給は残る。",
	"- Facts: 現行ランチャーは `openspec` を透過し、先頭の `--` はランチャーの解釈を止める。提案の新サブコマンドと「BREAKING はなし」は両立しない。",
	"- Recommendation: **予約を受け入れる**。提案した導入手順を保ちつつ、従来の入力も `--` で送れるため。",
].join("\n");

/** The eighteen finding IDs of {@link REVIEW_REPORT_SAMPLE}, in the order it writes them. */
export const REVIEW_REPORT_IDS = [
	"R-1",
	"R-2",
	"R-3",
	"R-4",
	"R-5",
	"R-6",
	"R-7",
	"R-8",
	"R-9",
	"R-10",
	"R-11",
	"R-12",
	"R-13",
	"R-14",
	"R-15",
	"R-16",
	"R-17",
	"R-18",
];

/** The intent a review page is generated beside. */
export const INTENT_FIXTURE = ["## Anchor", "", "- A1: レビュー結果をブラウザで読めるようにする", "", "## In and Out of Scope", "", "- In scope: review.html を書く", ""].join("\n");
