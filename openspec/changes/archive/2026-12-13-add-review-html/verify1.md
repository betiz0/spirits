## 検証レポート: add-review-html

検証種別: 実装 ↔ 変更成果物 (proposal / specs / design / tasks) の一致
対象: `/home/betiz/projects/spirits` (repo-local、ストア不使用)、ブランチ `main`、未コミットの作業ツリー

### サマリー

| 観点 | 状態 |
|------|------|
| 完全性 | 19/19 タスク完了 (`taskTrackingConfigured: true`、`progress.remaining: 0`)。ADDED 10 要件・MODIFIED 2 要件すべてに実装箇所を特定 |
| 正確性 | 10/10 要件に実装証拠。46 シナリオのうち 42 を自動検査で確認、4 はブラウザ側挙動で自動検査なし (W-2) |
| 一貫性 | 問題あり (design Decision 3 の 1 点と実装が食い違う / W-1) |

スキップしたチェックはなし (タスク追跡あり、仕様に ADDED/MODIFIED あり、design.md あり)。REMOVED / RENAMED 要件はこの変更にはない。

### 完全性 — タスク (19/19)

`openspec instructions apply` の集計どおり全項目が完了。タスク文に書かれた検証も実際に見つかり、通る。

| タスク | 実装/検証の所在 |
|--------|----------------|
| 0.1 | `packages/spirits/src/shared/run-answer.ts` (`lastAssistantMessage` / `lastAssistantText`)、`shared/regular-file.ts` (`O_NOFOLLOW` + ハンドルの `stat()`)。`verify/register.ts:66,167,903` と `harness/intent/serve.ts` がその部品経由に切り替わり、自前ループは削除済み |
| 1.1 | `constants.ts` に `REVIEW_STEP_NAME` / `REVIEW_HTML_FILE_NAME` / `REVIEW_HTML_NOTICE` / `REVIEW_TARGET_UNRESOLVED_NOTICE` / `REVIEW_UPDATE_COMMAND` / `REVIEW_FENCE_MIN` / ラベル群 / `REVIEW_TEMPLATE_*`。JSDoc に「1 行目がコマンド word + change 名」「固定文が product 側にある理由 (d-verify2 W-3)」を明記 |
| 2.1 | `IntentHtmlServeRequest.page`、`SERVED_PAGES` / `SERVED_FILE_NAMES`、`requestOf()` (旧 `changeNameOf`)、`servedUrls()` (読み取り専用) — `serve.ts:71,77,83,131,210,297,308` |
| 2.2 / 4.2 / 5.2 | `test/harness-intent-html-serve.test.ts` (+135 行)、`test/harness-review-html.test.ts`、`test/review-fixtures.ts` |
| 3.1 / 3.2 | `harness/review/paste.js` + `paste.d.ts` (既定 = text 用 string、名前付き = 実関数型) + `test/harness-review-paste.test.ts` |
| 4.1 | `renderReviewHtml` / `parseReviewQuestions` / `parseMechanicalFindings` (`html.ts:109-370`) |
| 5.1 | `registerReviewHtml` の 4 購読 + `writeReviewPage` (`html.ts:518-616`) |
| 6.1 / 6.2 | `index.ts` に `optional("review html", …)` を intent html の直後で登録、`extension-degradation.test.ts` の購読数を 4/5 に更新し縮退ケースを 1 件追加 |
| 7.1 / 7.2 | SKILL.md 1.3 と選択肢の番号付き行、`bundled-skills.test.ts` の新ケース、`docs/spirits-design.md` の段落 + ツリー 2 行 |
| 8.1–8.4 | `managed-pi-build-inputs.test.ts` に本体固有の式 2 本の検査、`architecture-conventions.test.ts` 通過、`bun run check` 報告 0 件、隔離環境 full suite (下記) |

### 正確性 — 要件マッピング (10 ADDED)

| 要件 | 実装 | 検査 |
|------|------|------|
| レビュー結果 HTML の作成 | `html.ts:518-576` (input → agent_end → before_settle → settled の 4 境界)、`writeRegularFile` の `O_TRUNC` で同名上書き、`intentHtmlNoticeWithUrls` で 1 回だけ通知 | 「settle 前だけでは書かない」「中断/error で書かない」「上書きされ連番を作らない (readdir)」「URL なしの通知が 1 件」 |
| レビュー結果 HTML の対象の一致 | `input` の step gate + `parseCommandInput().firstArgument`、settle ごとに `resolveChangeRoot`、`slots.delete` (`html.ts:566`)、TUI ゲート | 第 1 引数なし (CLI 呼び出しも無い)/ CLI 解決不能 / rpc・print・json / `review.html` が既存 symlink / `intent.md` が symlink |
| 単一ファイル化とエスケープ | インライン `<style>` 1 個、`<script type="application/json">` + `<script type="module">` の 2 個、`escapeHtml`/`escapeAttribute`、`JSON.stringify().replace(/</g,"\\u003c")` | 「外部リソース参照 0 件 (src=/srcset=/href=/@import/@font-face/url()」「script 要素 2 個・閉じタグ 2 個」「`</script>`・`<img onerror>` を含んでも閉じず JSON が復元する」 |
| intent.md の表示と意図編集ページへのリンク | `html.ts` の意図セクション (あるとき `<nav><a href="intent.html">` + `<pre id="intent">`、無いとき「intent.md なし」) | 全文表示 + 相対リンク / 無し / symlink / 「書き戻しの手段が無い」(form・XHR・fetch・編集欄 0 件) |
| 判断事項の質問形式 | `questionMarkup()` (radio・最後に「自分の案」・選択肢なし Q は最初から有効な textarea・補足欄)、機械的 R の一覧、Q の後の全体指示欄、下部にレビュー全文 | radio 群 / 初期選択なし (`checked` 0 件) / 選択肢なし Q / フェンス内の `### [Q-9]`・`### [R-9]` を読まない / 推奨なし Q の保持 / 機械的一覧に要判断 R が出ない |
| 修正用の文の形 | `paste.js:116-142` (1 行目 `<command> <changeName>`)、`quote()`/`reviewFenceFor()` | 選択肢だけ / 自分の案 + 補足 (フェンスが内容より長い) / 全体指示の有無 |
| 修正用の文が伝える内容 | 選択肢名 + 説明、R-n の対象・修正の方向性、末尾の固定文 (`REVIEW_TEMPLATE_CONSTRAINTS`) | 「fixed sentences come from the caller」+ 欠落時に `TypeError` |
| 修正用の文を作るとコピー | UI: `buildReviewText()` → `#output`、`#copy`、clipboard 失敗時 `output.select()` + 促し、`kind === "nothing"` で `nothingText` | paste 側で「何も無いと nothing」「機械的 R-n だけでも text」。**ブラウザ側 4 シナリオは未検査 (W-2)** |
| レビュー結果 HTML の取得 | `serve.ts` — 2 ファイル名のみ許可、CLI を毎回問い、`readRegularFile`、`no-store`、HEAD/405 | review.html 200 + Content-Type + no-store / 書き換え後:new / 404 の集合 / クエリ付き 200 |
| レビュー結果 HTML は配信を起こさない | `servedUrls()` は `isListening()` を読むだけ (`serve.ts:210`)。レビュー側は `index.ts` 経由でそれを読むだけ | 「servedUrls は待っていないとき空で待ち受けも起こさない」「1 個の待ち受けが両ページを返す」 |

MODIFIED 2 要件:

- `opsx-intent` / 意図編集 HTML の取得の拒否 — 現行本仕様 (`openspec/specs/opsx-intent/spec.md:634`) の 5 シナリオをすべて保持したうえで新規 1 本を追加。ブロック全体置換の要件どおり、Scenario 名も維持。`validate --strict` は合格。
- `sprt-opsx-review-change` / 推奨と選択肢の形 — 既存 2 シナリオ (「対象外にする」「最小の修正を先に」) を保持し、番号付き行と引用同形見出しの 2 本を追加。SKILL.md の該当節だけが 1.3 に変わっており、frontmatter 版を assert するテストも追加済み。

### 一貫性 — design Decision

- **Decision 1** (新規 `harness/review/`、intent は拡張しない): 準拠。エスケープと JSON 埋め込みは intent と同じ書式で写され、テストが同じ規則を検証している。層は `harness` / `shared` のまま (`registry:layer-members` 通過)。
- **Decision 2** (既存サーバーの許可名を 2 つ、レビュー側は起動しない): 準拠。専用の環境変数は増えていない (`rg SPIRITS_.*REVIEW` は 0 件)。
- **Decision 4/5/6/7**: 準拠 (step gate 付きの入力観測、抽出は生成側、product 文字列は constants、同じ責務だけ `shared/` へ。`registry:cycles` 0 件のまま、`registry:duplication` 基数も不変)。
- **Decision 3**: **乖離が 1 箇所 (W-1)**。

### 重大 (Critical)

なし。

### 警告 (Warning)

1. **design Decision 3 の「スロットは `agent_settled` で成果を問わず使い捨て」を守っていない経路が 2 つある** — `packages/spirits/src/harness/review/html.ts:559-566`。
   `agent_settled` は `const runId = settledRun` が `undefined`、または `event.aborted` のときに `slots.delete(runId)` より前で return する。before_settle が `outcome !== "completed"` を記録した経路 (spec「エラーで終わった run」「Escape で中断された run」) と、settle 自体が `aborted: true` で来る経路では、run の slot (レビュー全文を含む) が Map に残る。挙動 (書かない) は仕様どおりで、影響は滞留とドキュメント不整合に限られるが、runId は `begin()` だけが採番し `restoreStep()` / `followStepRecord()` (`routing/phase.ts:489,500`) は記録された runId をそのまま戻すため、「同じ runId が再び現れて古い slot を拾う」道もゼロではない。
   **推奨**: before_settle で成否にかかわらず `runningRun()` をローカルに取っておき、settle ではそのキーを無条件に `slots.delete()` してから completed のときだけ書く (既存テスト「a run recorded as aborted or error writes nothing」はそのまま通る)。

2. **ブラウザ側シナリオ 4 本が自動検査なし** — spec `opsx-review-html` の「文を作ってコピーする」「何も無いときは文を作らない」「クリップボードが使えなければ全選択する」「回答はページに残らない」。組み立て本体 (`paste.js`) は検証済みだが、それを読む UI (`html.ts:415-470` の `REVIEW_UI_SOURCE`) の分岐そのものは検査されていない。
   **推奨**: DOM なしで確認できる形 (生成 HTML 文字列に対する検査) で `test/harness-review-html.test.ts` に最低限のケースを足す — build ハンドラが `kind === "nothing"` で `output.value = ""` と `data.nothingText` の分岐を持つこと、コピー失敗時に `select()` する分岐があること、ページが保存 API (`localStorage` / `sessionStorage`) を一切参照しないこと。`harness/intent/` も同じ型で未検査なので、入れるなら意図ページ側にも同じ検査を揃える (Decision 1 の「写した 2 箇所はテストが同じ規則で検証して揃える」という対価の説明 align)。

### 提案 (Suggestion)

1. **`writeReviewPage(cwd, …)` の `cwd` が未使用** — `html.ts:589`。呼び出し側 (`html.ts:571`) は `ctx.cwd` を渡し、関数内は `answer.changeRoot` しか使わない。シグネチャから落として呼び出しも直す (型も呼び出し形も減る)。
2. **proposal.md の Impact が `packages/spirits/src/config.ts` を still 変更先に挙げている** — `openspec/changes/add-review-html/proposal.md:32`。採用案 (Decision 2) はレビュー専用の待ち受け設定を持たず、実装でも `config.ts` は変わっていない (`git status` に現れない)。アーカイブ前に Impact の該当句を「`constants.ts`(`review.html` のファイル名・通知文・テンプレートの固定文)」だけに直す。
3. **tasks.md 8.4 の記録値が現状の計測とずれている** — タスク本文は `2102 pass / 9439 expect() calls`、今回の `bash scripts/test-clean-env.sh check test` は `2101 pass / 0 fail / 9435 expect() calls`、`Ran 2101 tests across 144 files`、summary 行 `ok - all suites passed with no spirits or pi variables in the environment` で一致 (ファイル数 144 は同一)。判定に影響しないので、記録を実測に更新するか数値そのものを落とす。

### 実行した検証

- `openspec status --change add-review-html --json` / `openspec instructions apply --change add-review-html --json` / `openspec validate add-review-html --strict` → 合格
- `bun run check`(ルート、`biome` + `tsc -p tsconfig.scripts.json` + `tsc --noEmit`) → 報告 0 件
- `bun test` 対象 8 ファイル (review html / paste / intent html serve / intent html / commands-intent-apply / extension-degradation / bundled-skills / architecture-conventions) → 186 pass / 0 fail
- `bash scripts/test-clean-env.sh check test` → check 報告 0 件、2101 pass / 0 fail / 9435 expect calls / 144 files、summary 行どおり
- 現行本仕様 (`openspec/specs/opsx-intent/spec.md`、`openspec/specs/sprt-opsx-review-change/spec.md`) と MODIFIED ブロックのシナリオ集合の突き合わせ (欠落 0)

### 最終評価

重大な問題はありません。考慮すべき警告は 2 件あります。アーカイブの準備ができました (改善点が指摘されています)。
検討すべき提案は 3 件です。W-1 は `html.ts` の settle 内の return 位置を直す小修正、W-2 は既存 intent ページと同じ形での検査追加で、どちらも他の層への波及はありません。