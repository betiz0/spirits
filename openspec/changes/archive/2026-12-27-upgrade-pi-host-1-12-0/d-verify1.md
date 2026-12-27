## Deep Verification Report: upgrade-pi-host-1-12-0

- Verification target: 815474043254bdeaecb903918218f1a8fbd40123..815474043254bdeaecb903918218f1a8fbd40123 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（隔離 HOME、env -i）
- strict validation: `openspec validate upgrade-pi-host-1-12-0 --strict` (success)
- Convention registry: docs/architecture/convention-registry.md (changes since the base: no)
- verify1 report: openspec/changes/upgrade-pi-host-1-12-0/verify1.md
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 成功 2727 / 失敗 0（169 ファイル、12395 assertions）。`bun run check` も成功 |
| convention check | 成功 9 / 失敗 0（全 SHALL、全体テスト内） |
| unverified | None |
| requirements | 意図どおり 1 / 1 |
| scenarios | 挙動確認 2 / 2、期待結果を十分に検査 1 / 2 |
| out-of-spec changes | 挙動変更あり 1 / なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未達 0 |
| duplication | 新規 1（C-1 内の要約 usage） |
| tasks | チェック済み 21 / 21。手順 6 の成立時点は C-1 参照 |

### Seams
None

D1〜D6 は新しい境界を計画していない。既存の依存の版更新と既存 `usage` オプションの利用であり、新 API・依存方向・ホストソース差分はない。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の実リポジトリ検査・fixture 検査は成功。規約・例外表・判定式の緩和なし。

### Findings

#### CRITICAL
- **[C-1] ホスト版に依存しないランナー修正を同梱し、その修正後の結果で手順 6 を合格にしている**
  - Location: `scripts/managed-pi-compat/fit-gate.ts:91-95,112-117`、`openspec/changes/upgrade-pi-host-1-12-0/spirits-apply-log.jsonl:7,27`、`openspec/changes/upgrade-pi-host-1-12-0/tasks.md:7,77-80`
  - Evidence: 適用ログ 7 行目では旧 1.10.0 と 0.10.6 bundle でも再現し、修正に範囲承認が必要と記録。6.1 未成立のまま 6.2〜6.4 を完了し、27 行目で会話の応答 usage を固定値から messages の JSON 長に応じた値へ変更し、同じ dist で再測定した。`evidence.ts:245-247,319-322` と `run.ts:2741` では初回の fit gate 3 件の not-run は公式モードの失敗になる。`docs/spirits-host-upgrade.md:575-579,766` は失敗時の中止と順序を完了条件とし、原因を 12/23 の測り方への追従漏れと記録する。さらに要約時も `fake-provider.ts:36,349` の既定 2/2/4 ではなく 1/1/2 を返し、既定値維持という説明と異なる。判定式を弱めたわけではないが、測定入力の挙動変更は実在する。
  - Unmet condition: `intent.md:23` が除外した既存問題の修正を版上げに混ぜず、所定のランナーで一次測定が成立してから後続手順へ進むこと。後からの成功だけではこの条件を満たさない。
  - Fix target: Implementation
  - Recommendation: 規則 1。既存 fixture の修正を版上げの差分から分離し、独立に承認・反映されたランナーを前提に版上げの手順 6 から後続の検証を順に取り直す。前提が整わない間は 6.1 を未完了に戻し、失敗時の中止・固定値の一括復元規則に従う。今回の変更で別の usage 値や判定の例外を追加しない。

#### WARNING
- **[W-1] `@` 付き観測を無視しても表示テストが通る**
  - Location: `packages/spirits/test/harness-intent-transcript.test.ts:744-764,891-892`、`packages/spirits/test/routing/fake-pi.ts:180-183`
  - Evidence: 実ホストで別名を開けないことと正規化関数の戻り値は検査している。一方で実在するのは裸のパスだけで、`@` 側の期待値は空。観測を捨てて CLI にフォールバックしても fake に応答がなく同じ空になる。`target.ts:146-154,190-194,206-214` 自体は `@` を保って cwd から解決し、CLI より優先する。ホーム短縮形と `a@b`・`~rin` は直接検査済み。
  - Fix target: Implementation
  - Recommendation: 規則 4。既存の 1 ケース内で `@openspec` 側にも別内容のファイルを置き、その絶対パスと内容が記録されることを比較する。テスト件数は増やさない。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: A1・A2 は devDependencies、lock の Pi 8 件、`PINNED_PI` が直接 1.12.0。A3・A5 は 17.61 / 17.66 時間の例外記録、8 件限定の一時 config とリポジトリの bunfig 無変更。A4 は minimatch・semver、版 fixture・コメント、手順 9 の 5 文書、両上流版の記録と実測証跡。A6 は既存の read/write/edit 共通経路とテスト 2 件。単独 `~` はホームに展開後も intent ファイルではなく、対象パスの `~/` 展開と衝突しない。
- `dist` の全 6 checksum に成功。一次 JSON は 1.12.0、対象 HEAD、必須 32/32 confirmed、全 49 件中 confirmed 46 / not-run 3 / failed 0。tmux 終了記録 8 本はすべて 0。互換性・対話・自己更新・clean-env は適用時の証跡を照合し、本検証の全テスト実行とは区別した。手順 10 はチェックボックス外。
- next candidate: なし。out of scope: C-1。既存の観測項目を増やさないことと、旧ホストでも発生する既存問題を直さないことは別条件。`openspec/config.yaml` は開始時からの差分で、今回の変更に帰属させていない。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
verify1 独自の指摘なし。要件の実装と全テスト成功は一致。必須観測は 31 件ではなく JSON の重複なし 32 件。verify1 は製品側のパス変更に注目し、実測を成立させたランナー変更と初回失敗時の手順を切り分けていないため C-1 を見落とした。W-1 は空表示になる別経路を考慮していない。現時点で archive 可とはしない。

### Next Steps
C-1 のみを apply で扱い、前提が整ってから本レポートを渡して再検証する。archive は保留。

### Fix Instructions
~~~text
/skill:openspec-apply-change upgrade-pi-host-1-12-0
深い検証のうち以下だけを修正する。記載外の修正・リファクタリング・テスト追加をしない。intent.md を変更しない。

## Fix implementation
- [C-1] `scripts/managed-pi-compat/fit-gate.ts:91-95,112-117`、`openspec/changes/upgrade-pi-host-1-12-0/tasks.md:7,77-80`: 旧ホストでも再現する既存 fixture 修正を版上げに混ぜず、手順 6 の成功後に次へ進む条件が未達。fixture 修正を今回の差分から分離する。独立に承認・反映されたランナーが用意できるまでは 6.1 を未完了に戻し、共通の失敗条件どおり今回の pin 3 点のみを同じ基点へ復元して停止する。前提成立後は版上げ手順に従い手順 6 から後続の検証を順に取り直し、実測記録を同期する。別の usage 値や判定例外を追加しない（規則 1）。
## Not Fixing
- Next candidates: W-1
## When done
- `openspec validate upgrade-pi-host-1-12-0 --strict` と `cd packages/spirits && bun test` を実行し、項目別に変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~