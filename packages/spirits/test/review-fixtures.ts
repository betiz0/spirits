/**
 * The review report a review page is built from.
 *
 * Both review test files read this fixture instead of writing their own report: what the page shows, and
 * what the tests count, has to be one document. It carries the shapes the parser is judged on — two
 * questions with numbered options, one without any, one without a recommendation, a mechanical finding, a
 * plain `要判断` one, and one whose verdict merely mentions `機械的` inside a hedged wording, plus the same
 * heading shapes quoted inside a fence. That last group is what makes "a heading in a quote is content" a
 * tested rule rather than an assumption, and {@link NESTED_FENCE_FIXTURE} holds the harder half of it.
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

/** A review report in the shape `sprt-opsx-review-change` 1.3 writes. */
export const REVIEW_FIXTURE = [
	"## 収集ログ",
	"",
	"- openspec 1.11.0",
	"- 読んだファイル: proposal.md, tasks.md",
	"",
	"## 指摘",
	"",
	"### [R-1] Blocker | B6",
	"- 対象: specs/opsx-review-html/spec.md の `## 判定`",
	"- 問題: MODIFIED のヘッダが現行 spec と違う",
	"- 判断: 機械的",
	"- 修正の方向性: 現行のヘッダに揃える",
	"",
	"### [R-2] Major | F3",
	"- 対象: design.md Decision 2",
	"- 問題: 代替案が比較されていない",
	"- 判断: 要判断",
	"- 修正の方向性: 利用者の判断が必要（Q-1）",
	"",
	"### [R-3] Minor | B6",
	"- 対象: README.md",
	"- 問題: 文言が古い",
	"- 判断: 要判断（機械的に決められない）",
	"- 修正の方向性: 実装に揃える",
	"",
	"## 利用者の判断事項",
	"",
	"### [Q-1] R-2",
	"- 問い: 配信をレビューでも起こすか",
	"- 選択肢:",
	"  1. 既存の待ち受けを共用する: 新しいポートを増やさない",
	"  2. 対象外にする: レビューページを作らずパスだけ通知する",
	"- 判断材料: 既定の待ち受けは 0.0.0.0 で、意図とは別の起動元になる",
	"- 推奨: 既存の待ち受けを共用する",
	"- 参考: 他の候補",
	"  1. 新しいポートをもう 1 個立てる",
	"  2. ページを作らない",
	"",
	"### [Q-2] R-1",
	"- 問い: 範囲の基準をどこに置くか",
	"- 選択肢:",
	"  1. intent.md: 意図が既にある",
	"  2. proposal の Why: 意図が無い変更ではそれが正本",
	"- 判断材料: 現行 spec は proposal を基準にしている",
	"",
	"### [Q-3] R-2",
	"- 問い: 選択肢の無い問いは自由入力だけか",
	"- 判断材料: SKILL.md の 1.3 が番号付き行を定める",
	"",
	"## 引用",
	"",
	"```md",
	"### [Q-9] R-9",
	"- 問い: 引用の中の見出しなので Q ではない",
	"### [R-9] Minor | B4",
	"- 判断: 機械的",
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
	"## 指摘",
	"",
	"~~~markdown",
	"```",
	"### [R-8] Minor | B6",
	"- 対象: 内側のフェンスの中",
	"- 判断: 機械的",
	"```",
	"### [R-9] Major | B6",
	"- 対象: チルダのフェンスの中",
	"- 判断: 機械的",
	"   ~~~",
	"",
	"### [R-1] Blocker | B6",
	"- 対象: tasks.md",
	"- 判断: 機械的",
	"",
].join("\n");

/** The mechanical finding of {@link REVIEW_FIXTURE}, which is the one the list shows. */
export const FIXTURE_MECHANICAL = { id: "R-1", severity: "Blocker", target: "specs/opsx-review-html/spec.md の `## 判定`", direction: "現行のヘッダに揃える" };

/** The intent a review page is generated beside. */
export const INTENT_FIXTURE = ["## Anchor", "", "- A1: レビュー結果をブラウザで読めるようにする", "", "## やること・やらないこと", "", "- やること: review.html を書く", ""].join("\n");
