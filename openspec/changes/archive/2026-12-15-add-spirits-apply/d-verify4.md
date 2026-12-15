## Deep Verification Report: add-spirits-apply

- 検証対象: `c2b1fee4a3cefd957a76160b0e6e544d68f3472e..c2b1fee4a3cefd957a76160b0e6e544d68f3472e`（`origin/main` との merge-base。未コミット・未追跡の変更あり）
- テストコマンド: 隔離 `HOME=/tmp/spirits-deep-X2cO2y` で `bash scripts/test-clean-env.sh test install tmux-verify`、`bash scripts/test-clean-env.sh -- /usr/local/bin/bun run check`。tmux のスコープ分岐は同じ隔離 HOME で systemd ユーザーバスを残して `bash scripts/test-clean-env.sh tmux-verify` を再実行した。
- strict 検証: `openspec validate add-spirits-apply --strict` 成功（終了 0。`--strict --json` でも `issues: []`）。
- 規約正本: `docs/architecture/convention-registry.md`（基点との差分あり。`ARCH-LAYER-UNKNOWN` の判定方法と既存 harness 下位ディレクトリ3件を明記。許可向き・強度・重複基数は不変）。
- verify1 レポート: なし。`verify1.md` と `d-verify2.md` は参照していない。
- モード: 再検証。指定された `d-verify1.md` は実装前レビューの修正指示、`d-verify3.md` は前回の実装検証として、両方の指摘を照合。前回も同じ HEAD の未コミット検証なので、前回の報告箇所とそこで確認できる変更だけを新規指摘の候補にした。変化を確認できない一般経路の結論は `d-verify3.md` から引き継いだ。

### 判定
**FAIL — archive 不可。** strict と全スイートは通ったが、起動・完了判定・文書の読み取り境界に未解消の不具合があり、8.2 の圧縮後リクエストを検査するテストも未達。10.2 の「検証できないタスクを残して申告する」実機観測と、固定 1.8.0 開発依存での全スイート再実行は完了した。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功、警告 0 |
| テスト | 成功 2,580 / 失敗 0（Bun 2,263 / 154ファイル、install 132、tmux 185）。`bun run check` は Biome・scripts 型検査・package 型検査すべて終了 0 |
| 規約検査 | 成功 85 / 失敗 0（実リポジトリ7、fixture78。9 SHALL 規約。Bun の内数。完全一致重複基数 0）。所属検査の残りは S-3 |
| 未検証 | なし。初回の tmux はスコープ依存の分岐が省略され 174 件だったが、ユーザーバス付きでは 185 件・スキップなし。`suite-run.log` による補完なし |
| 要件 | 意図どおり 5 / 全 10。要件全体で集計 |
| シナリオ | 挙動確認 39 / 全 47、実質的なテスト 37 / 全 47。モデルのチェック・申告はスキル本文と 10.2 の観測で挙動確認に算入したが、自動テスト件数には入れていない |
| spec 外の変更 | 挙動変化あり 1 群（既存 OpenSpec 配布資産の移行）、なし 0 |
| 継ぎ目 | 18 群（Decision・規約根拠あり 17 / なし 1、対価未実現 1）。関連する型・依存・イベントは責務単位で集約 |
| 重複 | 意味上の重複 2 群（CLI 実行条件、要約見出し）。前回の step 開始判定表の重複は解消 |
| タスク | チェック済み 23 / 23。4.1・6.1・7.1 は挙動が残り、8.2 は確認手段が未達。10.2 は追補観測あり |

開始時と判定前の作業ツリー指紋: `3399052a1915e2478b4aa21e489965dedc104c9a3b975b8c542eaeea479d8f18`（両方一致）。

本文の `src/`、`test/` は `packages/spirits/` 基準。`specs/`、`tasks.md`、`design.md`、`proposal.md`、`evidence/` は `openspec/changes/add-spirits-apply/` 基準。

### d-verify1.md の指摘の照合

これは指摘原文ではなく修正指示なので、文書への反映と現行の挙動を分けた。グループでしか指定されていない ID は同じグループで照合した。

| 指摘 | 解消状況 | 根拠 |
|---|---|---|
| V-1 | 解消 | `specs/dual-model-routing/spec.md:5–58` は MODIFIED の要件名・表15行・既存4シナリオを保持。starter は末尾、`test/constants-steps.test.ts:65–70` が通常の本文供給元を固定。strict 警告 0 |
| R-1、R-3 | 解消（明示名） | `src/commands/register.ts:613`、`src/commands/apply-resolve.ts:76–103`。CLI 一覧に無い `Fix_v2` は他名に置き換えず、一覧にあれば採用する。省略時の一覧の欠落は C-7 |
| R-2、R-9 | 一部解消 | `src/harness/bundled-skills/sprt-opsx-apply/SKILL.md:25–31` と 10.2 の観測は検証済みだけにチェック。終端ごとに CLI を読むが、由来・ラベル等の欠損で完了できるため C-3 が残る |
| R-4、R-5 | 一部解消 | `design.md` Decisions 2・3・7 に解除と未確認起動を区別。手動 clear、非開始の intent-apply、中断での停止、通常の別入口の分岐はある。実入力の同定と送出未起動は C-1・C-2・C-6 |
| R-6〜R-8、R-10 | 一部解消 | `src/commands/apply-run.ts:267–283,341–405,495–508`、`src/shared/regular-file.ts:60–87`、`src/commands/apply-log.ts:147–196`。開始前の指示行、ログ最終要素の非追跡、成功ツール結果、継続差分、申告形式と項目上限は反映。ログの最終要素の拒否と、プロンプト文書の中間ディレクトリの境界は別で、後者は C-11 |
| R-11〜R-13 | 一部解消 | `src/commands/apply-run.ts:469,516–533`、`test/spirits-apply-run.test.ts:320–357,567–584`。同梱版が必要、既存優先順位を変更しない、既存 role・thinking 解決、境界2本は確認。同一塊の圧縮を通した要求検査は C-10。二つ目の塊の thinking は同じ解決経路だが、テストの明示アサーションは一つ目だけ |
| R-14〜R-16 | おおむね解消、文書に残り | `proposal.md:32–39`、`tasks.md:17,31–54`。Impact、所在の共有、既存アサーション、待機・正常タスクの分離、両 README と全スイートを確認。9.2 の記述順と実登録順、10.1 の旧配置は W-5 |
| R-17〜R-19 | おおむね解消 | `design.md` Decisions 1–9、`src/commands/change-completion.ts:189–255`。共用を選ぶ理由、代替案と撤回条件、規約 ID 参照を確認。複数セッション間の排他は追加していない。選択時の一覧は C-7、既存ディレクトリ明記と検査の整合の残りは S-3 |

### d-verify3.md の全指摘の照合

| 旧 ID | 再判定 | 根拠 |
|---|---|---|
| C-1 | 未解消（一部修正） | 無関係な普通の run から節を外し、その settle で解くようになった。起動行の照合と、以後 run が一度も始まらない場合が残る。下記 C-1 |
| C-2 | 未解消（一部修正） | routing の `stepStartedByInput()` に接続済み。未ロード starter と steer を解除しない。自前送出の除外が文字列一致だけ。下記 C-2 |
| C-3 | 未解消（一部悪化） | 終端ごとに CLI を読み、`line` 欠損・明示ラベルずれを止める。出所やラベルを欠く `done:true` は完了と判定できた。下記 C-3 |
| C-4 | 解消 | `src/commands/apply-run.ts:355–360,400–405`。全申告をログへ保存し通知だけ絞る。`test/spirits-apply-run.test.ts:438` が実際の行と次塊送出を検査 |
| C-5 | 解消（前回の再現条件） | `src/commands/apply-run.ts:288–304,370–398`。異常終了からも記録し、成立した CLI 状態を次の差分基準にする。`test/spirits-apply-run.test.ts:400–435` は差分 `1.1` → `1.2`、エラー回の編集パス保存を検査。CLI 自体が読めない場合は別分岐で、次を送出しない |
| C-6 | 未解消（一部修正） | 入力時点で非 idle なら対象解決前に断るテストが追加された。解決中の二重受付と送出直前が残る。下記 C-6 |
| C-7 | 未解消（一部修正） | 狭い補完フィルタは補完側へ移動し `Fix_v2` は通る。名前省略時も apply の語彙で一覧を絞る。下記 C-7 |
| C-8 | 未解消 | `.pi/` 24件の削除と `.agents/skills/` の追加が依然同じ提出候補差分にある。下記 C-8 |
| C-9 | 解消（実装） | `src/commands/apply-*.ts` は登録済み `commands/` 直下、`docs/spirits-design.md:299–307` も一致。旧パスの文書残りは W-5、検査の残りは S-3 |
| C-10 | 一部解消 | 10.2 は `evidence/tmux/2026-12-14-c10-waiting-and-skip.md:18–38` の pinned Pi 1.8.0 記録で解消。1.1 だけチェック、1.2 の実申告と待機、後続なし。8.2 は下記 C-10 |
| C-11 | 未解消（一部修正） | `design.md` など最終要素のリンクは除外するが、親へのリンクを通れる。下記 C-11 |
| W-1 | 解消 | `src/index.ts:341–345` は loop → 節 → command surface の実順を説明 |
| W-2 | 未解消（前回も修正対象外） | `src/index.ts:260–273,321–338`。CLI 実行条件は二重で、TUI/RPC の通常完了も warning のまま |
| W-3 | 未解消（前回も修正対象外） | `src/constants.ts:2017`、`src/commands/apply-log.ts:179–186`、`src/commands/apply-run.ts:608–615` に同じ見出し |
| W-4 | 未解消（前回も修正対象外） | `src/commands/apply-prompt.ts:136`。番号付き見出しの前に番号を足す。追補観測でも `前の塊 1 1.` |
| S-1 | 解消 | `specs/spirits-apply/spec.md:155,171–174` に apply の後続を停止し通常会話・コマンドを妨げない、と明記 |
| S-2 | 解消 | `specs/spirits-apply/spec.md:182,213–216` と `proposal.md:17` が再投入拒否を解除から分離 |
| S-3 | 一部解消 | `test/architecture/check.ts:86–96` と fixture が直下の未登録ディレクトリを検出。中間ディレクトリは見落とす。下記 S-3 |
| S-4 | 解消 | `ApplyStateReader`・`ApplyTarget` は宣言も参照もない。`src/commands/apply-prompt.ts:58` と `src/commands/apply-resolve.ts:37` が実際の接点 |
| U-1 | 解消 | 解決先の `pi-coding-agent/package.json:3` と `pi-tui/package.json:3` は両方 1.8.0。固定版で型・Bun・規約検査を実行 |

### 要件とシナリオの照合

| 要件（差分 spec 順） | 挙動 / テスト / 全 | 確認した経路と限界 |
|---|---:|---|
| 入力文法 | 5 / 5 / 6 | 語・改行・厳密一致と取消は CLI フェイクから登録ハンドラまで確認。省略時の全一覧は C-7 |
| CLI 所在解決 | 1 / 1 / 1 | 共通一覧読取と entry の所在 resolver。所在失敗時は境界も送出もなし |
| 一グループ一塊 | 5 / 5 / 6 | 最初の未完了、手動のチェック、明示された別 source の除外、古い申告を確認。欠損 CLI 応答は C-3 |
| 区切り | 1 / 1 / 2 | `register.ts:658–673` の既存 clear ハンドラを再利用。二塊の境界と実機で前塊が消える経路は確認。圧縮後の組み合わせは C-10 |
| 同梱スキル | 4 / 3 / 4 | 起動ペイロード・無効・同名利用者版を確認。検証済みだけのチェックはスキル本文と 10.2 で確認 |
| プロンプト節 | 2 / 2 / 3 | 固定→可変、読めないファイルの省略を確認。無関係 run と選択 change の境界は C-1・C-2・C-11 |
| 終端要約 | 4 / 4 / 4 | CLI の差分、成功した edit/write、複数回答、継続の行を確認。古い申告は残っても進行を変えない |
| 進行ログ | 5 / 4 / 5 | 先行指示・指示置換・ログ最終リンク・壊れた末尾を確認。再起動の指示復元と次塊選択は別々のテストのみ |
| 進行と待機 | 6 / 6 / 10 | TUI の二塊・待機・対話再開・clear・中断は追跡。未起動と他入口、二重受付、非対話通知は C-1・C-2・C-6・C-12 |
| ステップ別ロール | 6 / 6 / 6 | 既存の対応表移動、設定優先、normal/strong、非 starter、拡張送出が開く `opsx-apply` の role を照合 |

既存の starter 表・コマンド集合・劣化時の購読数のテストはアサーションを維持して期待値を更新した。skip/only の追加、許可向きや検査基数の緩和、依存・lockfile・公式ホストソースの変更は見当たらない。C-10 の新規ケースは既存 test の削除ではないが、タスクが要求する検証を満たさない。

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision・規約根拠 | 規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | 登録済み commands 直下の5モジュール | 境界 | `src/commands/apply-run.ts:60–83` | 1 | ARCH-SPIRITS-LAYER | 旧 C-9 解消 |
| N-2 | 引数と選択の型 | 抽象型 | `src/commands/apply-resolve.ts:29–52` | 1・8 | ARCH-RESOLVE | なし |
| N-3 | 共通 `readChangeList` と返却型 | 境界 | `src/commands/change-completion.ts:221` | 8 | ARCH-DUP | C-7 |
| N-4 | CLI 状態・タスク layout | 抽象型 | `src/commands/apply-chunk.ts:19–76` | 1・5・9 | ARCH-RESOLVE | C-3 |
| N-5 | ログ・モデル申告と表示 | 抽象型 | `src/commands/apply-log.ts:30–81` | 4・6 | ARCH-RESOLVE | W-3 |
| N-6 | 通常ファイルへの append | 境界 | `src/shared/regular-file.ts:60` | 4 | ARCH-SPIRITS-LAYER | なし |
| N-7 | entry → orchestrator の依存・要求・状態 | 抽象型 | `src/commands/apply-run.ts:96–178`、`src/index.ts:316` | 1・2・5・8 | ARCH-SPIRITS-LAYER | W-2、C-12 |
| N-8 | コマンドと clear の連絡 | 拡張点 | `src/commands/register.ts:181,555,613` | 1・7 | ARCH-RESOLVE | C-6 |
| N-9 | 送出・出所・境界 | 拡張点 | `src/commands/apply-run.ts:430–447,516–533` | 2・4 | ARCH-PI-BOUNDARY | C-1、C-6 |
| N-10 | 起動・回答・settle の購読と shared 読み | 拡張点 | `src/commands/apply-run.ts:221–304` | 2・5・6 | ARCH-PI-BOUNDARY | C-1、C-3 |
| N-11 | routing の入力受理とセッション購読 | 拡張点 | `src/commands/apply-run.ts:306–315`、`src/index.ts:334` | 3・7 | ARCH-SPIRITS-LAYER | C-2 |
| N-12 | `briefing` の参照と節の購読 | 境界 | `src/commands/apply-prompt.ts:58–86`、`src/index.ts:344` | 1・3 | ARCH-CYCLE | C-1、C-11 |
| N-13 | 同梱スキルの登録と starter | 拡張点 | `src/harness/bundled-skills/definition.ts`、`src/constants.ts:603` | 2 | ARCH-RESOLVE | なし |
| N-14 | 既存 OpenSpec CLI への instructions 接点 | 境界 | `src/commands/apply-run.ts:322–337` | 5・8 | ARCH-DUP | C-3、W-2 |
| N-15 | 定数・Node・公開ホスト型への参照 | 境界 | `src/commands/apply-prompt.ts:23–27`、`src/commands/apply-run.ts:35–83` | 1–8（各責務内） | ARCH-PI-BOUNDARY | なし |
| N-16 | 新規 TS ディレクトリの所属判定 | 境界（検査） | `test/architecture/layers.ts:276` | 正本の ARCH-LAYER-UNKNOWN 判定方法 | ARCH-LAYER-UNKNOWN | S-3 |
| N-17 | フェイク host の送出とテストの接点 | 境界（テスト） | `test/routing/fake-pi.ts:150`、`test/spirits-apply-run.test.ts:79` | 1・2、tasks 6.2 | ARCH-SRC-DEV | C-10 |
| N-18 | 既存 project prompt/skill の移行 | 境界 | `.agents/skills/.openspec-target:1`、基点の `.pi/prompts/opsx-apply.md:1` | なし | なし | C-8 |

### 指摘

#### CRITICAL

- **[C-1] 未起動の送出が残り、展開済みの起動でもない run に節を渡せる。**
  - 場所: `src/commands/apply-run.ts:221–240,288–303,430–446,548–554`。Pi 1.8.0 `dist/core/agent-session.js:1745–1755,2910–2918`。
  - 根拠: Pi の extension API は `void` を返し、モデル認証など起動前の非同期エラーはホストが別途通知する。`await` の `catch` には来ず、起動も settle もないので同じコマンドを打ち直すと busy。インメモリ検査では、送出後に起動・settle がないと `occupied() === true`。また展開済み起動行がなく、スキル名・change 名・最初のタスク行だけを含む別の user prompt で `briefing()` が有効になった。前回の単純な「別の用事」への漏れは修正済み。
  - 満たされていない条件: 起動確認は実際に送った change と塊の展開済み入力に対応し、開始しなかった試行は別 run の節・記録・待機を持たず再試行を妨げない。
  - 修正先: 実装。推奨: 展開後の起動と送出内容の対応だけで節を開き、確認されない試行を実行中・待機中と同じ busy として保持しない。Pi の void 戻り値を成功根拠にしない（規則 2、Decisions 2・3）。

- **[C-2] 自前送出の除外が入力元を確認しない。**
  - 場所: `src/commands/apply-run.ts:309–315`、`src/routing/phase.ts:387–412`。
  - 根拠: routing はロード済み starter を受理するが、apply は `held.launch` と同文なら先に戻る。自前の送出をホストが開始しなかった後、同じ起動文を利用者が明示入力した場合も自分の送出扱い。`source: "interactive"`、`stepStarted() === true` でも `occupied() === true` をインメモリで確認。別名・別本文の明示起動では元の欠陥は修正済み。
  - 満たされていない条件: 除外するのはこの orchestrator が発行した pending の入力だけであり、同じ文面の他入口ではない。
  - 修正先: 実装。推奨: 自前送出を除外するときに拡張入力元と pending の対応を併せて確認する（規則 2、Decision 7）。

- **[C-3] 出所・ラベルを持たない CLI 応答が完了根拠になる。**
  - 場所: `src/commands/apply-chunk.ts:110–174`、`src/commands/apply-run.ts:322–337,370–380`、`tasks.md:21`。
  - 根拠: `sourcePath === undefined` を対象として残し、ラベル欠損なら行番号だけで受け入れる。未チェックのタスク1件に `done:true` を返し、`sourcePath` または `description` を欠かせると、いずれも `kind:"done"`。`done` 欠損は正常な `false` と区別しない。一方、既知の別 source と行欠損は正しく拒否する。現テストの欠損ケースは `line` も同時に欠かせ、出所だけの欠損を通していない。
  - 満たされていない条件: 選択した `tasks.md` の行・ラベルに対応し `done` を確認できた CLI タスクだけが、分岐と完了差分を決める。
  - 修正先: 実装。推奨: 追跡状態の突合せで出所・行・ラベル・真偽値を揃え、確定できない応答は既存の停止に渡す（規則 2、Decision 5）。

- **[C-6] 非同期の対象解決中は二重受付を防げず、境界を記入できる。**
  - 場所: `src/commands/register.ts:637–653`、`src/commands/apply-run.ts:430–437,465–495`、`test/spirits-apply-command.test.ts:170`。
  - 根拠: `isIdle()` は一覧取得・選択より前の一度だけ、`start()` は所在・タスク・ログの await を終えるまで `session` を持たない。インメモリで `Promise.all` の二開始は両方 `started` を返し、境界2本・送出2回。解決中にホストが非 idle になっても、境界記入は止められない。既存テストは初めから非 idle のケースだけ。
  - 満たされていない条件: 同じセッションで開始を受理するのは一件だけで、実際に境界を記入する手前でも、その開始がなお有効でホストが空いている。
  - 修正先: 実装。推奨: 最初の await の前に同セッションの開始を予約し、手動開始の境界記入直前に予約と idle を再確認する（規則 2、Decision 7・Risks）。

- **[C-7] 名前省略時の候補だけ CLI 一覧と一致しない。**
  - 場所: `src/commands/apply-resolve.ts:61–72,97–109`、`src/commands/register.ts:845–865`、`specs/spirits-apply/spec.md:26–28`。
  - 根拠: `Fix_v2` の明示名照合は修正済み。省略時の一覧にも `[A-Za-z0-9._-]+` を適用するので、CLI が `manual-例` と `add-one` を返すと、複数選択せず `add-one` を起動する。OpenSpec の既存 change の検索は作成時の kebab-case 制限と異なり、この名前を受け取る（installed OpenSpec `dist/core/list.js:110–138`、`dist/commands/workflow/shared.js:93–138`）。
  - 満たされていない条件: 省略時の単一・複数判定を、CLI が返した未アーカイブ一覧の全件で行う。
  - 修正先: 実装。推奨: 語彙制限は明示入力の分類だけに使い、省略時の選択は安全な表示名と内部の正確な名前を分け、CLI 一覧を保持する（規則 1、A-2）。

- **[C-8] 既存 OpenSpec 配布資産の移行を提出対象から分離できていない。**
  - 場所: 基点の `.pi/prompts/opsx-apply.md:1`、`.pi/skills/openspec-apply-change/SKILL.md:1`、現行の `.agents/skills/.openspec-target:1`。
  - 根拠: `.pi` の project prompt 12件・skill 12件の削除と `.agents/skills/` への移行が残る。bundled prompt を供給しない構成で、従来の project prompt が提供していた `/opsx-apply` の入口を失う。通常の supply 関数が不変でも資産の削除は打ち消されない。別セッションの作業である可能性はあるが、独立した提出範囲は確認できていない。
  - 満たされていない条件: この変更の提出差分は既存 `/opsx-apply` と OpenSpec apply 配布資産を変更しない。
  - 修正先: 実装対象の切り分け。推奨: 既存配布資産の移行を別の提出差分として切り分け、他セッションのファイルは変更しない（規則 1、intent「やらないこと」）。

- **[C-10] 8.2 のテストが同一塊での圧縮後リクエストを検証していない。**
  - 場所: `tasks.md:42`、`test/spirits-apply-run.test.ts:567–584`、`test/spirits-apply-prompt.test.ts:55–118`。
  - 根拠: 新テストは同じ送出を `before_agent_start` で二度処理し、その間に `prepare:false` のイベントを発火する。ループしか登録しないので clear の購読もなく、圧縮エントリ・元会話・次の provider request は存在しない。Pi 1.8.0 `dist/core/agent-session.js:1513–1556,1574–1605` は同一 run の再開で `agent.continue()` を使い、`before_agent_start` は新規 run の準備。10.2 の実機追補で申告の不足は解消したが、圧縮証拠はない。
  - 満たされていない条件: 同じ塊の実際の圧縮前後の要求を比較し、過去会話がなく本文節と要約が残ることを確認する。
  - 修正先: テスト。推奨: 8.2 のケースを clear・会話の圧縮・継続要求まで通す検査へ差し替える（規則 2、tasks 8.2）。

- **[C-11] 中間ディレクトリを介すると change 外の文書を供給できる。**
  - 場所: `src/commands/apply-prompt.ts:111–125,152–156`、`src/shared/regular-file.ts:19–28`、`test/spirits-apply-prompt.test.ts:102–110`。
  - 根拠: `readdir(specsRoot)` はそのディレクトリへのリンクもたどり、`startsWith` は字面しか見ることができない。開く最後のファイルが通常ファイルなら `O_NOFOLLOW` は親の参照を拒まないため、change 外の本文がモデルへ渡る。追加テストが拒否するのは末端の `design.md` のリンクだけ。
  - 満たされていない条件: 節の文書は最終要素のみならず、辿ったパスも選択した change 内に閉じる。
  - 修正先: 実装。推奨: 文書の探索・読み取りを選択済みルートに閉じ、途中で外へ出る参照は本文に含めない（規則 3、安全上の境界）。

- **[C-12] print/JSON では完了・待機・記録失敗の通知が消える。**
  - 場所: `src/index.ts:336–338`、`src/constants.ts:384–386`、`src/commands/apply-run.ts:383–415`。
  - 根拠: 新しい entry の通知コールバックは TUI/RPC 以外に出力しない。実際に塊を走らせた後、未完了・書き込み不可・全完了のいずれでも apply の状態が伝わらない。spec の通知条件にモード例外はなく、同じ entry の通知境界は前回 W-2 から変更されている。
  - 満たされていない条件: コマンドを受理するどの出力モードでも、進行停止と終了の理由を利用者が受け取れる。
  - 修正先: 実装。推奨: 既存の通知コールバックで非対話時だけ stderr へ出し、stdout の形式を維持する（規則 2、spec 進行ログ・次塊への進行と待機）。

#### WARNING

- **[W-2] CLI 実行条件の複製、通常完了の warning。** `src/index.ts:260–273,321–338`。cwd・終了の読み方が片側の変更だけでずれる。通知注入は生成元1つ。修正先: 実装。推奨: 返却型を保ったまま entry の実行条件を一箇所にする（規則 4）。
- **[W-3] 要約見出しが重複。** `src/constants.ts:2017`、`src/commands/apply-log.ts:179–186`、`src/commands/apply-run.ts:608–615`。表示側だけを変えると、表示した書式を読み取れない。修正先: 実装。推奨: 読み取りと表示を同一の型付き見出し表に寄せる（規則 4）。
- **[W-4] 前の塊の番号が二重。** `src/commands/apply-prompt.ts:136`。`groupHeading` は既に番号付きで、10.2 の追補にも二重表示がある。修正先: 実装。推奨: 見出しがあるときはそれを使い、無いときにだけ番号を補う（規則 4）。
- **[W-5] 実際の配置・登録順と異なる記述が残る。** `design.md:34–37`、`proposal.md:34`、`tasks.md:37,42,47,52`、`src/commands/change-completion.ts:243`。旧 `commands/apply/`、不変とした所属表（apply のための新レイヤは無いが既存パスの明記は増えた）、節登録の順とテストの所在、実在しない `CHANGE_NAME_SAFE` が残る。修正先: 文書のみ。推奨: 配置・実順・テスト名を現物に合わせ、所属表は既存パスの明記と新規 apply パスを区別する。8.2 の検証条件自体は弱めない（規則 2）。

#### SPEC

- **[S-3] 最深の登録先より上の未登録ディレクトリを検査しない。**
  - 場所: `docs/architecture/convention-registry.md:99–103`、`test/architecture/layers.ts:276–297`、`test/architecture-conventions.fixtures.test.ts:328–338`。
  - 根拠: 許可表は緩んでおらず、前回の直接の違反ディレクトリは消えた。ただし登録済みの `commands/` と `commands/new/sub/` で `commands/new/sub/x.ts` を判定させると結果は `[]`。最深の登録先からしか調べないため、中間の `commands/new/` が未登録でも通る。現行の fixture は親の直下が未登録のケースだけ。現ツリーにこの形の違反は確認していない。
  - 修正先: 規約検査。推奨: 既存の所属検査で、TS ファイルに至る登録対象の各中間ディレクトリも正本で照合する。許可表・正本の規範は変えない（規則 2）。判断: 決定。

#### SUGGESTION
なし。

### 判定に数えない指摘
なし。別セッションで生成された可能性だけを根拠に C-8 は除外しない。複数セッション間の排他やモデル指示の自動テストは要求していない。

### 未検証の項目
環境理由で残ったスイート・ケースはなし。C-10 の 8.2 はテストが検証対象を通らない欠陥であり、環境理由による未検証ではない。10.2 は既存の実機記録を読み、今回新しい製品ビルド・モデル試行はしていない。

### 意図からの照合
- `intent.md` の4項目は 36 行 / 上限 60 行。超過なし。
- 辿れる: コマンド・一覧共用 A-2、CLI と塊 A-3、区切り A-4、同梱版の入口と role A-5、節 A-6、ログと要約 A-7/A-8、進行・待機 A-9。README と構成図はこの利用説明、所属検査は前回 C-9/S-3 の是正。依存追加、ホストのソース変更、自動 verify/archive/sync/git はない。
- 範囲外: C-8 の資産移行は「既存の `/opsx-apply` と OpenSpec の apply スキルの変更をしない」に反する。機械的停止条件として判定にも残した。

### verify1 との突き合わせ
省略。利用者が指定したのは実装前レビューの修正指示と前回の深い検証であり、各照合結果は上の2表に記録した。

### 次の手順
FAIL。下の項目だけを apply で修正し、両レポートの未解消確認を再実行する。archive は進めない。

### 修正指示
~~~text
/skill:openspec-apply-change add-spirits-apply
深い検証のうち下の項目だけを直す。下に無い修正・リファクタ・テスト追加はしない。intent.md は変えない。

## 決めた事項
- [S-3] `packages/spirits/test/architecture/layers.ts:276`：最深の登録先の手前にある未登録ディレクトリを取りこぼす。登録対象の各中間ディレクトリも既存の所属表と照合する（規則2）。

## 実装を直す
- [C-1] `packages/spirits/src/commands/apply-run.ts:221,430,548`：実際に送った展開済みの起動と塊に対応する run だけ節を許可し、開始しなかった送出を busy として保持しない（規則2）。
- [C-2] `packages/spirits/src/commands/apply-run.ts:309`：自前送出の除外では入力元と pending の対応を確認し、同じ文の手動開始は除外しない（規則2）。
- [C-3] `packages/spirits/src/commands/apply-chunk.ts:110`：出所・行・ラベル・done を確定できる CLI の一つの状態だけで記録と進行を決める（規則2）。
- [C-6] `packages/spirits/src/commands/register.ts:637` と `packages/spirits/src/commands/apply-run.ts:430,465`：非同期の解決前に開始を一件だけ予約し、手動開始の境界記入前に予約と idle を再確認する（規則2）。
- [C-7] `packages/spirits/src/commands/apply-resolve.ts:61`：入力語彙の判定と CLI 一覧を分け、省略時は一覧全件から、安全な表示と内部名を分けて選ぶ（規則1）。
- [C-8] `.pi/prompts/opsx-apply.md:1`（基点）：旧配布資産の移行をこの変更の提出差分から切り分ける。他セッションの変更を上書きしない（規則1）。
- [C-10] `openspec/changes/add-spirits-apply/tasks.md:42`：8.2 の疑似イベントだけのケースを、同一塊の圧縮後の要求で旧会話の不在と本文節・要約を確かめる検査に置き換える。10.2 はやり直さない（規則2）。
- [C-11] `packages/spirits/src/commands/apply-prompt.ts:111,152`：末端だけでなく探索・読み取りも選択済み change の内側に限定する（規則3）。
- [C-12] `packages/spirits/src/index.ts:336`：記録不可・待機・終了の通知を非対話時は stderr に届け、stdout を変えない（規則2）。

## 文書を直す
- [W-5] `openspec/changes/add-spirits-apply/{design.md,proposal.md,tasks.md}` と `packages/spirits/src/commands/change-completion.ts:243`：配置・実登録順・検証先・定数名に揃える。検証の約束を弱めない。

## 直さないもの
- W-2、W-3、W-4。

## 完了したら
- `openspec validate add-spirits-apply --strict` と、Pi 1.8.0 の開発依存を使う隔離 HOME での `bash scripts/test-clean-env.sh` を実行する。各項目で変更したパスと実行結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~