# Design

## Context

`/spirits-apply` の進行ログ (`commands/apply-log.ts`) は塊ごとに、完了タスク・編集ファイル・4 つの見出しの文を 1 行 JSON で追記する (docs/spirits-design.md §4.9)。既存の進行ログでは見出しの文は `capItem` で 320 字に切られていましたが、新規の進行ログでは全文を保存し、次の塊のシステムプロンプトの節へ渡すときだけ 320 字に切ります。run 終端の要点ブロックは `opsx-review-digest` が `harness/review/digest.ts` で実現済みで、カスタム session entry とレンダラによりモデルの文脈に入らない。`commands` 層は `host:pi-tui` を許可されている (convention-registry `registry:layers`)。

## Goals / Non-Goals

**Goals:**

- 全タスク完了時に進行ログと CLI 応答から `apply-summary.md` を機械的に書き、TUI では要点ブロックを 1 回出す。
- 完了済み change への `/spirits-apply` 再投入で同じまとめを作り直す。
- 見出しの文を進行ログに全文残し、次塊の節でのみ 320 字に切る。

**Non-Goals:**

- まとめを書く LLM run。
- `sprt-opsx-apply` のスキル本文、塊の進め方、進行ログの行のキーの変更。
- 既存の進行ログの書き換え。
- 新しいコマンド・設定項目。
- 完了後の verify・archive・sync の自動実行、git 操作。
- ブロックとファイルの見出しの母語化。

## Decisions

### Decision 1: まとめの組立と描画は `commands/apply-summary.ts` に置く

選択肢: (a) `commands/apply-summary.ts` を足し、ログと CLI 応答からの本文組み立てとブロックのレンダラを置く。(b) `apply-run.ts` に組み立てとレンダラをインラインで書く。

コスト: (a) は `commands` 層の内部にモジュールが 1 つ増える。`registry:layer-members` の `commands/` 配下に収まるため、新しい層や登録パスの追加はなく、baselines の再記録も要らない。買うものは、純変換とレンダラをループと独立にテストできることと、完了分岐と再投入の 2 出どころで同じ組み立てを共有できること。(b) は既に長い `apply-run.ts` に表示組み立てを足す。

理由: (a)。まとめは入力から文字列を組み立てる変換と描画に閉じ、ループの分岐判定を持たないため。

撤去条件: 組み立ての呼び出しが完了分岐と再投入のどちらか 1 つになり、レンダラが entry 型 1 つの登録に閉じた場合は、`apply-run.ts` へ統合して `apply-summary.ts` を撤去する。

### Decision 2: 要点ブロックは既存のカスタム entry + レンダラの機構を使う

選択肢: (a) レビュー要点 (`harness/review/digest.ts`) と同じカスタム session entry `spirits_apply_summary_transcript` とレンダラを足す。(b) 新しい entry 型を足さず `ctx.ui.notify` で出す。(c) 新しい表示機構を足す。

理由: (a)。`opsx-review-digest` が同じ機構を使い、entry は LLM の文脈に入らない (spec 完了時の要点ブロック / ブロックは次のリクエストに渡らない)。(b) の通知は一時的で Markdown を描けず、履歴にも残らない。(c) は新しい拡張点になるが、既存の機構で足りるため不採用。

描画する文字列: change 名・グループ見出し・見出しの文・`apply-summary.md` のパスは、進行ログ・CLI 応答・利用者の入力のいずれかに由来する。レビュー要点が change 名と本文を `escapeTerminalControlChars` に通すのと同じく、表示前にすべて通す。

文脈への非波及: 固定ホスト 1.10.0 の公式 artifact (`core/session-manager.js` の `sessionEntryToContextMessages`) では、通常の custom entry (`type: "custom"`) はモデルの文脈に含まれない。公開型の `appendEntry` も「not sent to LLM」と定義している。4.2 で固有の本文を持つ entry を追加し、次のリクエストの会話にその本文が無いことを回帰検証する。

### Decision 3: レンダラの登録は orchestrator の生成時に行う

選択肢: (a) `createApplyOrchestrator` の中で登録する。(b) `index.ts` で別に登録する。

理由: (a)。entry を append する層が同じ entry 型のレンダラを登録するのが、レビュー要点 (`harness/review/html.ts`) と同じ形。`index.ts` は `optional("chunked apply", ...)` で包んでいるので、ここで足りる。

### Decision 4: 進捗は CLI の追跡タスクから数える

完了数/全体は、その時点の `openspec instructions apply --json` の追跡タスクと `tasks.md` の対応 (`readTracked`) から数える。進行ログの `doneInChunk` を数えない。

理由: ログは途中の申告を含み、会話で片付いた完了を `doneOutside` として持つため、ログだけでは全体数が確実ではない。完了判定の正本は CLI の追跡タスク (spec 塊は tasks.md のグループ 1 つ)。

### Decision 5: グループごとの完了タスクに `doneOutside` を含める

グループごとの完了タスクは、そのグループの行の `doneInChunk` を行順に足し、さらに最終 CLI 状態で完了しているが `doneInChunk` に無いタスクを `doneOutside` の候補として最終状態の `groupOf` (tasks.md のラベルとグループの対応) で所属グループを決めて足す。ログに `doneOutside` が無い場合も同様に扱い、最後にラベルの重複を除く。

選択肢: (a) 最終 CLI 状態で完了しているタスクをすべて含め、最終状態の `groupOf` で所属を決める。(b) ログに記録された `doneOutside` だけを含める。

理由: (a)。ログに記録が無い手動完了もまとめから落とさないため。会話で片付いたタスクを捨てると、全タスク完了時に何を実装したかが読みにくくなる。進捗の完了数は CLI の追跡タスクから数える (Decision 4) ので、内訳に足しても合計は変わらない。ログの行のキーは変えない。

### Decision 6: 結合は空行区切り、ブロックの空項目は結合前に除く

同じグループの行が複数あるとき、ファイルに書く 4 つの見出しの文は、空の文を除いて行順に空行区切りで連結する。ブロックに出す本文は、各ログ行のテキストを結合前に、空・`None`・`なし` だけのラインを除外する。1行に複数の no-op マーカーがあっても項目は出さない。

代替: (a) 行全体が正確に `None` / `なし` の場合だけ除外する方法は、1行に複数の no-op が残る。(b) 後勝ちで 1 つのみ残す方法は前の塊の判断を失う。(c) 結合後に文字列として `None` を探すと、`None` を含む実文を誤って落とす。

### Decision 7: 変更ファイルは apply 側の局所処理で `root.path` を読み、相対化する

一覧は全行の `files` を集め、`root.path` 配下の絶対パスを `path.relative(root, file)` に変換し、相対パスと `root.path` 外の絶対パスはそのまま残したうえで、変換後の文字列で重複を除く。`root.path` は `apply instructions --json` の応答から、`apply-chunk.ts` の `readProjectRoot` で読む。

選択肢: (a) `apply-chunk.ts` に局所の `readProjectRoot` を置く。(b) `verify/change-root.ts` の `parseProjectRoot` を再利用する。(c) `shared/` に共通の読み取りを足す。

理由: (a)。`commands` 層から `verify` 層への import は `ARCH-SPIRITS-LAYER` の兄弟層の制約に反するため、同じ責務の数行の読み取りを apply 側に置く重複を、この変更では依存方向の制約を理由に許容する。(c) は共通モジュールという新しい継ぎ目を足すため不採用。`root.path` が読めない応答では相対化せず、そのまま残す。

### Decision 8: 4 つの見出しは `APPLY_SUMMARY_HEADINGS` を再利用し、固有の見出しだけを固定文字列にする

選択肢: (a) 4 つの見出しのキー・表示名・順序の対応を一箇所に集約し、`apply-log.ts`・`apply-run.ts`・`apply-summary.ts` で共有する。(b) 既存の literals と新規の mapping を並存させる。

理由: (a)。`constants.ts` の `APPLY_SUMMARY_HEADINGS` を母体とし、個別の literals を残さないため、片方だけ直しても prompt と summary がずれることはない。固有の見出しはリクエストの「固定文言の母語化はやらない」に従い英語固定にする。既存の `spirits-apply` の通知も英語固定である。

### Decision 9: 不正なログ行は skip し、有効な行を残す

選択肢: (a) フィールドの形状を検証して不正な行を skip する。(b) いずれかの不正な行で summary 全体を止める。

理由: (a)。壊れた行を個別に扱う既存の読み方と整合し、有効な履歴を失わないため。(b) は1行の破損で全文を失うため不採用。

## Risks / Trade-offs

- [既存ログの見出し文は切れたまま] → リクエストどおり書き換えない。新しい完了では全文が残る。
- [`root.path` が読めない CLI 応答] → 絶対パスを相対化せずそのまま残す。まとめは書く。
- [ブロックの entry が圧縮で描画対象から落ちる] → レビュー要点と同じで、圧縮で落ちた entry は復活しない。ファイルは残る。
- [`doneOutside` の所属が最終状態で決まる] → Decision 5 のとおり、最終 CLI 状態の `groupOf` を使うため、途中の状態では所属が変わり得る。ログに無い完了も最終 `state.tasks` から補う。
- [不正なログ行が summary 生成を止める] → Decision 9 のとおり、フィールドの形状を検証して不正行を skip し、有効な行を残す。
- [まとめファイルの書き込み失敗で既存ファイルが壊れる] → 出力先が不在なら `createRegularFileAtomically`、既存の通常ファイルなら `replaceRegularFileAtomically` を使う。失敗時は対象を変更せず、成功のブロックを出さない。
- [ログ由来の本文に端末制御文字が入る] → レビュー要点と同じく、表示前に `escapeTerminalControlChars` を通す (Decision 2)。
