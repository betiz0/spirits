## Deep Verification Report: upgrade-pi-host-1-12-0

- Verification target: b31d8ed9e7d4cd926bef8a0105bca5ca0725ff37..b31d8ed9e7d4cd926bef8a0105bca5ca0725ff37 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（隔離 HOME、`env -i`）
- strict validation: `openspec validate upgrade-pi-host-1-12-0 --strict` (success)
- Convention registry: docs/architecture/convention-registry.md (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: openspec/changes/upgrade-pi-host-1-12-0/d-verify1.md)

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 成功 2727 / 失敗 0（169 ファイル、12395 assertions）。`bun run check` も終了 0 |
| convention check | 成功 9 / 失敗 0（全体テスト内） |
| unverified | None |
| requirements | 意図どおり 1 / 1 |
| scenarios | 挙動確認 2 / 2、期待結果を十分に検査 1 / 2 |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未達 0 |
| duplication | 新規 0 |
| tasks | チェック済み 21 / 21、順序を含む完了を確認できないもの 1 件以上（6.2） |

前回 HEAD `815474043254bdeaecb903918218f1a8fbd40123` からの差分と未追跡ファイルを照合。前回は未コミット状態のため、前回指摘とその修正箇所を再判定し、変更のない箇所は前回結論を引き継いだ。前回 C-1 は一部解消・全体では未解消、W-1 は未解消、前回 SPEC はなし。今回の必須検査の実行拒否はない。

### Seams
None

D1〜D6 に新設予定なし。独立コミットの fixture は既存の `usage` を使用し、今回の版上げ差分には含まれない。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は全て SHALL。所属・依存・解決・循環・重複を検査する全体テストに失敗なし。許可表・検査・重複基数の緩和なし。

### Findings

#### CRITICAL
- **[C-1] 独立コミットと一次再測定は成立したが、その後の対話検証の証跡が旧 run のまま（前回 C-1 未解消）**
  - Location: `openspec/changes/upgrade-pi-host-1-12-0/tasks.md:77-91,110`、`openspec/changes/upgrade-pi-host-1-12-0/evidence/tmux/u1120-a-bc6176b8.exit:1`、`docs/spirits-host-upgrade.md:257,579`
  - Evidence: `git show --stat HEAD` は `fit-gate.ts` だけで、同ファイルの HEAD 差分は空。要約は 2/2/4。再生成物の `sha256sum -c` は 6 件とも成功。12/27 00:31:55 UTC の一次 JSON は `targetCommit` と `runnerProvenance.commit` がともに `b31d8ed9e`、Pi 1.12.0、必須 32/32 と fit gate 3 件が confirmed、全 49 件中 confirmed 46 / not-run 3 / failed 0、互換性成立。一方、6.2 の実測記録は 12/26 13:22〜13:36 UTC のみ。`evidence/tmux/` 全 8 本は終了 0 だが更新日時も 12/26 13:28〜13:36 で、一次成功後の run に対応する終了記録がない。手順 7 は実行直後に終了コードを残し、記録のない run を証拠に数えない。8.1 の「再確認」や同じ digest はこの条件を満たさない。6.3 の再取得分 `/tmp/h1120-help-1120.txt` は保存済み本文と一致した。
  - Unmet condition: 手順 6 成功後に手順 7 を実行し、そこで得た各 run の終了記録と clean 判定を根拠として後続へ進むこと。
  - Fix target: Implementation
  - Recommendation: 規則 1。成立済みの 6.1 は維持し、6.2 から手順 9 まで順に取り直す。各対話 run の実終了コードを直後にセッション別に保存し、同一状態置き場での clean とポート解放、後続検査の結果を実施日時とともに同期する。旧結果の時刻やラベルだけを変更しない。

#### WARNING
- **[W-1] `@` 付き観測を破棄しても表示テストが通る（前回 W-1 未解消、前回修正対象外）**
  - Location: `packages/spirits/test/harness-intent-transcript.test.ts:744-764,891-892`、`packages/spirits/test/routing/fake-pi.ts:180-183`
  - Evidence: 裸のパスだけが実在し、`@` 側は空配列を期待する。観測を捨てても CLI に fake の応答がなく空になる。`target.ts:146-154,190-194,206-214` は実際には read/write/edit で `@` を保持し、cwd から解決して CLI より優先する。ホーム短縮形、途中の `@`、`~rin` は直接検査される。
  - Fix target: Implementation
  - Recommendation: 規則 4。既存ケース内で `@openspec` 側にも別内容のファイルを置き、その絶対パスと本文が記録されることを比較する。

- **[W-2] 一次再測定の実測値とコミット件名が記録に一致しない**
  - Location: `docs/spirits-host-upgrade.md:765`、`openspec/changes/upgrade-pi-host-1-12-0/tasks.md:78`、`openspec/changes/upgrade-pi-host-1-12-0/evidence/primary-result.json:1303`
  - Evidence: 手順書は孤児なし 6 ms、今回の一次 JSON は 5 ms。6.1 の件名は `fit(compat):` だが `git show --stat HEAD` では `fix(compat):`。終了判定や SHA は変わらない。
  - Fix target: Documents only
  - Recommendation: 規則 2。一次 JSON に合わせて 5 ms とし、件名の接頭辞を `fix(compat):` に訂正する。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: A1・A2 は両 devDependencies、lock の Pi 8 件と `PINNED_PI` の直接更新。A3・A5 は 17.61 / 17.66 時間での今回限りの例外と一時 config、リポジトリの bunfig 無変更。A4 は推移依存、版の期待値・コメント、実測値と両上流版の説明、一次証跡の更新。A6 は共通のパス解決と既存テスト 2 件。A4 の実行順序は C-1 参照。
- next candidate / out of scope: なし。前回の fixture 変更は独立済み。開始時からの `openspec/config.yaml` 差分は今回に帰属させない。手順 10 はチェックボックス外。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
今回 verify1 の指定はなく比較を省略。指定された `d-verify1.md` を前回の深い検証として使用した。

### Failure Patterns
前提失敗後の旧検証結果の流用 | apply | 前提の検査が失敗したら停止し、解消後に依存する検査を順に実行して各 run の証跡を残す。 | C-1

### Next Steps
C-1 と W-2 のみを apply で修正し、今回の報告を渡して再検証する。archive は保留。

### Fix Instructions
~~~text
/skill:openspec-apply-change upgrade-pi-host-1-12-0
深い検証のうち以下だけを修正する。記載外の修正・リファクタリング・テスト追加はしない。intent.md を変更しない。

## Fix implementation
- [C-1] `openspec/changes/upgrade-pi-host-1-12-0/tasks.md:77-91,110`、`docs/spirits-host-upgrade.md:257,579`: 6.1 成功後の 6.2 の実終了記録がない。独立コミットと 6.1 は維持し、6.2 から手順 9 まで順に取り直す。隔離した各対話 run の実終了コードを直後に `evidence/tmux/<session>.exit` に保存し、同じ状態置き場での clean、ポート解放、後続の 6.3〜6.4・7.1〜7.3・8.1〜8.2 の実施日時と結果を同期する。旧結果の時刻やラベルだけを変更しない（規則 1）。
## Fix documents
- [W-2] `docs/spirits-host-upgrade.md:765` の孤児なしの時間を一次 JSON の 5 ms に合わせ、`openspec/changes/upgrade-pi-host-1-12-0/tasks.md:78` の独立コミット件名を `fix(compat):` に訂正する（規則 2）。
## Not Fixing
- Next candidates: W-1
## When done
- `openspec validate upgrade-pi-host-1-12-0 --strict` と `cd packages/spirits && bun test` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~