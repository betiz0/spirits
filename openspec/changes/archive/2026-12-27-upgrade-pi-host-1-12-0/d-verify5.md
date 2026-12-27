## Deep Verification Report: upgrade-pi-host-1-12-0

- Verification target: b31d8ed9e7d4cd926bef8a0105bca5ca0725ff37..b31d8ed9e7d4cd926bef8a0105bca5ca0725ff37 (uncommitted changes: yes)
- Test command: `bash scripts/test-clean-env.sh`（隔離 HOME、`env -i`、`cd packages/spirits && bun test` を含む）
- strict validation: `openspec validate upgrade-pi-host-1-12-0 --strict` (success)
- Convention registry: docs/architecture/convention-registry.md (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: openspec/changes/upgrade-pi-host-1-12-0/d-verify4.md)

### Verdict
PASS WITH WARNINGS

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功（終了 0） |
| test | 成功 2727 / 失敗 0（169 ファイル、12395 assertions）。check 終了 0、install 171/0、tmux-verify 185/0 |
| convention check | 成功 9 / 失敗 0（全テスト内） |
| unverified | None |
| requirements | 意図どおり 1 / 1 |
| scenarios | 挙動確認 2 / 2、期待結果を十分に検査 1 / 2 |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未達 0 |
| duplication | 新規 0 |
| tasks | 完了 21 / 21 |

前回 C-1 は解消。W-1 は未解消（前回の修正対象外）。前回 SPEC はなし。今回の集計は CRITICAL 0、WARNING 2、SPEC 0。前回も同じ HEAD に未コミット差分があったため、前回の指摘箇所とその修正を再判定し、変更のない箇所は前回の結論を引き継いだ。

**C-1 の照合結果**：`tasks.md:81-89` と `docs/spirits-host-upgrade.md:740-751` に記載された実名・ポートを、`/tmp/h1120-replay-<tag>.log` の `session=` と `run-exit=0`、`/tmp/h1120-iso/verify-state/records/<session>.env` の `SESSION` と `PORT`、`evidence/tmux/<session>.exit` の値 0 と照合した。全 8 件一致し、基底名だけのファイルはない。各実名で同じ状態置き場の `bash scripts/tmux-verify.sh check --session <session>` を再実行して全件 `clean session=<session>`・終了 0。`/proc/net/tcp` と `/proc/net/tcp6` に対象ポートの LISTEN はなかった。

| 実セッション名 | 予約ポート | 記録の取得方法 |
|---|---:|---|
| `u1120-a-bc6176b8-24701c79` | 41883 | 再実行 |
| `u1120-a2-3973583c-c672e731` | 44371 | 再実行 |
| `u1120-b-863ca038-c386d51a` | 42889 | 既存ログから訂正 |
| `u1120-c-ce302f86-be193d58` | 47129 | 再実行 |
| `u1120-d-d4081574-dee9c120` | 32963 | 既存ログから訂正 |
| `u1120-e2-c3fbb8de-c4da641e` | 34473 | 既存ログから訂正 |
| `u1120-f2-00d367d5-b1f5a629` | 36579 | 既存ログから訂正 |
| `u1120-g3-1ade501b-03248cf0` | 45163 | 既存ログから訂正 |

`docs/spirits-host-upgrade.md:257` は `--session` の指定値ではなく `session=` の出力を使うと明記し、`scripts/tmux-verify.sh:512-513` の採番処理と一致する。一次測定の `evidence/primary-result.json` も `targetCommit` が HEAD に一致し、`compatibilityMet` は真、必須 32/32 が confirmed。今回の再検証では対話の再演ではなく、採用した各 run と回収結果の対応を検査した。

### Seams
None

D1〜D6 に新設予定なし。今回の証跡訂正による依存方向・公開 API・外部依存の追加なし。規約は全て SHALL。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の所属・依存・公開面・解決・循環・重複の検査が成功。規約・検査・許可表の緩和なし。

### Findings

#### CRITICAL
None

#### WARNING
- **[W-1] `@` 付きの観測を破棄しても表示テストが通る（未解消）**
  - Location: `packages/spirits/test/harness-intent-transcript.test.ts:744-764,887-901`、`packages/spirits/test/routing/fake-pi.ts:180-183`
  - Evidence: `packages/spirits/src/harness/intent/target.ts:145-154,190-194,206-214` は read/write/edit の先頭 `@` を保持して cwd から解決し、観測結果を CLI より優先する。テストは正規化と実ホストの read を検査するが、`@` 側のファイルが存在せず表示の期待値は空配列。観測を捨てて CLI に応答がない場合も同じ結果になる。ホーム展開、途中の `@`、`~rin` の保持は直接検査されている。
  - Fix target: Implementation
  - Recommendation: 規則 4。既存ケース内で `@openspec` 側にも別内容のファイルを置き、記録された絶対パスと本文を比較する。

- **[W-2] 6.2 の実測時間帯が差し替えた 3 件を含まない**
  - Location: `openspec/changes/upgrade-pi-host-1-12-0/tasks.md:80-85`
  - Evidence: 実測欄は `2026-12-27T01:22Z〜03:16Z` のままだが、採用した a・a2・c の `run-exit=0` を含むログの最終更新は同日 UTC 03:57:59、04:00:44、04:02:55。実名・終了コード・回収は一致しており、古いのは時間帯の説明だけ。
  - Fix target: Documents only
  - Recommendation: 規則 1。6.2 の元の実測時間帯と、a・a2・c の追加再実行の終了時刻を区別して記載する。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: A1・A2 は公式 Pi と型の直接更新、A3・A5 は今回限りの門の例外と一時 config。A4 は lock の推移依存、版の期待値・コメント、両上流版の記録、配布物と今回の実セッション別証跡。A6 は `observedPath` と既存テスト 2 件。手順 10 はチェックボックス外。
- next candidate / out of scope: なし。開始時からの `openspec/config.yaml`、検証履歴、Bun キャッシュを版上げの挙動変更に含めていない。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
指定がないため比較を省略。

### Failure Patterns
指定名と実行時識別子の混同 | apply | 実行ごとに生成される識別子をログから取得し、証跡の保存名と回収確認のキーを同じ実名に揃える。 | C-1

### Next Steps
深い検証の判定上は archive 可。W-2 の文書訂正後は再検証不要。手順 10 の正式再測定は既定の Workflow follow-up に従う。

### Fix Instructions
~~~text
/skill:openspec-apply-change upgrade-pi-host-1-12-0
深い検証のうち以下だけを修正する。記載外の修正・リファクタリング・テスト追加はしない。intent.md を変更しない。

## Fix documents
- [W-2] `openspec/changes/upgrade-pi-host-1-12-0/tasks.md:80-85`: 6.2 の実測時間帯が追加再実行を含まない。元の時間帯と a・a2・c の再実行ログの終了記録時刻（2026-12-27 UTC 03:57:59 / 04:00:44 / 04:02:55）を区別して記載する。証跡は変更しない（規則 1）。
## Not Fixing
- Next candidates: W-1
## When done
- `openspec validate upgrade-pi-host-1-12-0 --strict` と `cd packages/spirits && bun test` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~