# Proposal

## Why

OpenSpec の apply は全タスクを 1 回の流れで続けて実行する。change が大きいと、35B-A3B・1M 級のモデルでは後半に全体への注意が薄れ、100B-A10B・256k 級ではコンパクションが頻発して全体を把握できなくなる（intent Anchor A-1）。タスクを塊に分け、塊ごとに文脈を区切って実行する入口が要る。既存の `/opsx-apply` はそのまま残し、spirits 独自のコマンドとして加える。対象ホストは現行の固定版 Pi 1.8.0 (`PINNED_PI.version`) で、使うイベントの意味は `verify/register.ts` の既存の使い方と同じ (中断 run は `agent_before_settle` を通らず `agent_end` と `agent_settled(aborted)` を通り、正常終了の判断は境界の `outcome` が話す)。

## What Changes

各項目末の (A-n) は `intent.md` の Anchor 番号。

- コマンド `/spirits-apply [change名] [追加の指示]` を加える（pi への登録名の詳細は design Decision 8）。1 語目を change 名候補として扱うのは文字級 `[A-Za-z0-9._-]`（`CHANGE_COMPLETION_WORD_CHARS` — `%` 補完と同じ級）のときだけとし、それ以外の文字を含むときは全体を追加の指示とする。一覧の読取は `commands/change-completion.ts` の既存処理と共用し、候補の実在は openspec CLI の未アーカイブ一覧との完全一致だけで決める（1 件でも別名なら自動採用しない）。語彙判定は 1 語目だけを見て、一覧そのものは補完の安全フィルタを通さない全件を読み、名前を選択する UI では安全な表示ラベルと内部名を分ける（`CHANGE_COMPLETION_NAME` は補完专用で分類に流さない）(A-2)。
- change 名を省略したときは OpenSpec の apply と同じく、未アーカイブの change が 1 件ならそれを使い、複数なら一覧から選ばせる (`ctx.ui.select`)。change 名の入力には既存の `%` 補完がそのまま効く（コマンド独自の引数補完は足さない）(A-2)。
- 塊は tasks.md の `## 番号.` グループ 1 つとし、次の塊は塊が終わるたびに openspec CLI（`instructions apply --json`）で完了状態を読み直し、Markdown の見出しへ対応付けて未完了タスクを含む最初のグループにする。読み直せない・対応付けられない場合は全部完了とせず止まる。タスクは説明文先頭の `5.5` 形式ラベルで識別する (A-3)。
- 最初の塊の直前と、塊と次の塊の間に `/spirits-clear` と同じ区切り（`spirits_clear` custom entry）を 1 本ずつ入れる。塊の文脈区切りと compaction の相互作用は既存の clear 境界と同じ規則で保ち、compaction の後も本文節と要約がモデルに渡り続ける (A-4)。
- 各塊は新しい同梱スキル `sprt-opsx-apply` を `pi.sendUserMessage("/skill:sprt-opsx-apply …", { expandPromptTemplates: true })` で拡張から起動して実行する。スキルに渡すのは change 名とその塊のタスクだけ。スキルは対象塊のタスクを実装・検証し、検証で確認できた項目だけ tasks.md のチェックを付ける。ステップは `opsx-apply` を使い、各塊は /spirits-role の opsx-apply の設定（ロール・thinking）で動く。送った塊は `before_agent_start` が**展開後の起動文**と対応して初めて開始とし、展開前テキストとの一致や時間順だけでは確認しない。起動しなかった送出を待ちとして保持せず、他の run の終端で解くこともしない。返答は `agent_end` から取り、終了・成否は settle 境界で `agent_before_settle.outcome` と `agent_settled.aborted`（既存の使い方）に分け、中断・エラーではチェックが全部付いていても次を送らない。起動前に `getCommands()` の現行読込が同梱ツリー内のファイルかを確かめ、同名の利用者版だけでは起動しない (A-5)。
- change の本文（intent.md・proposal・design・specs）、それまでの要約、追加の指示を、塊の実行中にシステムプロンプトの節（`before_agent_start` の `systemPromptOptions.sections`）としてハーネスが毎回入れる。変わらないもの（intent.md・proposal・design・specs）を先に、tasks.md・要約・追加の指示を後ろに置く。スキル本文には「本文は渡し済みで、コードは必要な所だけ読む」と書く (A-6)。
- 塊の終わりに要約を作る。ハーネスが書く分（その塊で完了になったタスク、塊の外で完了になったタスク、成功した `edit` / `write` の `tool_result` から集めた編集・作成ファイル）と、モデルが最後のメッセージに書く分（決めたこと、design から外れた点、後の塊が使う関数・型・ファイル、残った課題、未完了タスクの申告 `5.5 停止 依存 6.3` / `5.5 停止 <理由>`）を分け、項目ごとの上限を設ける。要約は手掛かり扱いで、完了判定は CLI が読み取る tasks.md のチェック状態のままとする (A-7)。
- 進行ログを change ディレクトリ内の 1 ファイルとし、塊ごとに対象グループ・完了したタスク・編集・作成ファイル・未完了の申告・追加の指示・要約を追記する。受理した新しい追加の指示は最初の塊を起動する前に記録する。追記は既存行を切り詰めない追記のみとし、リンクは追わない（`O_APPEND`+`O_NOFOLLOW`）、末尾が改行で終わらない行は行区切りを補う。必要な追記が書けなければ通知して次の送出を止める。読み直しは全行を走って最終行の種類と独立に最新の指示・要約を復元し、次の塊の選択は現在のチェック状態から行う（追加の指示なしの再実行は前回の指示を使い、あれば置き換える）(A-8)。
- 次塊への進行: 塊のタスクが全部完了したら自動で次へ進み、全タスク完了で終了を知らせる。未完了が残ったとき・中断されたときは止まって待ち、利用者が会話で片付けたら要約の 1 行を追記してから次へ進む。待機と実行を解くのは、別の入口が受理した開始（同じ step 名 `opsx-apply` でも通常の `/opsx-apply`・OpenSpec apply スキルを含む）と手動の `/spirits-clear` だけに限る。`/spirits-apply` の再投入は解除ではなく、対象解決の前に断って既存の状態（待機・実行）を変えない。継続は同じセッション・分岐に限る（分岐移動・セッション切替では状態を捨てる）。`/spirits-intent-apply` は解除しない (A-9)。
- **追加しない**: 未完了タスクの次塊への持ち越し、グループの結合・分割や塊の大きさ・開始位置を指定する引数、新しい role の設定項目、既存 `/opsx-apply` と OpenSpec apply スキルの変更、完了後の verify・archive・sync の自動実行、git の操作、tasks.md の並べ替え、推論エンジンキャッシュの確認・計測（intent「やらないこと」）。

## Capabilities

### New Capabilities

- `spirits-apply`: 塊分割 apply コマンドの全面。コマンド文法と change 名解決、`## 番号.` グループによる塊化と読み直し、/spirits-clear と同じ区切り、同梱スキル sprt-opsx-apply の拡張起動、システムプロンプト節としての change 本文・要約・追加の指示の供給、塊終了時の要約生成（ハーネス分とモデル分）と未完了申告、進行ログ 1 ファイルと再実行時の組み直し、自動継続・待機・解除の判定。

### Modified Capabilities

- `dual-model-routing`: 要件本文からステップ表を同じ要件内のシナリオへ移し、その `opsx-apply` の開始コマンドに `/skill:sprt-opsx-apply` を末尾へ加える（同じステップが別の入口から開かれる既存規則の続きで、厳格検証の警告も消える）。塊の合間に開くステップの同一性と、待機を止める「別の step を始めた」の判定が同じ表を正とすることを確認事項として載せる。

## Impact

- コード (新規): `packages/spirits/src/commands/` 直下の `apply-resolve.ts`（入力文法と change 解決）・`apply-chunk.ts`（塊組み立てと完了状態の対応付け）・`apply-log.ts`（進行ログ）・`apply-prompt.ts`（節注入）・`apply-run.ts`（オーケストレーター）。新しいディレクトリは作らず既存レイヤ `spirits:commands` のままなので、`registry:layer-members` は変えない。openspec CLI の一覧読取は `commands/change-completion.ts` の既存処理を使い、所在解決は entry (`index.ts`) が既に持つ注入関数を流用する（新規 deps フィールドなし）。
- コード (既存の改修): `packages/spirits/src/constants.ts`（`COMMAND_SPIRITS_APPLY = "spirits-apply"`、ステップ表 `opsx-apply` の starter 末尾追加、分類用の語彙定数、節名・ログ名・申告語・上限などの固定値）、`packages/spirits/src/harness/bundled-skills/definition.ts` + `sprt-opsx-apply/SKILL.md`（新規同梱スキル。`openspecPromptSources()` の先頭 skill starter が `openspec-apply-change` のまま変わらないことをテストで固定）、`packages/spirits/src/commands/register.ts`（`registerCommand("spirits-apply")` と orchestrator の受け口）、`packages/spirits/src/index.ts`（orchestrator を new してコマンド登録・節ハンドラ・既存の所在解決を結ぶ）、`packages/spirits/src/shared/regular-file.ts`（進行ログの追記関数: `O_APPEND`+`O_NOFOLLOW`、末尾行が改行で終わらなければ行区切りを補う）、`packages/spirits/src/commands/change-completion.ts`（一覧読取を export して apply と共用。既存の補完テストは変えない）。
- ステップ表の镜像: `packages/spirits/test/constants-steps.test.ts` と `dual-model-routing` spec 表の照合が通ること。
- ホストの公開面への依存: `ExtensionAPI.registerCommand`、`sendUserMessage`（`expandPromptTemplates`）、`before_agent_start` の `systemPromptOptions.sections`、`agent_end`（回答取得）、`agent_before_settle.outcome` と `agent_settled.aborted`（終了・成否の判定。`verify/register.ts` の既存の使い方と同じ）、塊の起動確認としての `before_agent_start`、`getCommands()` の `source` / `sourceInfo.path`（同梱版の所在確かめ）、`tool_result`、`appendEntry`（clear 境界の既存 custom entry 型）、`session_shutdown`、`pi.exec`（openspec list / status / instructions apply）、`ctx.ui.select` / `notify`。`input` は結果を返す形で使わない。ホストのソース差分は作らない（差分 0 件を維持）。
- テスト: 新規 suite（文法解釈・change 解決の分岐・塊組み立てと完了状態の対応付け・節の内容と順序・要約と申告の解析・進行ログの追記と再開・正常進行・待機と中断と解除）をフェイク host で。`bundled-skills` の一覧テストに 1 件追加し、既存の `test/constants-steps.test.ts`・`test/managed-commands.test.ts`（登録コマンド集合）・`test/extension-degradation.test.ts`（ハンドラ購読数）の期待値を更新する。実 `openspec` は呼ばない。
- ドキュメント: `docs/spirits-design.md` の commands ツリーと README / README.ja のコマンド一覧に `/spirits-apply`（`%` 補完で change 名が入る旨と、`SPIRITS_BUNDLED_SKILLS=0` では動かない旨）。
- 固定値・配布物: 新設の固定値は `constants.ts` に集約。新規リリース資産なし。依存パッケージの追加なし。
- 提出対象: この変更の差分は apply 関連の追加と、その配線に必要な既存ファイルの改修に限る。別のセッションが置いた `.pi/` → `.agents/` の移行プロンプトや `/opsx-*` の各プロンプト・テスト・文書はここに取り込まない。
- 知らせの届け先: 進行・停止・終了の知らせは対話では通知 UI、それ以外のモード (print / JSON) では stdout の形式を変えない場所 (stderr) に出す。
