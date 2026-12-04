検証セッションでは保存されなかったため、apply 側で原文を保存した

## Deep Verification Report: remove-spirits-role-save

**判定: FAIL / BLOCKED。アーカイブ不可。** Pi 1.6.0 の実機で、一覧の表示が仕様と一致しないケースを 2 件確認しました。指定スイートにも未実行部分があるため、検証レポートは保存していません。

- 検証対象: `ccfad58..ccfad58` の未コミット変更すべて。追跡済み 24 ファイル、未追跡のテスト補助 2 ファイルと変更成果物。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし）。
- モード: 通常。verify1 は指定がなかったため未読・照合省略。`intent.md` なし。範囲は proposal の Why / What Changes。
- 以下の `差分 spec` は `openspec/changes/remove-spirits-role-save/specs/managed-commands/spec.md`、`design.md` と `tasks.md` は同 change 配下を指します。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | `openspec validate remove-spirits-role-save --strict` 成功 |
| 静的チェック | `bash scripts/test-clean-env.sh check` 成功。Biome と型検査 2 本 |
| Bun | `bash scripts/test-clean-env.sh -- env -C packages/spirits bun test --test-name-pattern=…`：1,659 成功、0 失敗、1 除外、131 ファイル |
| guard-integration 単独 | 同じ除外条件で 8 成功、0 失敗、1 除外。上記 Bun 件数と重複 |
| tmux-verify | `bash scripts/test-clean-env.sh tmux-verify`：115 アサーション成功、0 失敗、2 ケース未実行。初回の失敗は隔離 `PATH` に `mkfifo` がなかったためで、依存を補って再計測 |
| install | 未実行 |
| 規約検査 | 正本の `ARCH-*` 9 規約に違反なし。`architecture-conventions.test.ts` 6 成功、0 失敗 |
| 要件 | ADDED / MODIFIED の 12 件中 9 件が一致。REMOVED 5 件の専用経路は撤去済み。同期後の見込みは 39 → 35 要件、残すシナリオ名の欠落なし |
| シナリオ | 52 件中 50 件で記載どおりの挙動を確認。主な期待結果を実質的に検査する自動テストは 32/52。文書 3 件の目視確認や、実機だけで確認した結果は自動テストに算入していない |
| spec 外の変更 | 挙動変更 0 件、非挙動変更 0 件。テスト専用の境界は下表。依存・ホストピン・互換性マトリクスの変更なし |
| 継ぎ目・重複 | テスト専用の継ぎ目 3 件（Decision あり 2、なし 1）、対価未実現 0 件。新たな重複 1 件、製品コードの重複検査は 0 件 |
| タスク | 13/13 チェック済み。今回の再実行では 4.2 の全スイート成功は未確認 |
| 指摘 | CRITICAL 2、WARNING 6、SPEC 4、SUGGESTION 0 |

### 設計判断と実測

- **一覧の編集値と実効値:** Pi 1.6.0 の実機で、`normal model` を編集した直後は行と global ファイルが `compat-fake/fake-model`、閉じて再読み込みすると `status` と開き直した行は信頼済み project の `compat-fake/fake-small`。global の値はそのままでした。`role lock` だけはセッション記録が優先されます（S-2）。
- **初回作成:** spirits 同士の初回書き込みと、既存ファイルへの Pi との交互・同時書き込みは成功しました。同時書き込みでは `strace` でもロック競合と再取得を確認しました。一方、初回作成では Pi がファイル不在を見た後に他方が書く順序を作ると、そのキーが実際に失われました。Pi 1.6.0 の `dist/core/settings-manager.js:150` と `:449` が示すとおりで、既知の制約とする決定は妥当です。
- **一覧と `status`:** 「一覧は手順を名指さず status を示す」の名前は本仕様と一致し、OpenSpec が MODIFIED のシナリオ欠落を検査することも確認しました。実機では `role lock` 行に有効化手順も `status` への誘導もなく、一覧を閉じて実行した `status` に手順が出ました。名前を変える必要はありません。
- **解決後のモデル候補:** Pi 1.6.0 の `dist/main.js:429,723` を照合し、新規セッションで候補に `spirits/auto` が含まれる場合、含まれない場合、候補が空の場合、`--model` で明示した場合を実測しました。条件を**解決後の候補**で書く判断は正しく、明示指定の例外を文面に足せば実測と揃います（S-1）。
- **旧入力と移行先:** 旧入力は通常の不正入力経路に入り、RPC では `teleport` と同じ warning、print では両方の旧入力が終了コード 0・出力なしでした。TUI の `/model` → Ctrl+S は `spirits/auto` を選択して既定にでき、thinking の既定は変えません。`/thinking` の Ctrl+S は thinking の既定だけを変えました。専用の保存検査を移植しない決定にも異議はありません。

### 継ぎ目一覧

| # | 継ぎ目 | 場所 | Decision / 規約 | 指摘 |
|---|---|---|---|---|
| N-1 | テスト用のロック保持プロセス | `packages/spirits/test/fixtures/settings-writer-child.ts:32` | 5・6、タスク 2.2 / 規約違反なし | なし |
| N-2 | Pi 公開 API を使う別プロセス | `packages/spirits/test/fixtures/pi-settings-writer-child.ts:21` | 6 / `ARCH-PI-BOUNDARY` の公開面を使用 | なし |
| N-3 | 一覧・status テスト間で共有する画面ドライバーと型 | `packages/spirits/test/role-screen.ts:37,68` | 抽出を決めた Decision なし / `ARCH-SRC-DEV` 違反なし | S-4 |

### CRITICAL

- **[C-1] 振り分け無効時に、読めない strong の代替モデルが断定形で出る。** `packages/spirits/src/commands/role.ts:600,620` の `runs` を `packages/spirits/src/commands/role-panel.ts:626` がそのまま表示します。物理モデル選択中に `models.strong: 42` を設定した実機で、`if routing were in force` の後に `runs compat-fake/fake-small` と出ました。代替モデルを表示する修正自体は正しいですが、差分 spec `:189` は応答モデルの記述を仮定法にするよう要求しています。  
  **推奨（実装）:** `status` の表現は維持し、一覧だけは無効時に `would run` と描画し、その組合せをテストする。対象外にするなら仮定法の契約を正式に狭める必要があり、現仕様のままでは FAIL は変わりません。
- **[C-2] `role lock` 行が、strong の代わりに応答する実モデルを示さない。** `packages/spirits/src/commands/role-panel.ts:450–469`。物理モデルを選択、strong 未設定、normal が `compat-fake/fake-small` の状態で一覧から strong に切り替えると、ロック行に `these requests run normal` は出ますが、代替の `fake-small` は出ません。差分 spec `:156,210–213` の不一致です。この表示は基点から同じで、今回の回帰ではありません。  
  **推奨（実装）:** `role lock` 行に、共用の解決結果から代替モデルを出し、対象モデル名までテストする。対象外にするならロック行はロール名だけを示すと要件とシナリオに明記する必要があり、現仕様のままでは FAIL は変わりません。

### SPEC

- **[S-1] スコープ条件が `--model` の例外を書いていない。** 差分 spec `:62`、`README.md:134`、`README.ja.md:113`、`README.zh.md:108`、`README.de-CH.md:108`、`docs/spirits-managed-pi.md:156`。候補が `compat-fake/fake-model` だけでも、保存済みモデルと同じ `--model spirits/auto` を明示すると `spirits/auto` で始まります。`design.md:7` はこの分岐を正しく区別しています。  
  **推奨:** 解決後の候補という基準は維持し、「`--model` で明示していない新規セッション」と追記する。起動優先順位を対象外にするなら、案内とシナリオからその保証を除く。現行の断定だけを残すと誤読が残ります。
- **[S-2] project 優先の新要件が、設定値とセッションのロックを区別していない。** 差分 spec `:333–336`、`design.md:29–30`。project が `models.role: normal` を持っていても、一覧で strong をロックした後は、再読み込みした一覧と `status` がともに strong を示しました。`packages/spirits/src/commands/register.ts:155–156,484–485` が記録して復元する、既存契約どおりの挙動です。  
  **推奨:** 上書きの説明は設定値の行に限定し、`role lock` はセッション記録が優先されると明記する。ロックを新要件の対象外にする場合も、その境界を本文に書かなければ曖昧さが残ります。
- **[S-3] `models.normal` がないと最初の要求が必ず失敗する、という移行案内は広すぎる。** `tasks.md:25`、`README.md:135` と各翻訳、`docs/spirits-managed-pi.md:156`。実機で `models.normal` なし・既定ロール strong・利用できる strong 対象ありの新規セッションは、最初の要求を `fake-strong` で処理しました。`packages/spirits/src/routing/plan.ts:105–120` は normal を解決する前に usable strong を返します。  
  **推奨:** 設定の勧めは維持し、エラーは「normal が必要で、その対象を解決できない要求」に限定する。初回エラーの説明を対象外にするなら、利用可能な `models.normal` を先に設定する手順だけを残す。
- **[S-4] 共有画面ドライバーへの抽出が設計にない。** `packages/spirits/test/role-screen.ts:37,68` を、一覧テストと status テストが値・型の両方で参照します。`design.md:19–21,29–30` は既存 `driveScreen` の利用を定めますが、このファイル境界を追加する決定はありません。  
  **推奨:** テスト限定で両面を同じドライバーで駆動する理由と、公開する型の範囲を design に追記して残す。境界を対象外にして取り除くなら、画面経由の status ケースを一覧テストに置き、ドライバーをローカルに戻す。製品の挙動はどちらでも変わりません。

### WARNING

| ID・場所 | 根拠と推奨 |
|---|---|
| **W-1** `packages/spirits/test/managed-commands.test.ts:402` | spirits 同士の初回作成テストは両キーを検査しますが、今回のトレースでは両者が順にロックを取得し、競合は起きませんでした。初回の一方がロックを取った後にもう一方を進ませ、競合を観測してから解放するテストにする。対象外なら、現テストは二プロセスの結果だけを保証します。 |
| **W-2** `packages/spirits/test/managed-role-warning.test.ts:164`、`packages/spirits/test/managed-role-panel.test.ts:1408` | スコープ・モード別の通常編集の主な検査は整形関数に対して行われ、一覧→閉じる→`status` のテストには、行に `/spirits-role status` が出ないことの直接アサーションがありません。登録済みモデルを渡して実コマンドを駆動し、通常編集の TUI/RPC 通知と、一覧と `status` の役割分担を検査する。対象外なら、実機確認はありますが回帰を自動では検出できません。 |
| **W-3** `packages/spirits/test/managed-role-status.test.ts:589,627`、`packages/spirits/test/managed-role-command.test.ts:336` | 再読み込み後の settings をテストが直接代入し、古い API を使わないテストは `write` と `reload` の順だけを見ています。また `sav` / `history` の否定だけでは、別のラベルで出る保存時刻や件数を検出できません。Pi の公開 `SettingsManager.reload()` の結果を渡し、古いハンドルへのアクセスを拒否するテストと、status の項目全体の比較を追加する。対象外なら、今回の実機証拠は残りますがテスト単独の保証は部分的です。 |
| **W-4** `packages/spirits/test/managed-role-command.test.ts:149,471`、`packages/spirits/test/managed-role-panel.test.ts:761` | 省略・空参照は parser の `kind` だけ、print は fake host 上の stdout だけを検査しています。先行成功→後続失敗も、タスク 1.3 の対象パスではなく時点で全書き込みを拒否しています。通常ハンドラーで省略時の使い方と無変更を検査し、print は固定ホストの出力を検査し、後続失敗は `models.thinking.strong` だけに絞る。対象外なら、その差は今後も手動確認が必要です。 |
| **W-5** `README.md:132,136` と各翻訳、`docs/spirits-managed-pi.md:156,160`、`docs/spirits-managed-pi-design.md:15` | `/model <ref>` は**既定を**保存しませんが、Pi は `model_change` をセッションに追記します。再描画失敗は現在は行内の `not redrawn:` であり、文書のいう `status` への誘導通知はありません。また `models.role` の既定書き込みは旧 `save` の専有ではなく、基点からロック変更も行っていました。これらを現行の動作に合わせて記述する。対象外なら三つの説明の誤りが残ります。 |
| **W-6** `packages/spirits/test/managed-commands.test.ts:95`、`packages/spirits/test/managed-role-status.test.ts:57` | 実ファイル用の `patchSettings` / `patchSettingsPath` 配線が新たに二重になりました。実ファイルを使う検証を `writesTo` 側に寄せ、status 側では読み取りと表示を検査する。対象外なら、書き込み API の変更時に二箇所を合わせる必要が残ります。 |

WARNING を対象外にしても、今回の FAIL / BLOCKED は変わりません。判定に数えない指摘と、設計判断そのものへの反対はありません。

### 未検証の項目と次の手順

Python の実行はこのセッションでは、子プロセス経由も含めて禁止されています。そのため、引数なしの `bash scripts/test-clean-env.sh` は実行せず、以下を未検証としました。過去の結果は使っていません。

- `scripts/install.test.sh:211,481`：Python の HTTP サーバーが必要なため、スイート全体。
- `scripts/tmux-verify.test.sh:629,781`：`temp-and-port-released` と `check-port-residue` の 2 ケース。
- `packages/spirits/test/guard-integration.test.ts:207`：`off blocks nothing and records nothing` の 1 ケース。ガードを無効にして Python を実際に起動するため、Bun 全体と単独実行の両方で除外。

**アーカイブには進めません。** CRITICAL を apply で修正し、SPEC の文面とテスト境界を確定したうえで、Python を実行できる別の環境で未実行分を含めて再検証してください。作業ツリーは変更していません。
