## Deep Verification Report: add-project-role-settings

- 検証対象: `160778bb9068384c90ae8a7504a8124457479854`（`origin/main` との merge-base）..同 HEAD、未コミット変更あり。対象差分の検証前後で同一の作業ツリーを確認。過去の実行ログによる代用なし。
- テストコマンド: `bash scripts/test-clean-env.sh`、`bun run check`
- strict 検証: `openspec validate add-project-role-settings --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし）
- verify1 レポート: `openspec/changes/add-project-role-settings/verify1.md`（Phase C で照合）
- モード: 通常

### 判定
**FAIL / BLOCKED — アーカイブ不可。** 承認と保存先の境界、および通常操作での表示に不一致がある。CRITICAL 6 件、WARNING 3 件、SPEC 3 件。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1775 成功 / 0 失敗（134 ファイル）、install 97 / 0、tmux-verify 125 / 0 |
| 規約検査 | アーキテクチャ 6 / 0（全スイートに含む）、`bun run check` 成功 |
| 未検証 | 実行を拒まれたスイートなし。対話アプリの実機証跡は W-1 参照 |
| 要件 | 意図どおり 7 / 16（全要件に経路あり。残りは部分不一致または成果物に矛盾） |
| シナリオ | 挙動をコードで確認 87 / 93。実質的なアサーションを確認できたものは少なくとも 58 / 93（単なるコールバック呼び出しを一連の操作の証拠にしない） |
| spec 外の変更 | 対象差分で挙動変化あり 0 / なし 0（継ぎ目は別計上） |
| 継ぎ目 | 追加 9 群（Decision に合致 6 / 記述と異なるか未記載 3）、対価が未実現 2 群 |
| 重複 | 意味上の新規重複 4 組。`ARCH-DUP` の完全一致群 0 |
| タスク | チェック 14 / 14。完了の主張に対する挙動上の反例は C-1〜C-6 |

シナリオの不一致は、managed-commands の外向きリンク拒否、広げた候補からの編集直後の表示、一覧編集中の値 2 件、未承認編集時の値と説明の分離、出どころ表示。安定したファイルを使うシナリオを満たしていても、並行編集、解析失敗、承認直後の描画は別途要件に反する。既存の初回作成・Pi との交互書き込み・兄弟キー保持・再読み込みの順序のアサーションは維持されている。badge テストの期待値変更は新しい読み取り時点に対応しているが、ユーザー設定だけを編集しており、プロジェクトの失効は検証しない。規約の許可表・除外・検査に差分はない。MODIFIED で基点のシナリオ見出しの欠落なし。

### 継ぎ目一覧
| # | 継ぎ目（関連する型・import を同じ境界に集約） | 場所 | Decision / 規約 | 指摘 |
|---|---|---|---|---|
| N-1 | パス・スコープ指定の保存とロック付きレコード更新 | `packages/spirits/src/commands/settings-store.ts:40` | D1、D3 / ARCH-LAYER | C-2 |
| N-2 | 承認ストア、状態・読み書きオプション、既存ストアと crypto への依存 | `packages/spirits/src/commands/role-approvals.ts:38` | D3、D5 / ARCH-PI-BOUNDARY | C-1、C-3 |
| N-3 | 2 ファイル・承認・Pi 設定を合成するモジュールと Reader/View/Deps | `packages/spirits/src/commands/role-settings.ts:24` | D2 の entry 合成と形が異なる / ARCH-LAYER | S-1、W-2 |
| N-4 | 純粋な項目別 overlay、出どころ・診断の型 | `packages/spirits/src/config.ts:254` | D2、D8 / ARCH-SPIRITS-LAYER | W-2 |
| N-5 | セッション cwd を先に捕捉する購読 | `packages/spirits/src/index.ts:161` | D1 / ARCH-PI-BOUNDARY | なし |
| N-6 | routing/fit/子への `readSettings` 注入 | `packages/spirits/src/routing/register.ts:99` | D2 / ARCH-SPIRITS-LAYER | なし |
| N-7 | command への別系統の reader とスコープ別 writer 注入 | `packages/spirits/src/commands/register.ts:104` | D1/D2 の注入を拡張、二系統化は未記載 / ARCH-LAYER | S-1、W-2 |
| N-8 | 一覧を閉じた時の承認用オプション | `packages/spirits/src/commands/role-panel.ts:894` | D4 に操作はあるがオプション境界は未記載 / ARCH-LAYER | S-1、W-2 |
| N-9 | `model_select` の既存購読を承認に拡張し、一覧/status の表示に出どころを渡す | `packages/spirits/src/commands/register.ts:427`、`:542` | D4、D8 / ARCH-PI-BOUNDARY | C-4、C-6 |

外部パッケージ、ホスト差分、新規の層・ディレクトリはなし。RLM は既存の resolver 注入を使用。

### 指摘

#### CRITICAL
- **[C-1] 承認された内容と、解決に使う内容が一致する保証がない。** `packages/spirits/src/commands/role-settings.ts:89–97` の解析結果と `packages/spirits/src/commands/role-approvals.ts:76–83` の照合対象は別の読み取り。ファイルが読み取り間で変わると、一方の内容の承認で別の内容を解決に使いうる。「未承認のプロジェクト設定は振り分けの解決に参加しない」と D5 の違反。**実装:** 同じ読み取りのバイト列からハッシュと解析結果を作り、その組だけを承認判定と解決に渡す。明示承認側も同一内容を検証して記録する。対象外にすると未承認の内容が解決に使われうるため、判定は変わらない。
- **[C-2] プロジェクト書き込みの外部リンク拒否が不完全。** `packages/spirits/src/commands/settings-store.ts:312–326,170–174`。`existsSync` はリンク先が未作成のリンクを不在とみなす。検査は親の解決で通っても、書き込みは元のパスを使うため、リンク先が cwd 外なら境界を越えうる。既存テスト `packages/spirits/test/managed-commands.test.ts:595` はリンク先が実在する場合だけ。**実装:** リンク自体とファイル不在を区別し、安全性を確認できないパスは拒否する。検査と実際の書き込み先を一致させる。対象外にすると初回作成で cwd 外への書き込みが残り、判定は変わらない。
- **[C-3] 読めるバイト列が不正 JSON だと、観測した変更で承認を失効させない。** `packages/spirits/src/commands/role-approvals.ts:76–83,124–131`。承認済み C1 → 解析不能な C2 を読み取り → C1 に戻す、で旧承認が復活する。C2 は解決には使われないが、「失効後に元の内容へ戻っても再承認が要る」に反する。**実装:** 異なるバイト列を読めた事実は解析失敗と独立に保存する。解析できない内容は解決にも承認にも使わない。対象外にすると編集中の不正 JSON を観測した後に旧承認が復活するため、判定は変わらない。
- **[C-4] 承認直後の badge が次のリクエストと一致しない。** `packages/spirits/src/commands/register.ts:542–548` は描画してから承認する。`packages/spirits/src/commands/role-panel.ts:1015–1024` は閲覧だけなら承認後の描画なしで戻る。どちらも次の入力では直るが、承認した時点で badge が旧解決を表示する。「badge は状態の射影を決められた時点で描き直す」に反する。**実装:** モデル選択は承認結果が出てから描画し、一覧を閉じて reload しない経路でも描き直す。対象外にすると次の入力まで badge は誤った対象を示すため、判定は変わらない。
- **[C-5] 一覧の編集直後に、保存した値でなく承認前の実効値が表示される。** `packages/spirits/src/commands/register.ts:455–458` は実運用の reader があると編集の差分を表示に使わない。`packages/spirits/src/commands/role-panel.ts:703,749,840` も値を実効設定から作る。隔離したインメモリ確認で保存値 `fake-strong` に対し表示は `fake-model`。説明を実効値に留めることと、編集中の値を表示することは別の要求。**実装:** 成功した編集の値を行の表示だけに適用し、説明とルーティングは承認済みの設定を使う。対象外にすると利用者は保存した値を閉じるまで確認できず、判定は変わらない。
- **[C-6] strong から normal に落ちたとき thinking の出どころが誤る。** `packages/spirits/src/commands/role-panel.ts:723–743`。normal の `low` をユーザー設定から選んでも、strong の `high` がプロジェクト設定にあれば `low (project models.thinking.strong)` と表示することを確認。「行は出どころと承認状態を示す」に反する。**実装:** 実際に採用したレベルと同じキーの出どころを表示する。対象外にすると利用者は効いていない設定を案内されるため、判定は変わらない。

#### WARNING
- **[W-1] 承認・継承を含む新しい操作の検証が分断されている。** `packages/spirits/test/routing-resolve.test.ts:181–224` は未承認の値を入力せず、`.pi` 相当の `piMerge` も使わない。`packages/spirits/test/managed-role-status.test.ts:629,683` と `packages/spirits/test/routing-integration.test.ts:515` はそれぞれ旧経路またはユーザー設定が対象。`packages/spirits/test/role-approval.test.ts:55` と `packages/spirits/test/managed-role-panel.test.ts:2439` は承認呼び出しだけを検査する。ホストの同一モデル再選択の早期 return は固定版 `dist/core/agent-session.js:2103` で確認。タスク 6.3 の `[off]` 中の承認→切替後の配送、再起動、変更による失効は、この検証で対話アプリを再実行しておらず、独立に照合できる実機ログも成果物にない。**テスト:** 実 entry と隔離した両ファイルで既定ロールの優先、`.pi` 無視、承認/失効後のルートと badge、別 cwd での `global` 読み戻しを検証し、6.3 は `status` と faux provider の受信結果を別々に保存する。対象外にするとこれらは分割テストと実装セッションの記録への依存が残る。
- **[W-2] 設定の読み取り・承認通知の知識が重複している。** `packages/spirits/src/commands/role-settings.ts:133` と `packages/spirits/src/config.ts:126`（Pi キーの文字列解釈）、同 `config.ts:254` と `packages/spirits/src/commands/settings-store.ts:40`（スコープ型）、`config.ts:372,498`（ステップ項目解釈）、`packages/spirits/src/commands/register.ts:390` と `packages/spirits/src/commands/role-panel.ts:1015`（承認の失敗通知）。新旧 reader とテスト専用の任意注入を維持する構造は、本番に別実装がない。**実装:** 読み書きスコープと各項目のパーサーを共有し、承認を試みて通知する callback を呼び出し元で一つにする。対象外にすると片方だけの修正で本番と単層テスト、または二つの承認操作の表示が分かれる。
- **[W-3] ロールバックの手順に実行時点が書かれていない。** `README.md:144`、`docs/spirits-managed-pi.md:146`。`global` を解釈しない旧版へ戻した後に、新版の `/spirits-role global ...` は使えない。**文書:** 切り替え前は新版で `global`、切り替え後はユーザー設定へ手動コピーと明記する。対象外にすると復旧手順の一方は記載どおりには実行できない。

#### SPEC
- **[S-1] 合成の責任と注入点の形が design と異なる。** `openspec/changes/add-project-role-settings/design.md:38` は entry が合成し新たな共通モジュールは置かないとする。N-3、N-7、N-8 では reader が合成と表示型を所有し、`readSettings` と `roleSettings` の二系統と close 用オプションを増やした。**設計:** 残すなら module の所有範囲と各注入を残す理由を D2/D4 に追記する。取り除くなら entry で一つの view を合成し、routing にはその設定だけ、一覧には直接の終了 callback を渡す。対象外にすると設計と実装の責任分界が食い違い、BLOCKED は残る。
- **[S-2] `status` の非変更契約と、観測時の失効永続化が衝突する。** `openspec/changes/add-project-role-settings/specs/managed-commands/spec.md:195,474`。`packages/spirits/src/commands/register.ts:400` からの読み取りも承認記録を更新しうる。**仕様:** 非変更の対象を role 設定・セッション・新規承認に限定し、既存承認の失効記録は例外と明記する。対象外にすると同じ status の実行に対して二つの契約が残り、BLOCKED は残る。
- **[S-3] 承認の禁止を表す規範語と本文が逆。** `openspec/changes/add-project-role-settings/specs/dual-model-routing/spec.md:79,81` と `openspec/changes/add-project-role-settings/specs/managed-commands/spec.md:429` は「使わなければならない (MUST NOT)」。同 `managed-commands/spec.md:403` の badge シナリオ見出しも、本文の「再読み込みを待たず」と逆。**仕様:** 禁止文を「使ってはならない」に直し、badge 見出しを次の描画で失効が反映される表現に直す。対象外にすると意図と逆の文言が本仕様に残り、BLOCKED は残る。

### 判定に数えない指摘
なし。作業ツリーに同居する tsrepl 後着集約は別変更。`packages/spirits/src/repl/child-entry.ts:269` 等の差分は `openspec/changes/archive/2026-12-05-bound-tsrepl-late-notices/tasks.md:5–8` に対応し、本変更の差分には帰属させない。全スイートには含めた。

### 未検証の項目
環境によるスイートの実行拒否なし。実アプリの対話証跡の不足は W-1。`tmux-verify` のシェルテスト成功を、アプリの承認やルーティングを実測した証拠には使っていない。

### 意図からの照合
本文 20 行 / 上限 60。保存・unset・文法と一覧は A1/A4、cwd と合成は A2/A3、承認・表示は A5–A7。互換ランナーの明示 `global` 保存と `pi.getSettings()` 読み戻しはタスク 6.4（`scripts/managed-pi-compat/run.ts:1907–1944`、`scripts/managed-pi-compat/fixtures/probe-extension.ts:387`）。Pi の既定、セッション記録、依存と配布物は変更していない。意図から辿れない追加の挙動変更なし。

### verify1 との突き合わせ
提案 1 の直接テスト不足は W-1 に採用。提案 2 は承認境界に関わるため C-1 に昇格。次の読み取りで直っても、その前の解決が保証違反であることは変わらない。verify1 の一覧・badge の判定は、隔離された旧経路と実際の reader をつないだ経路の差を見落としていた。アーカイブ可の結論は採用しない。

### 次の手順
C-1〜C-6 を apply で修正し、S-1〜S-3 を解決する。その後、このレポートを前回レポートとして再検証する。