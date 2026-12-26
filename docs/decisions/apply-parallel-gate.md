# `/spirits-apply` タスクグループ並列実行 判断ゲート

- 状態: 確定（2026-12-26）。**Go**
- 集計方法: `openspec/changes/archive/` の `spirits-apply-log.jsonl` 17 件、`tasks.md`、`design.md`、および `/agent/sessions/--home-betiz-projects-spirits--/` のセッション JSONL（1 行目 `cwd` が `/home/betiz/projects/spirits`、81 ファイル）を tsrepl で読み取った。
- 指定の `~/.spirits/agent/sessions/` はこの環境に存在せず、`SPIRITS_CODING_AGENT_DIR=/agent` が実体を `/agent/sessions/` に向けていたため、そこを対象とした。

## 1. 判定と基準に当てた数字

判定基準（集計前に固定、変更せず）:

- 「縮む change」: ケース C・同時 4 本がケース A より **30% 以上かつ 10 分以上**短い change
- **Go**: 縮む change が時間を測れた change の **3 分の 1 以上**
- **No-Go**: 3 分の 1 未満
- **判断できない**: 時間を測れた change が **8 件未満**

| 項目 | 値 |
|---|---|
| 対象 change | 17/17 |
| グループ数 | 87 |
| 時間を測れた change | 17/17（不明 0 件） |
| 縮む change | **12/17（70.6%）** |
| Go の閾値 | 17 ÷ 3 = 5.67 → **6 件** |
| 判定 | **Go**（12/17 ≥ 6/17） |
| ケース A 合計 | 1,125.6 分 |
| ケース C・4 本 合計 | 631.3 分（493.9 分の短縮、43.9%） |
| 縮む change の短縮幅 | 11.1 分 / 30.0%（add-numbered-review-reports）〜 88.6 分 / 74.6%（run-launcher-on-bundled-bun） |

集計済み値との照合:

| 項目 | 集計済み値 | 本次の集計 | 差 |
|---|---:|---:|---|
| グループ数 | 87 | 87 | なし |
| 全組数 | 205 | 205 | なし |
| ファイル競合 | 66 組 | 66 組 | なし |
| `packages/spirits/src/constants.ts` を編集したグループ | 25 | 25 | なし |
| ファイル競合だけを順番待ちにした最短段数 | 67 段 | **50 段** | **−17 段** |

67 段は、ファイル競合のみを先行制約として無制限並列で組んだときの各 change の最長連鎖を合算した値としては再現できなかった。自分の定義（同上）での値 50 段を使って以降の見積りを進める。違いの原因は記録からは分からない。

組の内訳（205 組）: ファイル競合 66 組、コード依存 15 組、最後の統合検証・統合確認グループへの依存 69 組、独立 55 組。

ケース B の 2 本と 4 本が 17 件すべてで同じ値になったのは、依存の連鎖がボトルネックで同時 2 本で既に飽和するため（ケース B = 依存 DAG の最長連鎖）。

## 2. change ごとの表

時間は分（小数点第 1 位）。C の短縮率は `(A − C4) / A`。「縮む」は C4 が A より 30% 以上かつ 10 分以上短い場合。

| change | グループ数 | A | B 2本 | B 4本 | C 2本 | C 4本 | C 短縮率 | 縮む |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| 2026-12-17-add-failure-patterns | 6 | 88.8 | 67.0 | 67.0 | 53.7 | 42.1 | 52.5% | はい |
| 2026-12-17-show-report-digest-at-run-end | 6 | 98.1 | 89.7 | 89.7 | 62.2 | 47.7 | 51.3% | はい |
| 2026-12-18-add-output-language | 7 | 82.8 | 82.8 | 82.8 | 45.0 | 27.1 | 67.3% | はい |
| 2026-12-18-align-fixed-value-constants | 6 | 54.5 | 45.5 | 45.5 | 31.7 | 24.3 | 55.3% | はい |
| 2026-12-19-add-apply-summary | 6 | 60.1 | 54.7 | 54.7 | 51.1 | 51.1 | 15.0% | いいえ |
| 2026-12-19-add-notes-compaction | 4 | 110.6 | 110.6 | 110.6 | 68.3 | 57.3 | 48.2% | はい |
| 2026-12-20-bundle-bun-in-managed-set | 5 | 69.5 | 65.5 | 65.5 | 52.8 | 42.5 | 38.8% | はい |
| 2026-12-20-reinforce-output-language | 3 | 9.4 | 9.4 | 9.4 | 6.2 | 5.8 | 38.5% | いいえ（短縮 3.6 分） |
| 2026-12-21-run-pi-from-npm-on-bundled-bun | 9 | 79.7 | 63.0 | 63.0 | 55.7 | 48.7 | 38.9% | はい |
| 2026-12-22-bundle-latest-openspec | 3 | 48.1 | 48.1 | 48.1 | 26.9 | 18.8 | 60.9% | はい |
| 2026-12-22-run-launcher-on-bundled-bun | 7 | 158.5 | 141.8 | 141.8 | 93.0 | 69.9 | 55.9% | はい |
| 2026-12-23-choose-clear-or-compact-on-role-switch | 6 | 115.9 | 111.6 | 111.6 | 89.6 | 79.7 | 31.3% | はい |
| 2026-12-23-run-host-commands-through-launcher | 3 | 24.0 | 18.7 | 18.7 | 18.7 | 18.7 | 22.2% | いいえ |
| 2026-12-24-fix-deep-verify-report-window | 5 | 48.6 | 44.8 | 44.8 | 36.2 | 32.5 | 33.0% | はい |
| 2026-12-25-add-numbered-review-reports | 4 | 24.3 | 17.3 | 17.3 | 14.9 | 13.2 | 45.8% | はい |
| 2026-12-25-fix-release-dir-commit-cross-device | 2 | 23.5 | 23.5 | 23.5 | 23.5 | 23.5 | 0.0% | いいえ |
| 2026-12-25-keep-unrunnable-checks-out-of-tasks | 5 | 29.3 | 28.3 | 28.3 | 28.3 | 28.3 | 3.3% | いいえ |

## 3. ケース C の組み直し方

全 change に共通して、複数グループが触るファイルごとにその編集タスクを 1 つの専用グループへ移し（ファイル競合を解消）、残りのタスクを元グループごとに独立させたうえで、最後の統合検証・統合確認グループを全グループの後に置いた。移したタスクの時間は「元グループの時間 ÷ 元グループのタスク数」で按分し、各グループは「それ以外」→「テスト・検査」の順、テスト・検査は全体で同時 1 本とした。

| change | 組み直し |
|---|---|
| 2026-12-17-add-failure-patterns | `src/index.ts`・`src/shared/failure-patterns.ts`・2 つのテストの共通編集を集約し、保管コア／ステップ供給／記録フック／スキル／文書の残タスクを並列化。 |
| 2026-12-17-show-report-digest-at-run-end | `src/constants.ts`・`test/constants-verify-report.test.ts`・`src/harness/review/html.ts` の共通編集を集約し、共有走査／verify 層／harness 層／文書を分離。 |
| 2026-12-18-add-output-language | `src/constants.ts`・`test/bundled-skills.test.ts`・複数 SKILL.md の共通編集を集約し、設定／intent／レビュー／深い検証／各スキル翻訳を並列化。 |
| 2026-12-18-align-fixed-value-constants | `docs/architecture/fixed-value-constants.md`・`src/constants.ts`・各置換対象の共通編集を集約し、定義側／scripts／src／数値／契約テストを分割。 |
| 2026-12-19-add-apply-summary | `src/commands/apply-run.ts`・`src/commands/apply-summary.ts` と対応テストの共通編集を集約。ただし 5 組のコード依存が残り短縮は 15.0%。 |
| 2026-12-19-add-notes-compaction | `src/harness/notes-compaction.ts`・`src/harness/memory.ts`・`docs/spirits-m4-harness.md`・README の共通編集を集約し、3 層の残タスクを並列化。 |
| 2026-12-20-bundle-bun-in-managed-set | `src/constants.ts`・`manifest.ts`・`install.ts`・`verify.ts` の共通編集を集約し、固定値／導入／子実行／基準版を分離。 |
| 2026-12-20-reinforce-output-language | `src/harness/install.ts`・`test/harness-install.test.ts` の共通編集を集約して 2 グループに分割。全体が 9.4 分と短く絶対短縮は 3.6 分。 |
| 2026-12-21-run-pi-from-npm-on-bundled-bun | `src/managed-pi/layout.ts`・`verify.ts`・`bin/bootstrap.ts`・`src/constants.ts` 等 18 ファイルの共通編集をファイル単位に集約し、9 グループを再構成。 |
| 2026-12-22-bundle-latest-openspec | `docs/spirits-design.md`・`bin/bootstrap.ts`・`src/constants.ts`・`src/update/openspec-artifact.ts` の共通編集を集約し、3 グループを再構成。 |
| 2026-12-22-run-launcher-on-bundled-bun | 4 つの `docs/*.md`・`bin/bootstrap.ts` 等の共通編集を集約し、Bootstrap 内部／資産生成／起動役／CI／インストーラ／自己更新の残タスクを並列化。 |
| 2026-12-23-choose-clear-or-compact-on-role-switch | `docs/spirits-managed-pi.md`・`src/commands/register.ts`・`src/constants.ts`・`src/routing/register.ts` の共通編集を集約し、測定／待機／固定値／境界／圧縮を分離。 |
| 2026-12-23-run-host-commands-through-launcher | 共通編集ファイルが 0 で、グループも 3 つのため組み直しの余地なし（A = B = C）。 |
| 2026-12-24-fix-deep-verify-report-window | `src/verify/register.ts`・`test/verify-report-register.test.ts` の共通編集を集約し、判定／保存で閉じる／印の引き取り／スキル文言を分離。 |
| 2026-12-25-add-numbered-review-reports | `src/harness/review/html.ts`・`test/harness-review-html.test.ts` の共通編集を集約し、書き込み／引数解析／スキル本文を分離。 |
| 2026-12-25-fix-release-dir-commit-cross-device | グループ 2 つのみで共通編集ファイルも 0。組み直しの余地なし。 |
| 2026-12-25-keep-unrunnable-checks-out-of-tasks | `test/bundled-skills.test.ts` の共通編集を集約。3 つの SKILL.md グループは元から独立だが、全体が短く短縮は 3.3%。 |

## 4. コード依存とした組と、その根拠

ファイル競合がない 139 組のうち、`summary.interfaces` と `tasks.md` の記述から「後のグループが前のグループで作った関数・型・定数・ファイルを使う」と判定した 15 組。最後の統合検証・統合確認グループへの依存 69 組は別扱い（全グループ依存の規則による）。

| change | 組 | 根拠（`summary.interfaces` / `tasks.md`） |
|---|---|---|
| add-failure-patterns | 1 → 2 | 2.2「shared (1.2) の選択関数を直接呼び」、2.1 が 1.1 の定数を使用 |
| show-report-digest-at-run-end | 1 → 5 | 5.1 が g1 作成の `shared/markdown-sections.ts` の import 方向を規約検査 |
| show-report-digest-at-run-end | 2 → 5 | 5.1 が g2 作成の `verify/digest.ts` の import 方向を規約検査 |
| show-report-digest-at-run-end | 3 → 5 | 5.1 が g3 作成の `harness/review/digest.ts` → `harness/review/html.ts` の逆向き import を規約検査 |
| align-fixed-value-constants | 1 → 2 | 2.1〜2.4 の scripts が g1 で追加した `RELEASE_ARTIFACT_NAME` 等を import |
| add-apply-summary | 1 → 3 | 3.1 が g1 の全文進行ログ形式を入力として要約を組み立てる |
| add-apply-summary | 2 → 3 | 3.1 が g2 の `readProjectRoot`（`root.path`）と `APPLY_SUMMARY_*` 定数を使用 |
| add-apply-summary | 2 → 4 | 4.1/4.2 が g2 の `apply-summary.md` 名と `APPLY_SUMMARY_*` 見出し定数を使用 |
| add-apply-summary | 2 → 5 | 5.1 が g2 の `APPLY_SUMMARY_*` 定数を使ってまとめを作り直す |
| add-apply-summary | 3 → 5 | 5.1 が g3 の `commands/apply-summary.ts` の組み立て関数を再投入で呼ぶ |
| run-pi-from-npm-on-bundled-bun | 1 → 2 | 2.1/2.2 が g1 の `managedSetId()` と `MANAGED_PI_*_ASSET_NAME` 等を使用 |
| run-pi-from-npm-on-bundled-bun | 3 → 5 | 5.1「descriptor の `launchCommand()` を使い」 |
| run-pi-from-npm-on-bundled-bun | 3 → 7 | 7.1「D3 の `launchCommand()` を再利用し」 |
| run-launcher-on-bundled-bun | 1 → 2 | 2.1 の `scripts/build-binaries.ts` が g1 の `bin/bootstrap-helper.ts` を Bootstrap 資産としてコンパイル |
| choose-clear-or-compact-on-role-switch | 3 → 4 | 4.2 が g3 の `FIT_CONFIRM_*` / `fitConfirmQuestion` / `FIT_GATE_INFLIGHT_NOTICE` を使用 |

## 5. 並列向きの change を見分ける条件

`tasks.md` と `design.md` だけで事前判定できる条件は次の 4 つすべてを満たすこと。

1. `tasks.md` の実装グループが **3 つ以上**あり、タスク総数が **8 つ以上**ある
2. 複数グループが触れる共通ファイル（各タスクが `tasks.md` で指定するパスから対応付けられる）が **2 つ以上**ある
3. 後続グループが先行グループの新規 API・定数を参照するコード依存（`tasks.md` の「1.2 の選択関数」のような前方参照、`design.md` の決定から読めるもの）が **3 組以下**である
4. 全タスクが 1 グループに偏らず、統合検証・統合確認の最後のグループ以外に並列化できるまとまった作業がある

| change | グループ | タスク | 共通ファイル | コード依存 | 条件 | 実際に縮んだか |
|---|---:|---:|---:|---:|---|---|
| add-failure-patterns | 6 | 14 | 4 | 1 | 満たす | はい |
| show-report-digest-at-run-end | 6 | 18 | 6 | 3 | 満たす | はい |
| add-output-language | 7 | 21 | 7 | 0 | 満たす | はい |
| align-fixed-value-constants | 6 | 29 | 10 | 1 | 満たす | はい |
| add-apply-summary | 6 | 11 | 4 | 5 | 満たさない（3） | いいえ |
| add-notes-compaction | 4 | 19 | 7 | 0 | 満たす | はい |
| bundle-bun-in-managed-set | 5 | 17 | 6 | 0 | 満たす | はい |
| reinforce-output-language | 3 | 7 | 2 | 0 | 満たさない（1） | いいえ |
| run-pi-from-npm-on-bundled-bun | 9 | 22 | 18 | 3 | 満たす | はい |
| bundle-latest-openspec | 3 | 9 | 5 | 0 | 満たす | はい |
| run-launcher-on-bundled-bun | 7 | 14 | 14 | 1 | 満たす | はい |
| choose-clear-or-compact-on-role-switch | 6 | 12 | 5 | 1 | 満たす | はい |
| run-host-commands-through-launcher | 3 | 11 | 0 | 0 | 満たさない（2） | いいえ |
| fix-deep-verify-report-window | 5 | 13 | 2 | 0 | 満たす | はい |
| add-numbered-review-reports | 4 | 10 | 2 | 0 | 満たす | はい |
| fix-release-dir-commit-cross-device | 2 | 8 | 0 | 0 | 満たさない（1, 2） | いいえ |
| keep-unrunnable-checks-out-of-tasks | 5 | 6 | 1 | 0 | 満たさない（1, 2） | いいえ |

12/12 の縮む change が満たし、5/5 の縮まない change がいずれかを満たさない。

## 6. 測れなかったものと、見積りに含めていないもの

- **測れなかったもの**: なし。87/87 グループについて、開始（`<skill name="sprt-opsx-apply"` を含む user メッセージ）と終了（対応する `chunk` の `ts`）がセッションログで特定できた。グループ区間内で「利用者の返答を待っていた」記録は検出されず、差し引き時間は 0 ms（区間内のユーザー入力は bundle-bun-in-managed-set グループ 2 の 1 件のみで、直前の system エントリとの間隔 0 秒の作業指示であり待ちではない）。
- **見積りの前提**: 各グループは「それ以外」→「テスト・検査」の順、テスト・検査（`bun test` / `bun run check` / `scripts/test-clean-env.sh` 等、assistant の toolCall と toolResult の `timestamp` 差、重複区間は和集合で 1 回）は全グループを通して同時 1 本。並列実行の待ち時間は短縮見積りに含め、セッションログ上の実測はそのままケース A として用いた。
- **見積りに含めていないもの**: worktree の準備、変更の統合（merge）、コンフリクト解消、並列エージェントの起動オーバーヘッド、実機確認用の隔離 HOME・fixture 準備。したがって実運用ではここに示す短縮時間より短縮幅が小さくなる可能性があるが、その差分は記録からは分からない。
- **ケース C の近似**: 進行ログの `files` はグループ単位で、タスク単位の編集ファイルは記録にない。そのためタスクへのファイル割り当ては `tasks.md` の記述に基づく均等割り（round-robin）で近似し、移したタスクの時間は元グループの時間をタスク数で割った値とした。コード依存は元グループ間の 15 組を、組み直し後のグループへ保存的に写した。
- **集計済み「67 段」との差**: 上記のとおり自分の集計では 50 段。基準となる Go / No-Go 判定（12/17 vs 6/17）はこの差に依存しない。
