## Deep Verification Report: upgrade-pi-host-1-12-0

- Verification target: b31d8ed9e7d4cd926bef8a0105bca5ca0725ff37..b31d8ed9e7d4cd926bef8a0105bca5ca0725ff37 (uncommitted changes: yes)
- Test command: `bash scripts/test-clean-env.sh`（隔離 HOME、`env -i`、`cd packages/spirits && bun test` を含む）
- strict validation: `openspec validate upgrade-pi-host-1-12-0 --strict` (success)
- Convention registry: docs/architecture/convention-registry.md (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: openspec/changes/upgrade-pi-host-1-12-0/d-verify3.md)

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 成功 2727 / 失敗 0（169 ファイル、12395 assertions）。check 終了 0、install 171/0、tmux-verify 185/0 |
| convention check | 成功 9 / 失敗 0（全テストに含む） |
| unverified | None |
| requirements | 意図どおり 1 / 1 |
| scenarios | 挙動確認 2 / 2、期待結果を十分に検査 1 / 2 |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未達 0 |
| duplication | 新規 0 |
| tasks | チェック済み 21 / 21、完了条件を確認 20 / 21（6.2 が未達） |

指定の `d-verify3.md:1-3` は確認質問のみで HEAD・指摘・判定はない。質問が指す同じ変更の `d-verify2.md` の指摘を照合した。前回も未コミットで差分を完全には分離できないため、修正対象にない箇所は前回の結論を引き継いだ。C-1 は再実行済みだがセッション別保存が未解消、W-1 は未解消（前回修正対象外）、W-2 は解消、SPEC はなし。

一次 JSON は公式 Pi 1.12.0、対象とランナーの SHA は HEAD に一致、必須 32/32 confirmed、全体 46 confirmed / 3 not-run / 0 failed、互換性成立。`dist` の SHA256 照合は 6 件成功。6.3 の再取得分 `/tmp/h1120-help-again.txt` は保存版に一致し、6.4 の `/tmp/h1120-smoke-again.log` は 0.9.14 からの更新、両経路の初回起動と成功を記録。7〜8 の再実行記録も確認した。W-2 は `evidence/primary-result.json:1303` と `docs/spirits-host-upgrade.md:765` が 5 ms、`tasks.md:78` と `git show --stat HEAD` が `fix(compat):` で一致した。

### Seams
None

D1〜D6 に新設予定なし。既存依存の版更新と観測パスの処理変更で、公開 API・依存方向・許可表の追加なし。全て SHALL の ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は所属・依存・公開面・解決・循環・重複の検査を通過。基数は 0 のまま。

### Findings

#### CRITICAL
- **[C-1] 6.2 の再実行で少なくとも 5 本の終了記録が実セッション名に対応していない**
  - Location: `openspec/changes/upgrade-pi-host-1-12-0/tasks.md:79-89`、`docs/spirits-host-upgrade.md:257-260,744-751`、`scripts/tmux-verify.sh:512-513`、`/tmp/h1120-driver.ts:97,115-116`
  - Evidence: 8 本の `.exit` はすべて 0 で、12/27 00:31:55 UTC の一次成功より後の 01:22:53〜03:16:46 に更新された。旧日時の問題は解消。ただし `run` は指定名にハッシュを追加する。例えば `/tmp/h1120-replay-b.log:1-2` は `session=u1120-b-863ca038-c386d51a` と `run-exit=0`、同名の状態記録はポート 42889。保存先は `evidence/tmux/u1120-b-863ca038.exit:1` で、実セッション名のファイルはない。ドライバーは `check` に `s.name`、保存には `s.baseName` を使う。同じ基底名の b の状態記録は 5 本あり、試行を区別できない。d、e2、f2、g3 もログと状態記録にある末尾 `-dee9c120`、`-c4da641e`、`-b1f5a629`、`-03248cf0` が保存名から欠落した。手順 7 は実セッション名の終了記録がない run を証拠に数えない。実行失敗ではなく、チェック済みタスクの証跡の不足。
  - Unmet condition: 各採用 run の `session=`、終了コードの保存名、同じ状態置き場の `check --session` と予約ポートが一対一で対応し、再試行と区別できること。
  - Fix target: Implementation
  - Recommendation: 規則 1。6.2 の各 run で実際に出力された `session=` を一貫して使う。現存するログと状態記録から対応が確定する分は、直後に取得済みの終了コードを実名の `.exit` に訂正し、実名・clean・ポート解放をタスクと手順書に同期する。対応を復元できない分だけ再実行して直後に実名で保存する。成立済みの一次測定は変更しない。

#### WARNING
- **[W-1] `@` 付き観測の破棄を表示テストで検出できない**
  - Location: `packages/spirits/test/harness-intent-transcript.test.ts:744-764,887-901`、`packages/spirits/test/routing/fake-pi.ts:180-183`
  - Evidence: 実ホストの read は `@` 付きの不存在を報告し、正規化関数は `@` を保持する。表示側の期待は空配列で、観測を捨てて CLI の応答がない場合も同じ結果になる。実装 `packages/spirits/src/harness/intent/target.ts:145-154,190-194,206-214` は read/write/edit のパスを保持して cwd から解決し、CLI より優先する。ホーム展開と `a@b`、`~rin` の不変は直接検査済み。
  - Fix target: Implementation
  - Recommendation: 規則 4。既存ケースで `@openspec` 側にも別内容のファイルを置き、その絶対パスと本文が記録されることを比較する。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: A1・A2 は固定版と型 2 件、lock の Pi 8 件の直接更新。A3・A5 は 17.61 / 17.66 時間での今回限りの例外と一時 config、リポジトリの bunfig は不変。A4 は推移依存、fixture・期待値・コメント、両上流版と配布物の実測記録。対話証跡は C-1。A6 は観測パスと既存 2 テスト。手順 10 は Workflow follow-up のみ。
- next candidate / out of scope: なし。開始時の `openspec/config.yaml`、検証履歴と `.bun/install/cache` の生成物は版上げの挙動変更に含めていない。fit gate 修正は基点の独立コミット。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
指定がないため省略。

### Failure Patterns
前提失敗後の旧検証結果の流用 | apply | 前提の再測定後は依存する検証を順に取り直し、各 run の出力した実セッション名で回収結果を保存する。 | C-1

### Next Steps
C-1 の証跡を訂正し、このレポートを指定して再検証する。archive は保留。

### Fix Instructions
~~~text
/skill:openspec-apply-change upgrade-pi-host-1-12-0
深い検証のうち以下だけを修正する。記載外の修正・リファクタリング・テスト追加はしない。intent.md を変更しない。

## Fix implementation
- [C-1] `openspec/changes/upgrade-pi-host-1-12-0/tasks.md:79-89`、`docs/spirits-host-upgrade.md:257-260,744-751`: 6.2 の終了記録と実セッション名が一致しない。全採用 run の `session=` と同じ状態置き場の実名・予約ポート・check 結果を照合し、対応が確定する分は直後に取得済みの終了コードを `evidence/tmux/<実セッション名>.exit` に訂正する。復元できない分だけ再実行し、`--session` に渡した基底名ではなく出力された `session=` で直後に保存する。実名、clean、ポート解放を tasks と手順書に同期する。一次測定は維持する（規則 1）。
## Not Fixing
- Next candidates: W-1
## When done
- `openspec validate upgrade-pi-host-1-12-0 --strict` と `cd packages/spirits && bun test` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~