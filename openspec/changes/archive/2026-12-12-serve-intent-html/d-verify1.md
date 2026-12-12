## Deep Verification Report: serve-intent-html

- 検証対象: `4e8be55624a48c9c2c80177e2f68bbace4d8f531..4e8be55624a48c9c2c80177e2f68bbace4d8f531`（`origin/main` との merge-base。未コミット変更: あり。別変更の差分が混在）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh check`、`test`、`install`、`tmux-verify` をそれぞれ実行（Bun 1.4.2）
- strict 検証: `openspec validate serve-intent-html --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: あり。別変更の `verify → host:pi-tui` の許可。所属表・循環・重複の基数は不変）
- verify1 レポート: `openspec/changes/serve-intent-html/verify1.md`（独立検証後に参照）
- モード: 通常

### 判定

**FAIL / Do not archive — BLOCKED**（CRITICAL 2 件、SPEC 3 件、WARNING 3 件、未検証 0 件）

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 2050 成功 / 0 失敗（142 ファイル）、installer 97 / 0、tmux-verify 185 / 0。`bun run check` は Biome、scripts/package 型検査すべて成功 |
| 規約検査 | 7 成功 / 0 失敗（全テストに含む）。9 件の SHALL 規約を検査。ホストのパッケージ/lockfile の変更なし |
| 未検証 | なし |
| 要件 | 意図どおり 7 / 全 10（取得の拒否・待ち受け・apply の通知は指摘あり） |
| シナリオ | 挙動を確認 35 / 全 36、テストが実質的 23 / 全 36。未一致 1 件は「配信できていないときは成功の通知に URL が無い」の初回 apply の条件。実質的の計数は、該当する外部結果まで既存テストが検査するもの。手動観測は別記 |
| spec 外の変更 | 挙動変化あり 1 群 / なし 0 群（対象外の検証レポート表示。実装・規約・テスト・文書を一群として数えた） |
| 継ぎ目 | 対象実装に追加 8 件（Decision どおり 7 / 形の相違 1）、対価が未実現 0 件。混在した別変更の継ぎ目は別記 |
| 重複 | `ARCH-DUP` 0 群。新規の独立した処理の重複なし。同じ通知書式は 2 経路で共有 |
| タスク | 完了 11 / 全 11。全項目に実装・文書・検証コマンドを確認。4.1 の settle 購読の純増は別変更による |

### シナリオの照合

| 要件（差分 spec 行） | 確認した経路 | 実質的な既存テスト |
|---|---|---:|
| 起動（5–34） | `index.ts:264–304` の単一インスタンスを、propose の `agent_settled` と apply の HTML 書き込み成功が共有。`serve.ts:171–184` は非 TUI を拒否し、起動中の Promise も共有。最初の書き込み前は bind しない。失敗時は HTML 書き込みの後で空の URL 一覧を返す | 2/5。待ち受け前・再利用は実ソケット。propose→GET、モード別 apply→実ポート、bind 拒否→書き込みの維持は分割テスト（W-1） |
| 取得（36–65） | `serve.ts:187–231`。GET と HEAD は同じ解決とファイルを使い HEAD は本文なし、GET ごとに新規解決・読込。クエリを無視し `no-store` | 5/5。実ソケットで本文・状態・ヘッダー・再読込・ファイル不変を確認 |
| 拒否（67–93） | `serve.ts:201–221,268–299`。不一致のパス・解決不能・欠落・ディレクトリ・静的 symlink・親ディレクトリ区分は 404。ファイル入れ替えに対する保証には C-1 | 4/5。欠落のみ自動テストなし。追加の普通の GET で、実 CLI が解決できるが `intent.html` が無い `serve-intent-html` と、実 CLI が解決できない名前が両方 404、正規ファイルの対照が 200 と観測した |
| メソッド拒否（95–102） | `serve.ts:189–198` はファイル解決前に拒否。POST / OPTIONS ともに 405 | 1/1。`intent.md` と `intent.html` の不変も比較 |
| 待ち受け（104–123） | `config.ts:141–151` の既定・ポート範囲判定を `serve.ts:113–133` の `listen({host, port})` へ渡す。指定 IP は直接渡す。空でない無効アドレスの契約は S-2 | 0/3。設定値のテストはあるが、既定の組・不正ポートの bind を実ソケットで観測せず、特定 IP のテストは URL の一致を観測し別インターフェイスで待たないことは確認しない |
| ポート使用（125–140） | bind 拒否を失敗状態に保持し、警告 1 回・空の URL 一覧・別ポートを試さない。2 回目も即時に戻る | 0/2（書き込み通知まで通るシナリオとして）。実ソケットの競合、返却 URL 無し、警告 1 回、相手側の既存応答は単体で確認。2 回目は競合を解消してから試してはいない（W-1） |
| 終了（142–155） | `serve.ts:156,239–260,302–306`。`unref` と `session_shutdown` の `close`。実ソケットと子プロセスで確認。追加の通常の keep-alive 接続後に `close` が完了することも観測 | 2/2。購読の実行は fake host、ポート解放と子の終了コードは実測 |
| URL ホスト（157–179） | `serve.ts:107–110,163–168,315–332`。既定時は非内部・非ループバックの IPv4 を重複除去。指定 IP のみ・実ポート・空の一覧も確認。`shared/intent-html-serving.ts:48–50` は複数 URL を同じ通知に連結 | 0/3（実通知まで通るシナリオとして）。サーバー単体が三条件の返却値を、propose/command 側が注入した URL の通知を検査（W-1） |
| apply の通知（181–199） | `commands/intent-apply.ts:240–258` と `commands/register.ts:556–576`。成功時だけ配信を呼ぶ。HTML 再作成失敗は別の警告。初回起動の前後で「配信していない」の意味が異なる（S-1） | 2/3。配信時の通知・HTML 再作成失敗は期待そのものを検査する。非配信の stub は初回起動可能な状態を表していない |
| HTML の作成（203–245） | `harness/intent/html.ts:332–393` が従来の settle・対象の一致・書き込みを維持し、通知に URL を追加。差分 spec の既存文と 5 シナリオは本仕様 `openspec/specs/opsx-intent/spec.md:317–347` から欠落なし | 7/7。パス・回数、abort/error、settle 前、apply 後の再生成、通知への URL の有無。URL を出力する通知の検査は配信依存を注入 |

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `serve.ts` と entry からの登録・共有注入。`createIntentHtmlServer`、`IntentHtmlServer`、`IntentHtmlServerOptions` の生成境界 | 境界・抽象型 | `packages/spirits/src/harness/intent/serve.ts:42–62,92,256–265`、`packages/spirits/src/index.ts:264–304` | 1 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN | なし |
| N-2 | HTTP/Bun 組み込みと固定ファイルの読み取り（fs/path） | 境界 | `packages/spirits/src/harness/intent/serve.ts:26–40,113–133,187–231` | 1 | ARCH-RESOLVE | C-1 |
| N-3 | 既存 CLI 解決関数の HTTP からの注入呼び出し、`ChangeRootAnswer` 型の参照 | 境界 | `packages/spirits/src/index.ts:250–267`、`packages/spirits/src/harness/intent/serve.ts:38–44,203–207` | 1 | ARCH-SPIRITS-LAYER | なし |
| N-4 | `config.ts` の `IntentHtmlListen` / `readIntentHtmlListen` と環境キー | 境界・抽象型 | `packages/spirits/src/config.ts:125–151`、`packages/spirits/src/harness/intent/serve.ts:31,113–114` | 2 | ARCH-SPIRITS-LAYER | S-2 |
| N-5 | `session_shutdown` 購読、失敗時の休眠ハンドル | 拡張点 | `packages/spirits/src/harness/intent/serve.ts:256–265`、`packages/spirits/src/index.ts:264–268` | 3 | ARCH-PI-BOUNDARY | なし |
| N-6 | `node:os` によるインターフェイス列挙・`listAddresses` の注入 | 境界・拡張点 | `packages/spirits/src/harness/intent/serve.ts:28,47–53,321–332` | 5 | なし | なし |
| N-7 | propose と apply への URL 合成接続。既存の apply 結果に `changeName` を載せて登録面へ渡す | 境界 | `packages/spirits/src/commands/intent-apply.ts:77,253–258`、`packages/spirits/src/commands/register.ts:556–569`、`packages/spirits/src/harness/intent/html.ts:344–355` | 1・5 | ARCH-SPIRITS-LAYER | W-3 |
| N-8 | `shared/intent-html-serving.ts` を新設し、`ServeIntentHtml`、`IntentHtmlServeRequest`、`IntentHtmlNoticeLevel`、通知合成を公開。serve、html、commands がこのモジュールを参照し、同モジュールは constants を参照 | 境界・抽象型 | `packages/spirits/src/shared/intent-html-serving.ts:13–50`、`packages/spirits/src/harness/intent/serve.ts:39`、`packages/spirits/src/harness/intent/html.ts:42`、`packages/spirits/src/commands/register.ts:24` | 1 と形が異なる | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN、ARCH-CYCLE | S-3 |

混在した別変更の継ぎ目: `verify/register.ts:117,1092–1106,1141–1160` から新規 `verify/transcript.ts` への依存、表示用 options/data 型、`ReportSaver` 側から表示用状態への注入、host の custom entry renderer / `agent_before_settle` 購読、`verify → host:pi-tui` の許可。別変更 `show-verify-report-at-run-end` の Decisions 1・3・4・8・9 に対応し、本変更の Decision 不足とは区別した（C-2）。新規 npm 依存・別の層・ホストソース差分なし。

### 指摘

#### CRITICAL

- **[C-1] 通常ファイルの判定と実際に返すファイルが同一であると保証されない**
  - 場所: `packages/spirits/src/harness/intent/serve.ts:210–221`、`openspec/changes/serve-intent-html/specs/opsx-intent/spec.md:67–93`
  - 根拠: `lstat(file)` と `readFile(file)` は別々に同じ名前を解決する。途中でファイル名が別の実体へ差し替わると、最初の通常ファイルの検査結果を別の読み取りに使う。後段の `readFile` は symlink を辿るため、HTTP で change 外の内容まで返らないという保証が成立しない。既存テストは入れ替えのない symlink のみ。コード上のセキュリティ指摘で、攻撃の再現は行っていない。
  - 満たされていない条件: 返すデータは、リンクを辿らずに開いて通常ファイルと確認した同一の実体からだけ読まなければならない。
  - 修正先: 実装
  - 推奨: `intent.html` を最終要素の symlink を辿らない方法で開き、そのハンドルで通常ファイルを確認して同じハンドルで読み、必ず閉じる。開けない・通常ファイルでない場合は 404 を保つ。対象外にするなら HTTP 配信を切り離してファイルを直接開く経路だけを残す。競合対策だけを対象外にすると外部配信の保証は欠けたままで、判定は変わらない。

- **[C-2] 検証レポートの TUI 表示変更が対象の作業ツリーに混在**
  - 場所: `packages/spirits/src/verify/register.ts:1092–1106,1141–1160`、`packages/spirits/src/verify/transcript.ts:72–95`、`docs/architecture/convention-registry.md:35`
  - 根拠: 基点に存在しない終端描画は、明示保存後に新しい session entry と TUI ブロックを追加する。定数・同梱 deep verify スキル・互換 runner 文書・規約許可・フィクスチャ・購読数テストも連動している。要件や intent の Anchor には結び付かず、Anchor 4 とやらないことはレビュー結果の表示の追加を本変更に含めていない。`openspec/changes/archive/2026-12-12-show-verify-report-at-run-end/design.md:34–46,106–118` と同 `tasks.md:5–6` が別変更と説明しているため、許可変更やテスト期待値の更新そのものを無根拠な弱体化とは数えない。
  - 満たされていない条件: archive 可否を判定する差分は `serve-intent-html` から辿れる挙動変更に限定されなければならない。
  - 修正先: 実装（作業差分の分離。別変更を削除しない）
  - 推奨: 意図配信の差分だけを別の検証用ブランチまたはワークツリーに分離し、別変更はその所有側に残す。対象外にする選択はこの分離であり、混在させたままレポートで対象外と書くだけでは保存動作・規約許可の変更が残り、判定は変わらない。

#### WARNING

- **[W-1] ページを書いた結果と、実配信・通知状態の結合がテストされていない**
  - 場所: `packages/spirits/test/harness-intent-html.test.ts:575–607`、`packages/spirits/test/commands-intent-apply.test.ts:380–424`、`packages/spirits/test/harness-intent-html-serve.test.ts:250–278,380–427`
  - 根拠: 実配信のテストと通知のテストが分かれており、初回 propose 後の GET、bind 拒否でも HTML とパス通知を残すこと、複数 URL の同一通知への配置を同時に保証しない。ポートを解放した後の 2 回目にも再試行しないことはコードでのみ確認した。
  - 修正先: 実装（テスト）
  - 推奨: 同じ実 listener を既存の fake host テストに接続して、成功とポート競合でファイル・応答・通知を一緒に確認する。競合を解消しても同じサーバーでは復旧しないことも確認する。対象外にする場合は、境界をつなぐ配線の退行を単体テストだけでは検知できない。今回の FAIL / BLOCKED 自体は変わらない。

- **[W-2] ファイルだけが無い change の 404 に回帰テストがない**
  - 場所: `packages/spirits/test/harness-intent-html-serve.test.ts:285–323`、`packages/spirits/src/harness/intent/serve.ts:210–220`
  - 根拠: 実 CLI と実 HTTP の追加確認では 404 になったが、既存テストの unresolved/directory/symlink は、解決が成功してファイルが欠落する条件を作らない。
  - 修正先: 実装（テスト）
  - 推奨: HTML を作らない change を resolver に登録し、GET 404 を既存の拒否テストに追加する。対象外にするなら現挙動は観測済みだが、この条件の退行は自動では検出できない。判定は変わらない。

- **[W-3] apply 呼び出し側に design の非 TUI ガードがなく、テストもそれを固定する**
  - 場所: `packages/spirits/src/commands/register.ts:556–565`、`packages/spirits/test/commands-intent-apply.test.ts:410–424`、`openspec/changes/serve-intent-html/design.md:42`
  - 根拠: non-TUI のテストは RPC でコールバックを呼んだことを期待している。実実装の `serve.ts:171–176` が早期に返すので、現在の本番配線では起動・URL ともなく外部挙動は保つが、双方でモードを拒否するという記述と異なる。
  - 修正先: 実装、または文書のみ
  - 推奨: Decision を維持するなら apply 側にも TUI 条件を置き、非 TUI では呼ばないテストへ変更する。対象外にするなら Decision 1 をサーバーのモード判定のみへ合わせる。実サーバーは起動しないが、差し替えた依存にも非 TUI を渡す境界が残る。判定は変わらない。

#### SPEC

- **[S-1] 初回 apply の成功通知について「配信前」と「配信できない」を区別していない**
  - 場所: `openspec/changes/serve-intent-html/specs/opsx-intent/spec.md:5–9,181–194`、`openspec/changes/serve-intent-html/proposal.md:9`、`packages/spirits/src/commands/register.ts:556–565`
  - 根拠: セッション中にまだ一度も書いていない、ポートが空いた TUI で apply を成功させると、HTML の書き込み後にサーバーが動き、その通知に URL が入る。これは起動要件と proposal に沿う。一方、通知のシナリオは「配信は始まっていない」を事前条件とするだけで同じ成功の通知に URL が無いと定める。
  - 修正先: spec
  - 推奨: 通知の有無を HTML 書き込み後の起動結果で定義し、空きポートの初回 apply と bind できない apply を別々に明記する。初回 apply からの配信を対象外にするなら起動要件と intent の完了条件からもその起動点を外す必要があり、初回 apply では URL が出なくなる。片方だけを対象外にしても矛盾は残る。

- **[S-2] 無効な待ち受けアドレスを既定に戻すか、配信せず通知するかが未確定**
  - 場所: `openspec/changes/serve-intent-html/specs/opsx-intent/spec.md:104–123`、`openspec/changes/serve-intent-html/design.md:56,68,133`、`packages/spirits/src/config.ts:141–151`、`packages/spirits/src/harness/intent/serve.ts:133–151`
  - 根拠: spec は「未設定または読めない値」でアドレスも既定にすると読める。Decision 2 採用案と tasks 1.2 は空でない値をそのまま使うが、Decision 2 の対価と Risks はアドレスのタイプミスが黙って既定になると説明する。実装は非空なら listen に渡し、失敗時に通知する。限定公開のために指定した IP の誤記で無条件に `0.0.0.0` へ広げるのは意図と異なる公開になり得る。
  - 修正先: spec（選択により design・実装）
  - 推奨: アドレスの未設定・空、非空だが bind 不能、ポート値が不正の三者を分け、非空アドレスの bind 失敗では公開を広げない現在の実装を spec/design に明記する。無効なアドレスの扱いを対象外にするなら、アドレスについての「読めない値は黙って既定へ」を差分 spec から外し、OS に拒否された設定は配信されないことを残す。曖昧な文を残したままでは判定は変わらない。

- **[S-3] 型と通知合成の shared 境界が、移さないとした Decision 1 と異なる（N-8）**
  - 場所: `packages/spirits/src/shared/intent-html-serving.ts:13–50`、`openspec/changes/serve-intent-html/design.md:29–49`
  - 根拠: Decision は entry 注入を採用し、ハンドルを `shared` に移すのは 3 つ目の呼び出し側が現れた時としている。実装は 2 つの呼び出し側が読む新しい shared モジュールへ型と通知合成を公開する。待ち受け本体は `harness` のままで禁止依存・新しい層はなく、書式重複を防ぐ対価はある。レビュー結果向けの汎用 HTTP 部品は追加していない。
  - 修正先: 文書のみ（残す場合） / 実装（取り除く場合）
  - 推奨: 残すなら Decision 1 に、サーバー本体と共有する型・通知書式を分けた理由、二つの利用箇所、および撤回条件を追記する。取り除くなら既存の entry 注入で通知まで組み立て、shared の新規モジュールを経由させない。共有モジュールを対象外にする後者でも、既存の注入経路で二つの通知と一つのサーバーを維持し、書式を二重管理しない。判断なしに残す場合は BLOCKED のまま。

#### SUGGESTION

なし。

### 判定に数えない指摘

- **[X-1] PC・Android・podman の実機確認**（参考: WARNING / 置き理由: ワークフロー作業の後続確認）
  - 場所: `openspec/changes/serve-intent-html/tasks.md:29–32`
  - 理由: チェックボックスの対象とせず Workflow follow-up に明記されている利用者環境の確認。`tmux-verify` スイートの成功はリモートのブラウザ接続や podman の公開を証明しない。本 run では実機試験なし。
  - 推奨: 修正後に利用者の LAN/VPN と podman の公開設定で確認する。対象外にするなら実機到達性は保証せず、今回の判定も変わらない。

### 未検証の項目

環境に拒否されたコマンド・テストはなし。`suite-run.log` は使用していない。既存テストで直接確認していない経路は上表と WARNING に記載した。TUI ホストの shutdown Promise の待機順については公式拡張ドキュメントのイベント順を確認し、結合実測はしていない。

### 意図からの照合

- 辿れる: 起動・読み取り・拒否・終了は Anchor 1 と完了条件、IP/通知/README は Anchor 2、設定・ポート競合は Anchor 3。成功した apply の結果に change 名を渡す変更は通知用で、判定や書き戻し内容は変えない。ノーキャッシュ、HEAD、静的 symlink の拒否は配信対象の制約から辿れる。
- 範囲外: 作業ツリーの検証レポート表示は別変更（C-2）。`serve-intent-html` 自体は HTML 本文、POST 書き戻し、認証、汎用配信層、podman・SSH 設定を変更していない。
- 行数: Anchor 5 + やること・やらないこと 22 + 完了条件 5 + 未決事項 1 = 33 / 上限 60。原文中の localhost/SSH 転送は Anchor 2・3 の訂正を優先した。

### verify1 との突き合わせ

- 警告 1（無効アドレス）を採用し S-2 へ変更。利用者が限定 IP を指定した場合の公開範囲が選択で変わるため、差分 spec に判断が必要。
- 警告 2（欠落ファイル）を W-2 として採用。実 CLI と通常の HTTP GET で 404 を観測したため、挙動未確認とはしない。警告 3（propose と bind 失敗の結合）は W-1 として採用。テストの未作成を実行拒否による未検証とは数えない。
- verify2 の追加指摘: C-1 は静的 symlink テストだけでは二回のパス解決を確認できない。C-2 は基点との差分を逆引きして別変更に帰属させた。S-1 は初回 apply の起動を通知の前提と突き合わせた結果、S-3 は実際の shared import と撤回条件の比較で確認した。実機試験は verify1 と同じく follow-up。

### 次の手順

1. archive しない。C-1 を apply で修正し、C-2 の別変更を削除せず差分を分離する。
2. S-1 の初回 apply の契約、S-2 のアドレス入力の契約、S-3 の共有境界を維持するかを利用者が決め、差分 spec/design に反映する。
3. 分離した差分でこのレポートを指定して再検証する。

### 修正指示

- **[C-1]** `packages/spirits/src/harness/intent/serve.ts:210–221`：通常ファイルと確認した実体と応答の読み取り元を一致させる。同じハンドルでリンク非追従の open・通常ファイル判定・読込を行い、成功・失敗の双方で確実に閉じる。
- **[C-2]** `packages/spirits/src/verify/register.ts:1141–1160`：検証対象の差分を意図 HTML の配信と通知に限定する。レポート表示とその規約・テスト・文書は別変更に保ったまま、対象だけの差分を用意する。
- 利用者が判断済みの SPEC はなし。