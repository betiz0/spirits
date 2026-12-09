# Proposal

## Why

`intent.md` は proposal より前に依頼の意図を固定するが、画面には出ない。propose の run は要約を答えるだけで、範囲の基準 (`intent.md` の Anchor・やること・完了条件) を確認するには利用者が `openspec/changes/<change>/intent.md` を自分で開く必要がある。run の終わりに全文をトランスクリプトへ出せば、ファイルを開かずに画面で確認できる。

## What Changes

- `opsx-propose` ステップの run の終わり (`agent_before_settle`) に、対象の `intent.md` の全文を Markdown で描画するトランスクリプト entry を TUI へ追加する (`pi.appendEntry` + `pi.registerEntryRenderer`)。(A-1, A-2, A-4)
- 対象の解決は 2 段。主は propose ステップのあいだのトップレベルの read / write / edit tool_call のうち `input.path` が `*/intent.md` のものから最後の観測値。補助は入力の第一引数が change 名のときに `openspec status --change <name> --json` の `changeRoot` から引く。(A-3)
- 表示は 1 つの propose で最初の 1 回だけ。次の propose 開始で状態をリセットする。(A-5) その判定は `/reload` をまたいで `runId` で行う: `spirits_step` のステップ記録に受理済みステップインスタンスの実行識別子 `{ step, runId }` を持たせ、新しい propose は別の `runId` を採番し、表示 entry も同じ `runId` を保つ (d-verify2 C-1)。
- 実行識別子の照合に残っていた 2 つの穴を塞ぐ。(A-5) 入力を取り消してステップに戻したときの訂正記録は、実行名が同じでも**取り消しが戻した実行の `runId`** を書き直す (d-verify3 C-1: 2 つ目の `opsx-propose` を開始確認で中止すると branch の最新記録が中止した実行を指し、`/reload` がそれを別実行として復元して同じ意図を 2 回目出していた)。実行識別子を載せない古い `spirits_step` は、その記録の永続 entry id から安定した識別子を導く (d-verify3 C-2: 復元のたびに新しい識別子を採番していたため、旧セッションでは reload のたびに再表示していた)。
- 非 TUI の保証の範囲を明確にする。(A-6) 禁止するのは**意図表示が追加する entry と、その entry に対応する `entry_appended`** だけとする。既存の `spirits_step` が RPC / print でも `runId` を載せることは対象外 (d-verify3 S-1: host は `pi.appendEntry` の entry を `entry_appended` で RPC client へ転送し、記録の data フィールドの追加はそのまま見える)。
- `intent.md` が無い・観測できない・読めないときは何も出さない (best-effort)。bash / tsrepl 経由の読みは観測しない (trigger にならない) が、名前指定の補助 (第一引数 = change 名) はこの除外の対象にしない。entry は LLM の文脈に入らず、非 TUI の run では append しない。(A-6)
- propose の入力の書き換え、新しいステップ、保存ツールは足さない。既存の意図の節と `sprt-opsx-intent` スキルの手順は変えない。(A-7)
- `opsx-intent` 仕様に表示の要件 (発火条件・対象解決・1 回だけ・best-effort) を追加する。(A-8)

## Capabilities

### New Capabilities

(無し)

### Modified Capabilities

- `opsx-intent`: propose の run の終わりに `intent.md` の全文を TUI へ出す表示の要件を追加する。発火条件 (`agent_before_settle` かつ `opsx-propose` ステップ)、対象の解決 (tool_call 観測と `openspec status` による補助)、1 つの propose で 1 回だけ・次の propose 開始でリセット、best-effort (無く・観測できなければ何もしない)、TUI 限定 (非 TUI の run は append しない、LLM の文脈には入れない)。あわせて既存の「節を足さない条件」を修正し、「変更前と同じ動き」を節と作成の手順に限定して、意図表示をそこから独立させる (同梱スキルが無効でも表示する)。

  「1 つの propose で 1 回だけ」の照合については、実行識別子で行うこと、取り消しの訂正記録が戻した実行の識別子を運ぶこと、実行識別子を載せない旧記録はその記録自体で実行を識別することを要件に含める (d-verify3 C-1・C-2)。非 TUI の禁止は意図表示が追加する entry とその `entry_appended` に限定し、既存記録の data フィールドの追加を対象外と明記する (d-verify3 S-1)。

## Impact

- コード: `packages/spirits/src/harness/intent/transcript.ts` (新規。tool_call の観測、補助の解決、entry の append、renderer の登録。観測と描画は harness/intent に閉じる。第一引数の分割と changeRoot の解析は兄弟層を直接 import せず、entry が既存の `parseCommandInput` (routing) と `parseChangeRoot` (verify) を注入して再利用する)、`packages/spirits/src/index.ts` (routing の後に既存の intent 節の登録と並んで登録し、上記の解析関数を注入)、`packages/spirits/src/constants.ts` (entry 型の定数。既存の `spirits_step` / `spirits_guard` と同じ置き場)、`packages/spirits/src/routing/phase.ts` と `packages/spirits/src/routing/register.ts` (`spirits_step` の記録に `runId` を採番・保存し、reload / 木移動 / snapshot 復元 / undo の各経路で同じ `runId` を保つ。表示のための routing 側の変更はこの識別子 1 フィールドに限る。d-verify3 の修正で、`undoInput` は訂正記録を出す条件を実行名と実行識別子の両方で判定し、`spiritsStepEntry` は `runId` を載せない記録からその entry id を源の識別子を導く。いずれも同じ識別子 1 フィールドの範囲内)。
- ドキュメント: `docs/spirits-design.md` (intent の挙動とディレクトリツリー)、`README.md` / `README.ja.md` / `README.zh.md` / `README.de-CH.md` (`sprt-opsx-intent` の説明に 1 文)。
- ホストの公開面への依存 (使う exports): `ExtensionAPI` の `on("input")` / `on("tool_call")` / `on("agent_before_settle")`、`pi.appendEntry`、`pi.registerEntryRenderer`、`pi.exec`、`getMarkdownTheme` と関連型 (`InputEvent`、`ToolCallEvent`、`AgentBeforeSettleEvent`、`ExtensionContext`、`EntryRenderer`、`CustomEntry`、`Theme`)、`@earendil-works/pi-tui` の `Markdown` component。mode gate の `EXTENSION_MODE_TUI` はホストの export ではなく `constants.ts` のローカル定数 (`"tui"`)。旧記録の識別子は `sessionManager.getBranch()` が返す各 entry の永続 `id` (`SessionEntry.id`) を源に使い、host の内部 API は追加しない。ホストのソースへの差分は 0 件のまま。
- 固定値・配布物への影響: Pi の版・artifact の sha256・ホスト名・環境変数名は変えない。同梱スキルも bundle 埋め込み本文も変えないため manifest のスキル側は変わらない。新しい設定キーも環境変数も足さない。
- テスト: `test/harness-intent-transcript.test.ts` (新規。entry の内容、重複抑止とリセット、対象解決の主・補助、非 propose ステップで出ないこと、TUI 以外のモードで append しないこと、best-effort)、`test/routing/fake-pi.ts` (FakePi に `exec` の stub)、`test/extension-degradation.test.ts` (新規登録の失敗が他層を落とさないケース)、routing 側のステップ記録を読む既存テスト (`test/routing-integration.test.ts`、`test/routing-register.test.ts` など) の記録 payload。d-verify3 の修正では `test/harness-intent-transcript.test.ts` に同名 propose を中止して `/reload` する経路と識別子の無い旧記録を 2 度復元する経路を回帰として足し、`test/routing-phase-reload.test.ts` と `test/routing-fit-gate.test.ts` の訂正記録の本数が実装と食い違っていないことを確認する。
- 外部コマンド: 補助の解決で `openspec status --change <name> --json` を実行する (best-effort。失敗・不在・timeout は何もしない)。propose 自身の openspec の実行は変えない。
- 対象外: 非 propose ステップでの表示、bash / tsrepl 経由の読みからの表示、RPC / print への entry、非 TUI セッションへの entry の永続化、`intent.md` の後付けと既存ファイルの書き換え、ストア経由の change の特別な扱い。