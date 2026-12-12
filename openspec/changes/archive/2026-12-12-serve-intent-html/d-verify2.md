## Deep Verification Report: serve-intent-html

- 検証対象: `4e8be55624a48c9c2c80177e2f68bbace4d8f531..4e8be55624a48c9c2c80177e2f68bbace4d8f531`（`main` との merge-base、未コミット変更: あり。前回と同じ HEAD に別変更が混在）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh` の `check`、`test`、`install`、`tmux-verify` を個別実行（Bun 1.4.2）。同じ環境で対象 5 ファイルと規約 2 ファイルを個別に再実行。
- strict 検証: `openspec validate serve-intent-html --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: あり。別変更による `verify → host:pi-tui` の許可。所属・循環・重複の基数は不変）
- verify1 レポート: なし（今回の引数指定なし）
- モード: 再検証（前回: `openspec/changes/serve-intent-html/d-verify1.md`）。前回は未コミット状態で、HEAD だけでは前回との差分を特定できない。前回の指摘箇所と、追加を確認できたテスト・改訂を確認できた成果物を再検証し、それ以外の結論は前回から引き継いだ。

### 判定

**FAIL / BLOCKED — archive 不可**（CRITICAL 2 件、SPEC 1 件、WARNING 1 件、未検証 0 件）。前回の 8 件中、5 件解消、1 件が一部解消、1 件が未解消。残る 1 件は前回 W-1 の扱いに含めず、下の表に全件を個別に記載する。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 2056 成功 / 0 失敗（142 ファイル）、installer 97 / 0、tmux-verify 185 / 0。対象の再実行 136 / 0（5 ファイル、全体と重複）。Biome と scripts/package 型検査も成功 |
| 規約検査 | 84 成功 / 0 失敗（全体に含まれる実ツリーの検査 7 件とフィクスチャ 77 件を再実行）。正本の SHALL 9 規約を確認 |
| 未検証 | なし |
| 要件 | 意図どおり 8 / 全 10（非通常ファイルの拒否 C-3、propose の通知条件 S-4） |
| シナリオ | 挙動を確認 36 / 全 38、テストが実質的 25 / 全 38。未確定の 2 件は propose の URL 有無。C-3 は通常ファイルの拒否要件全体に対する指摘で、明示シナリオのディレクトリ・symlink は実テストで 404 |
| spec 外の変更 | 挙動変化あり 1 群 / なし 0 群（検証レポート表示と連動差分） |
| 継ぎ目 | 対象実装 8 件（Decision あり 8 / なし 0）、対価が未実現 0 件。別変更の継ぎ目は下記 |
| 重複 | 新たな重複 0 件。`ARCH-DUP` 0 群、通知合成は propose と apply で共有 |
| タスク | チェック済み 11 / 全 11。4.2 の競合時 HTML の確認は W-1 に記載 |

### 前回指摘の再検証

| 前回 ID | 状態 | 今回の根拠 |
|---|---|---|
| C-1 | 解消 | `packages/spirits/src/harness/intent/serve.ts:210–230` は最終要素を `O_NOFOLLOW` で開き、同一ハンドルで通常ファイルか判定して読み、`finally` で閉じる。以前のパス再解決は無い。静的 symlink の 404 と通常ファイルの 200 は実ソケットで成功。別の非通常ファイルの経路は C-3 |
| C-2 | 未解消 | `packages/spirits/src/verify/register.ts:1085–1089,1146–1155` と未追跡の `packages/spirits/src/verify/transcript.ts:72–95` はまだ基点外の差分。対象の配信差分だけには分離されていない |
| W-1 | 一部解消、残りは未解消 | `packages/spirits/test/harness-intent-html.test.ts:603–632` が propose → 実 GET 200 と同じ通知の複数 URL、`packages/spirits/test/commands-intent-apply.test.ts:415–482` が初回 apply → 実 GET、競合と通知、`packages/spirits/test/harness-intent-html-serve.test.ts:409–429` が競合解消後も再試行しないことを確認。propose の実 bind 失敗時の書き込み・通知と、競合時 apply の HTML 保持の直接検査は残る |
| W-2 | 解消 | `packages/spirits/test/harness-intent-html-serve.test.ts:285–310` は resolver が解決する `empty-change` のディレクトリを作り、HTML を置かずに実 GET 404 を確認 |
| W-3 | 解消 | `packages/spirits/src/commands/register.ts:558–568` が TUI のときだけ委譲。`packages/spirits/test/commands-intent-apply.test.ts:493–509` が RPC で呼び出し 0 とパスなしの従来の成功通知を確認 |
| S-1 | 解消 | 差分 spec `:189–215` が apply の初回成功・bind 失敗・使えるホストなし・HTML の再生成失敗を区別する。初回成功は実サーバーで通知と書き直したページを確認 |
| S-2 | 解消 | 差分 spec `:104–131` と design Decision 2 は空のアドレスだけを既定に戻し、非空で bind が失敗した場合は広げない。config と実 bind 失敗のテストが成功 |
| S-3 | 解消 | `design.md:29–49` が、2 つの兄弟層で共有する機能固有の型・通知合成と撤回条件を明記した。`shared` は listener の状態や寿命を持たない |

### シナリオの照合

表のテスト数は、そのシナリオの結果を実質的に検査するもの。設定値だけ・スタブ通知だけ・ファイルの一方だけの確認は、欠けた外部結果まで検査したとは数えない。

| 差分 spec の要件（開始行） | 挙動確認 / 全 | 実質テスト / 全 | 今回の主な証拠・留保 |
|---|---:|---:|---|
| 起動（5） | 5/5 | 3/5 | 実 propose 起動、書く前の接続拒否、2 change を同じ listener で返す。非 TUI と失敗時の run/書き込みは経路を分けて確認 |
| 取得（36） | 5/5 | 5/5 | 通常ファイル、HEAD、ヘッダー、更新、クエリ、不変を実ソケットで確認 |
| 取得の拒否（67） | 5/5 | 5/5 | 未解決・欠落・別パス・ドット区分・ディレクトリ・symlink を確認。通常ファイル以外への一般化は C-3 |
| メソッドの拒否（95） | 1/1 | 1/1 | POST/OPTIONS の 405 と両ファイル不変 |
| 待ち受け（104） | 4/4 | 1/4 | 既定と不正ポートは config と listen の接続を追跡、実 bind テストは既定固定ポートを使わない。指定 IP の待ち受け先の限定はコードで確認。bind 拒否で広がらないことは実ソケット |
| 待ち受け失敗（133） | 2/2 | 0/2 | 1 回通知・別ポートなし・再試行なしは実 listener、実 apply で成功通知は確認。書き込みと全結果を同一経路で確認するテストには W-1 の不足 |
| 終了（150） | 2/2 | 2/2 | fake host の shutdown を受けて実ポートを閉じる。子プロセスは明示 close なしで終了 |
| URL のホスト（165） | 3/3 | 1/3 | 複数 IPv4 は実 propose の同一通知。特定アドレスとホストなしは実 listener と通知を分割して確認 |
| apply の通知（189） | 4/4 | 2/4 | 初回の実 GET と HTML 失敗時の起動なしを確認。すでに起動した場合の通知は依存を注入、競合時は HTML の保持を直接読まない |
| HTML 作成（218） | 5/7 | 5/7 | 本仕様 `openspec/specs/opsx-intent/spec.md:317` の既存要件・シナリオはすべて保持。URL 追加の 2 シナリオは S-4 |

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `serve.ts` の生成境界・entry から一つのサーバーを提供 | 境界・抽象型 | `packages/spirits/src/harness/intent/serve.ts:42–62,93`、`packages/spirits/src/index.ts:264–304` | 1 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN | なし |
| N-2 | `node:http` と固定ファイルの読込 | 境界 | `packages/spirits/src/harness/intent/serve.ts:26–30,187–246` | 1 | ARCH-RESOLVE | C-3 |
| N-3 | 既存の CLI resolver と `ChangeRootAnswer` の注入参照 | 境界 | `packages/spirits/src/harness/intent/serve.ts:38–45,203`、`packages/spirits/src/index.ts:249–268` | 1 | ARCH-SPIRITS-LAYER | なし |
| N-4 | 環境設定のキー・型・reader | 境界・抽象型 | `packages/spirits/src/config.ts:125–151` | 2 | ARCH-SPIRITS-LAYER | なし |
| N-5 | `session_shutdown` の購読・休眠ハンドル | 拡張点 | `packages/spirits/src/harness/intent/serve.ts:260–274`、`packages/spirits/src/index.ts:262–269` | 3 | ARCH-PI-BOUNDARY | なし |
| N-6 | `node:os` のアドレス列挙と注入 | 境界・拡張点 | `packages/spirits/src/harness/intent/serve.ts:28,47–53,331–342` | 5 | なし | なし |
| N-7 | 二つの書き込みから通知への接続と apply 成功結果の change 名 | 境界 | `packages/spirits/src/commands/intent-apply.ts:76,253–258`、`packages/spirits/src/commands/register.ts:557–568`、`packages/spirits/src/harness/intent/html.ts:343–354` | 1・5 | ARCH-SPIRITS-LAYER | W-1 |
| N-8 | `shared/intent-html-serving.ts` の型と通知合成、既存定数層への参照 | 境界・抽象型 | `packages/spirits/src/shared/intent-html-serving.ts:13–50` | 1 | ARCH-SPIRITS-LAYER、ARCH-CYCLE | なし |

別変更の `verify` → transcript、renderer 登録、`agent_before_settle` 購読、`verify` → `host:pi-tui` は `show-verify-report-at-run-end` の設計に対応するため、当該 change の未計画の継ぎ目には計上しない（混在自体は C-2）。規約許可変更とフィクスチャ更新はこの別変更で説明される。テストの skip・削除、依存追加、ホストソース変更は見つからなかった。

### 指摘

#### CRITICAL

- **[C-2] 別変更の検証レポート表示が、引き続き対象の差分に混在する**
  - 場所: `packages/spirits/src/verify/register.ts:1085–1089,1146–1155`、`packages/spirits/src/verify/transcript.ts:72–95`、`docs/architecture/convention-registry.md:35`
  - 根拠: 明示保存したレポートの終端表示が基点にないセッション記録と表示を増やす。関連する購読数テスト・同梱スキル・規約差分も同じツリーに残る。`serve-intent-html` の Anchor 4 に該当する別機能で、基点との全差分で挙動を変える spec 外変更に当たる。
  - 満たされていない条件: 検証・archive 対象の差分は、`serve-intent-html` の成果物に辿れる変更だけを含まなければならない。
  - 修正先: 実装（差分の分離。別変更の削除ではない）
  - 推奨: 別変更はその所有側に保持し、対象差分のみを検証できるブランチまたはワークツリーを用意する。別変更を対象外にするとは差分を分離することであり、混在を残したまま集計から除くだけでは判定は変わらない。

- **[C-3] 非通常ファイルの判定に到達する前に open が待つ可能性がある [要確認]**
  - 場所: `packages/spirits/src/harness/intent/serve.ts:214–226`、`openspec/changes/serve-intent-html/specs/opsx-intent/spec.md:67–70`、`packages/spirits/test/harness-intent-html-serve.test.ts:316–326`
  - 根拠: C-1 の修正は正しいが、`O_RDONLY | O_NOFOLLOW` で `open` を待ってから `stat` する。Linux の通常のファイル API では、名前付きパイプ（FIFO）の読み取り専用 open は書き手を待つことがあり、この順では非通常ファイルが 404 になる前に要求が止まり得る。テストはディレクトリと symlink のみで、Bun 1.4.2 でこの経路を実測していない。
  - 満たされていない条件: 通常ファイルかの判定は、非通常ファイルの入出力相手を待たず、404 を返せなければならない。
  - 修正先: 実装
  - 推奨: 最終要素のリンク非追従を保ったまま非ブロッキングで open し、同じハンドルで通常ファイル判定・読込・解放を続ける。対象外にするなら対応するファイル種別の保証を狭める spec 判断が必要で、現状の文言のまま対象外にすると 404 保証が残り、判定は変わらない。
  - 要確認: 修正時に、対象の Linux/Bun で非通常ファイルが待たずに拒否され、通常ファイルと symlink の既存結果も変わらないことを回帰テストで確認する。

#### WARNING

- **[W-1] 実 listener との結合は増えたが、失敗後の HTML 保持の検査が不完全**
  - 場所: `packages/spirits/test/harness-intent-html.test.ts:634–643`、`packages/spirits/test/commands-intent-apply.test.ts:458–482`、`openspec/changes/serve-intent-html/tasks.md:21–22`
  - 根拠: propose の「URL なし」は空配列を返すスタブで、実 bind 失敗でも HTML とパスが残ることを一緒に検査しない。apply の実競合テストは `intent.md` と通知を読むが、再生成した `intent.html` を読まない。コードは両経路とも HTML 書き込み後に起動を試し、bind 失敗で元に戻さない。前回不足の成功結合・複数 URL・競合解消後の非再試行は検査済み。
  - 修正先: 実装（テスト）
  - 推奨: 既存の競合 apply テストで書き直した HTML を読み、編集内容を確認する。propose にも実競合時のファイル・パス通知・URL なしを同時に確認するケースを足す。対象外にすると失敗時の配線の退行は分割テストだけでは拾えないが、今回の FAIL / BLOCKED は変わらない。

#### SPEC

- **[S-4] propose の URL 条件が、起動前と起動失敗、ホストの有無を区別しない**
  - 場所: `openspec/changes/serve-intent-html/specs/opsx-intent/spec.md:5–9,165–172,224–225,252–260`、`packages/spirits/src/harness/intent/html.ts:343–354`
  - 根拠: 初回 propose は run が確定する直前には未配信だが、書き込み後に空きポートで起動すれば同じ通知に URL が入る。「配信は始まっていない」を事前条件にするシナリオは同じ場合に URL なしとも読める。また「配信できているときは URL を含める」と、利用可能な IPv4 が無ければ起動成功でも含めない要件が衝突する。apply 側では S-1 の修正により両方を区別済み。
  - 修正先: spec
  - 推奨: propose も「書き込み後の起動試行を終えた時点で、配信中かつ URL 用ホストがあれば URL を足す」と定義し、未起動からの成功・起動失敗・ホストなしを矛盾なく分ける。propose の URL を対象外にするなら通知要件・起動時の通知範囲・実装を揃えて外す必要があり、初回 propose でブラウザ用 URL を案内できなくなる。文言を残したまま対象外にしても BLOCKED は変わらない。

#### SUGGESTION

なし。

### 判定に数えない指摘

- **[X-1] PC・Android・podman の到達性**（参考: WARNING / 置き理由: 次の候補）
  - 場所: `openspec/changes/serve-intent-html/tasks.md:29–32`
  - 理由: 実環境での到達性は利用者の Workflow follow-up で、チェック済みの実装タスクではない。tmux の補助スクリプトのテスト成功は別マシンからの接続を証明しない。
  - 推奨: 利用者の LAN/VPN と podman のポート公開で通知の URL を開く。対象外にするなら利用者ネットワークでの到達性は未測定のままで、今回の判定は変わらない。

### 未検証の項目

環境に拒否された必須スイートはなし。`suite-run.log` は使用していない。C-3 は静的な経路上の指摘で、既存スイートの実行拒否ではない。

### 意図からの照合

- 辿れる: listener・拒否・終了は Anchor 1、IP と通知・README は Anchor 2、環境設定と bind 失敗時の挙動は Anchor 3。shared の契約は既存層の中に留まり、HTML 本文・apply の判定・書き戻し内容は変えない。
- 範囲外: 終端での検証レポート表示は Anchor 4 から辿れない（C-2）。
- 行数: 5 + 22 + 5 + 1 = **33 / 60**。原文の localhost/SSH 転送より、後の訂正を反映した Anchor 2・3 を採用。

### verify1 との突き合わせ

今回の引数に verify1 の指定がないため省略。前回の深い検証との突き合わせは上表に記載した。

### 次の手順

1. archive せず、別変更の差分を分離し、非通常ファイルの拒否を修正する。
2. S-4 の通知契約を決め、差分 spec に反映する。初回 propose に URL を出す意図を維持するなら、apply と同様に起動試行後で条件を判定する。
3. 更新後に、このレポートを指定して再検証する。

### 修正指示

- **[C-2]** `packages/spirits/src/verify/register.ts:1146`：検証レポート表示をその所有変更に保持し、意図 HTML の配信と通知だけの差分を検証できる状態にする。
- **[C-3]** `packages/spirits/src/harness/intent/serve.ts:214`：通常ファイルの判定前に非通常ファイルの入出力を待たない open にし、リンク非追従・同一ハンドルでの判定と読込・確実な解放を保つ。
- 利用者が判断済みの未解消 SPEC はなし。