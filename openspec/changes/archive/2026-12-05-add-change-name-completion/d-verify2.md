## Deep Verification Report: add-change-name-completion

- 検証対象: `5e5a5bf4731385930958a79dd76e4fb8fd12e277`（`origin/main` との基点と HEAD は同一、未コミット変更あり）
- テストコマンド: 隔離 HOME で `bash scripts/test-clean-env.sh check test`。別途、Pi 1.6.0 の実 `Editor` と `CombinedAutocompleteProvider` に現在の実装を積んで打鍵プローブを実行。CLI の応答だけを差し替えた。
- strict 検証: `openspec validate add-change-name-completion --strict` 成功
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし）
- モード: 再検証（前回: `openspec/changes/add-change-name-completion/d-verify1.md`）。前回も未コミットのため、指摘箇所と tasks 4.1–4.11 の対応箇所を再検証対象とし、それ以外は前回の結論を引き継いだ。

### 判定

**FAIL / BLOCKED — アーカイブ不可。** CRITICAL 4 件、WARNING 2 件、SPEC 2 件。全自動テストは成功したが、速い再入力で候補が古いままになり、Esc 後の最初の `/`・`@` 補完が消え、移動後の確定で引用付きファイルパスが書き換わる。手動 Tab で開いた一覧の離脱も、現行 spec と一致しない。

### 集計

| 観点 | 結果 |
|---|---|
| strict・静的検査 | 成功（Biome、スクリプトとパッケージの型検査を含む） |
| テスト | Bun 1,719 成功 / 0 失敗、132 ファイル。対象外のシェル 2 スイートは未実行 |
| 規約検査 | 実 repo の検査 6 成功 / 0 失敗。重複 ratchet は 0。検査・許可表・既存テストの弱体化なし |
| 未検証 | 判定対象内はなし |
| 要件・シナリオ | 変更の意図に反する経路は一覧・鮮度・置換の 3 要件。ほか 5 要件は前回の結論を引き継ぎ、引用付き `@` の直接要求も再確認。全 44 シナリオのうち、再検証範囲の反例は下記。対象外のシナリオを含む実質テスト数は再集計していない |
| spec 外変更 | 挙動あり 0 / なし 0。下記の回帰は既存補完の維持・鮮度・置換位置・一覧離脱の要求に対応 |
| 継ぎ目・重複 | 現差分 5 グループ、Decision あり 5 / なし 0、対価未実現 0。知識の重複は CLI 基本引数・Pi の語境界・引用開始規則の 3 グループ。いずれも design に理由あり |
| タスク | チェック済み 26/26。差分に対応はあるが、再取得・離脱・確定に反例があり、一部の完了証拠に不足あり |

指紋は開始時・判定前とも `acb0ca1ef5662d7a6e0d9fe41edad581c0399d1c6bbac1020b089d8377775ffe`。過去ログでテスト結果を補っていない。

### 継ぎ目一覧

| # | 継ぎ目と場所 | Decision / 規約 | 指摘 |
|---|---|---|---|
| N-1 | モジュール境界 `entry` → `commands/change-completion.ts`、`packages/spirits/src/index.ts:27` | 1 / ARCH-SPIRITS-LAYER | なし |
| N-2 | 既存の Pi provider 登録を利用、`packages/spirits/src/commands/change-completion.ts:158` | 7・9・10 / ARCH-PI-BOUNDARY | C-2、C-3、C-4 |
| N-3 | 既存の OpenSpec CLI に利用元追加、同 `:278` | 2・5 / ARCH-SPIRITS-LAYER | 旧 W-3 は代償を記録済み |
| N-4 | 新モジュール → ホスト公開 API（値と型）、同 `:33–35` | 1・4・7 / ARCH-PI-BOUNDARY | なし |
| N-5 | 新モジュール → 既存の共有定数、同 `:36–44` | 1・3・5・8 / ARCH-SPIRITS-LAYER | なし |

### 前回指摘との対応

| 前回 | 判定 | 根拠 |
|---|---|---|
| C-1 | 一部解消 | `%` 単独の再要求、`force`、同じ語の短縮は設計どおり。単独の `%` 要求がデバウンスで消えると同じ位置で古い候補を使う（現 C-1）。 |
| C-2 | 一部解消 | 空白を先に置き、その手前で自然に開けば Right で閉じ、Enter は送信 1 回。閉じた一覧の状態が `/`・`@` に漏れ、`force` 一覧の Right はファイル一覧に変わる（現 C-2・C-4）。 |
| C-3 | 解消 | `%fix %fix` の最初の語から End → Enter でも不変。行・列・prefix を照合する。引用付き添付へ移動した場合の別の抜け道は現 C-3。 |
| C-4 | 元の再現は解消 | `@"my folder %fix` で直接 Tab すると `%` 取得は起動せず、Pi に委譲する。引用内に移動してから古い `%` 一覧を確定すると誤挿入する（現 C-3）。 |
| W-1 | 一部解消 | 表示中の Tab、空一覧・壊れた JSON・制御文字・開き直し・遅延成功のアサーションを確認。購読失敗テストの対象はなおずれている（現 W-1）。 |
| W-2 | 一部解消 | launcher 経路と `%` 単独表示・`%dark` 確定の分離は確認。記録の右矢印は開いた一覧からの離脱を証明していない（現 W-2）。今回の独立観測で自然起動の Right は確認した。 |
| W-3 | 解消（代償を受容） | `design.md:73` に CLI 名と基本引数の重複と理由を記録。`packages/spirits/src/verify/change-root.ts:60,164` は未変更。 |
| S-1 | 解消 | `packages/spirits/src/commands/change-completion.ts:93` の `ChangeWord` は非 export。 |
| S-2 | 解消 | delta spec の `:15,43` に `%` ではファイルへ切り替えないことと `@%notes` を明記。README・利用文書・テスト・実機が一致。 |

### 実機記録の採否

`tui-verify.md:27–58` の起動コマンドは隔離 HOME を pane 内で指定して launcher を `exec` する。記録された `/proc` は `149726 …/.spirits/bin/spirits` → `149765 …/current/pi/pi -e …/current/spirits-extension.js`。残存 launcher と bundle の SHA-256 は同 `:15–19` と一致。再検証でも隔離 pane `ccIsolated2-bd408a20` の `/proc` で `192368` → `193025` の同じ親子・引数、および子の `HOME`・`PI_PACKAGE_DIR`・`SPIRITS_CODING_AGENT_DIR` が隔離先であることを確認した。したがって `-e` は launcher が組み立てた子の引数であり、直接起動の代用ではない。記録は観測した範囲で採用する。最初の再起動試行では tmux サーバから `HOME` を継承したため、その pane を閉じて観測を除外した。再検証ではモデルに送信せず、送信回数は実 Editor の `onSubmit` で測った。自分の pane のみ `kill-session` で終了し、`scripts/tmux-verify.sh check` は `clean`。

### 指摘

#### CRITICAL

- **[C-1] 速く打ち直すと、アーカイブ済みの古い候補を選べる。** 場所: `packages/spirits/src/commands/change-completion.ts:197`、`packages/spirits/test/change-completion.test.ts:974`。実 Editor で `%fix` → Esc → Ctrl+U → CLI 応答を `fix-old` から `fix-new` に切替 → 同じ位置に `%fix` をまとめて打つと、20ms のデバウンスで裸の `%` が provider に届かない。両方とも非空 `%fix` の要求となり、CLI は合計 1 回、Tab で `fix-old` を挿入した。**修正先: 実装。** 再オープンと一覧内の絞り込みを識別し、前者では再取得する。公開 API で識別できなければ、再利用条件を絞るか仕様と操作を決め直す。対象外にするなら速い再入力では古い候補が残ると明記し、現状の鮮度保証は外す。
- **[C-2] Esc で閉じた後の最初の `/`・`@` が抑止される。** 場所: `packages/spirits/src/commands/change-completion.ts:395–403`。launcher で `%` 一覧 → Esc → Ctrl+U → `/` または `@` と打つと一覧が出ない。同じ位置で再要求すると通常の一覧が出る。Esc は wrapper の `offered` を消さず、離脱のつもりで独立した要求を 1 回捨てている。**修正先: 実装。** 閉じるための抑止を直前の `%` 語を離れる更新に限り、明示的な `/`・`@` の要求は委譲する。対象外にするなら履歴に依存して初回の既存補完が消える回帰が残り、現行の不変要件では判定は変わらない。
- **[C-3] 古い `%` 候補で引用付き添付が書き換わる。** 場所: `packages/spirits/src/commands/change-completion.ts:431–451`。launcher で接尾文 ` @"my folder %fix` を先に置き、Home から `%fix` を入力して一覧を開き、End → Tab。`%fix @"my folder %fix` が `%fix @"my folder fix-timeout` になった。引用内の無条件委譲が行・列・prefix の照合を飛ばす。**修正先: 実装。** 候補の出所を先に判定し、古い `%` 候補は引用内なら無変更、実際の `@` 候補だけ委譲する。対象外にするなら添付パスの誤書き換えが残り、位置保証を維持する限り判定は変わらない。
- **[C-4] `force` 一覧の Right でファイル一覧が残り Enter が挿入になる。** 場所: `packages/spirits/src/commands/change-completion.ts:400`、delta `spec.md:16,53–56`。実 Editor で空白を先に置く → Home → `%` → Esc → Tab（複数候補）→ Right → Enter。Pi は一覧更新に `force:true` を渡し続ける。空白後のファイル一覧から `% openspec/` が挿入され、送信 0 回だった。自然起動の同手順では一覧が閉じる。**修正先: 実装・spec の整合。** 維持する契約を先に決め、閉じるなら同じ語内の再要求と語外への移動を分けてテストする。対象外にするなら Tab 起動の一覧だけファイル挿入に変わり得る例外を spec・利用文書に明記する（S-1）。

#### WARNING

- **[W-1] 登録失敗テストが購読失敗の隔離を直接検証していない。** 場所: `packages/spirits/test/extension-degradation.test.ts:415`、`packages/spirits/test/change-completion.test.ts:897`、`packages/spirits/src/index.ts:118,214`。前者は購読済みのハンドラ内で `addAutocompleteProvider` が失敗する試験。後者は層の直接呼び出しが throw することしか見ない。**修正先: テスト。** entry 経由で補完の `pi.on` だけを拒否し、他の層と補完だけの劣化通知を確認する。対象外にするなら本体の `optional` の静的確認だけが残る。
- **[W-2] `tui-verify.md` の Right の手順は一覧を開いた状態からの離脱ではない。** 場所: `openspec/changes/add-change-name-completion/tui-verify.md:131–155`、`design.md:18`、`packages/spirits/test/change-completion.test.ts:995`。H1 は初めから一覧が閉じており、テストも空白入力で閉じてから Right を押す。`.` 自体は `%` 語の許可文字。空白 → Home → `%fix` → Right なら実際に再要求が起きる。launcher で一覧が消え、同じ打鍵をした実 Editor では Enter で `%fix` を 1 回送信した。**修正先: 記録・テスト。** H1 をこの順序に置き換え、Right 前後の一覧状態を明示する。対象外にするなら現記録と回帰テストは厳密な Right の証拠にならず、今回の独立観測だけが残る。

#### SPEC

- **[S-1] Tab 起動の一覧の扱いが spec と design で異なる。** 場所: `openspec/changes/add-change-name-completion/specs/change-name-completion/spec.md:16,167–171`、`design.md:105–113,150,173`。spec は語外で閉じると例外なしに要求するが、design は `force` では閉じなくてよいとする。また Pi は Tab 後の打ち進みでも `force` を渡す。実 Editor で `%` → Esc → Tab → `fix` → Left は CLI 合計 6 回で、Tab 後の絞り込みだけで 1 回ずつ再取得する。**修正先: spec・design。** 初回の手動 Tab、一覧内の更新、語外への移動を分け、どこで鮮度と離脱を保証するかを確定する。対象外にするなら `force` 由来の更新は一回の絞り込みごとに再取得し、語外でも別一覧に移り得ると明記する。
- **[S-2] アーカイブ済みの名前を出す／出さないが矛盾する。** 場所: `openspec/changes/add-change-name-completion/specs/change-name-completion/spec.md:106–109,169,178–181`。`:169` はアーカイブされた change が「現れなければならない」と述べるが、前後のシナリオと intent は除外を要求する。**修正先: spec。** `現れてはならない` に直す。対象外にするなら矛盾する文節を削り、除外の要求は既存の未アーカイブ要件とシナリオに残す。

### 判定に数えない指摘

なし。前回 U-1/U-2 は今回の利用者決定によりスイートごと対象外。`tasks.md:38` と `tui-verify.md:371–397` を照合し、`scripts/` に差分がないことを確認した。installer は `.github/workflows/spirits-ci.yml:87–88` で実行する定義があり、tmux シェル suite は現行 workflow にない。CI の実績とは扱わず、いずれも今回実行していない。`python3` と `kill-server` は実行していない。

### 未検証の項目

判定対象内はなし。

### 意図からの照合

`intent.md` の 4 項目は 31 行（別見出しの利用者追記を含めると 32 行）、上限 60 行以下。補完・定数・登録・テスト・利用文書は Anchor または完了条件に辿れる。`verify` 層、ホスト、依存、規約は変更されていない。独立した範囲外の機能追加はない。

### verify1 との突き合わせ

verify1 のパスは今回指定されていないため省略。前回 deep レポートとの対応は上表のとおり。

### 次の手順

C-1〜C-4 を apply で解消し、Tab 起動時の契約とアーカイブ済みの除外文を確定してから再検証する。今回、コード・テスト・既存の計画文書は変更していない。