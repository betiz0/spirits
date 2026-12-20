## Deep Verification Report: bundle-bun-in-managed-set

- Verification target: afab55fdae2b437078682d715d8a0df8ae70edb4..afab55fdae2b437078682d715d8a0df8ae70edb4 (uncommitted changes: yes)
- Test command: `HOME=/tmp/spirits-reverify-rcQcluiv bash scripts/test-clean-env.sh check test`（`bun run check` と `cd packages/spirits && bun test`）
- strict validation: `openspec validate bundle-bun-in-managed-set --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/bundle-bun-in-managed-set/d-verify2.md`)

### Verdict
FAIL

前回の修正指定 C-2、C-3 は両方とも解消した。前回 W-2 の起動結果を実測し、隔離経路では仕様が指定した復旧コマンドが表示されないことを確認した。テスト不足だけではないため、この部分を C-4 として再判定した。修正による新たな悪化ではない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 成功 2566 / 失敗 0（168 ファイル、11407 アサーション） |
| convention check | 成功 7 / 失敗 0（SHALL 9 規約。別途 `bun run check` 成功） |
| unverified | None |
| requirements | 意図どおり 3 / 4 |
| scenarios | 動作確認 12 / 13、実質的なテスト 12 / 13 |
| out-of-spec changes | 動作変更あり 0 / なし 0 |
| seams | 追加 7（Decision あり 7 / なし 0）、効果未達 0 |
| duplication | 環境変数名の複製 1（D6、今回の修正で追加 0） |
| tasks | 完了 17 / 17 |

前回も同じ main の HEAD 上で未コミットだったため、前回時点のツリーとの差分だけは復元できない。基点からの追跡差分 38 ファイルと未追跡の変更資料を照合し、前回指摘箇所・修正経路と機械的停止条件以外は前回の結論を引き継いだ。開始時と判定前の作業ツリー指紋は一致。過去ログはテスト成績に使用していない。

導入・不一致時の既存一式保持・repair、旧形式の隔離起動・コンパイル版での再導入、セルの現行・非 managed・旧形式の選択、開発ゲートの下限・警告・コンパイル時のスキップ・通常起動は前回の結論を維持。未達は「Bun の欠落時の起動拒否」の復旧表示。検査の除外、規約の緩和、テストの無効化はない。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | Bun を含む manifest | boundary | `packages/spirits/src/managed-pi/manifest.ts:55` | D1 | None | None |
| N-2 | 保存形式の判別 | abstract type | `packages/spirits/src/managed-pi/manifest.ts:77` | D10 | None | None |
| N-3 | 一式内の実行ファイル位置 | boundary | `packages/spirits/src/managed-pi/layout.ts:74` | D3 | None | None |
| N-4 | npm の取得元 | external dependency | `packages/spirits/src/managed-pi/manifest.ts:101` | D4 | None | None |
| N-5 | セル用 Bun の環境変数 | extension point | `packages/spirits/src/managed-pi/environment.ts:35` | D5、D6 | ARCH-REPL、ARCH-SPIRITS-LAYER | None |
| N-6 | digest と検証済みパス | boundary | `packages/spirits/src/managed-pi/verify.ts:51` | D3、D5 | None | None |
| N-7 | 起動時のパス受け渡し | boundary | `packages/spirits/src/managed-pi/launch.ts:154` | D5 | None | None |

### Findings

- **C-2：解消**。`packages/spirits/src/managed-pi/default-route.ts:169-192` は `options.compiled` が真のときだけ旧形式の再導入を判定する。旧形式 fixture に `compiled: false`、`version: "0.0.0-dev"` と取得時に失敗する関数を渡し、取得 0 回、`current/pi/pi` への起動要求、セル用変数なし、`exitCode: 0, launched: true` を確認。未導入のソース起動は同 `:228` で従来どおり拒否。コンパイル版の再導入テストも成功した。
- **C-3：解消**。`scripts/managed-pi-compat/fixture-bundle.ts:68-88` は形式を先に読み、現行だけ Bun をコピーする。旧形式の `stageFixtureBundle` が `pi-1.10.0`、`bunExecutable: undefined` で検証を通過し、現行のコピー試験も成功。`scripts/managed-pi-compat/official.ts:154-163` は共通部分を使う。旧形式のローカル模擬 Pi で Bun 不在による拒否はなく、公式 Pi とは異なる SHA256 を従来の検査が拒否した。これは入力判別の確認であり、公式 Pi の全測定を実施したという意味ではない。`scripts/managed-pi-compat/run.ts` の型変更も共通部分のみ。リリースは `release-assets.ts:42` から引き続き `parseManagedManifest` で Bun を必須とする。
- **W-2：未解消**。前回が明記した `launch.ts:131` の表示差を再現した。動作の判定は C-4、テストの判定は W-2。前回 SPEC はなし。

個別確認では永続 REPL に残った修正前のモジュールを検出したため、その結果は破棄した。別のモジュール識別子で現行実装を読み直し、形式分岐があることを確認して再実行した。全テストは別プロセスで実行した。

#### CRITICAL
- **[C-4] 隔離起動で Bun の検証に失敗したとき、同じ版を復旧するコマンドが表示されない**
  - Location: `packages/spirits/src/managed-pi/launch.ts:130-132`、`packages/spirits/src/managed-pi/verify.ts:238-239`、`openspec/changes/bundle-bun-in-managed-set/specs/managed-pi/spec.md:27-29`
  - Evidence: digest 記録済み fixture の `<set>/bun` を削除して両経路を起動した。どちらも Pi を起動せず終了コード 1。既定経路は `Repair: spirits managed-pi repair` を表示したが、隔離経路は `Run \`spirits managed-pi install\` to install or repair the managed Pi set.` のみ。`command.ts:159-168` はそのまま終了コードを返す。改変時も同じ catch を通る。`install` はリリースを解決し、保存済み manifest を再使用する `repair` とは異なる。前回 W-2 の位置であり、今回追加されたシナリオが明示する結果の不一致。
  - Unmet condition: digest を記録した一式の Bun が欠落・改変された場合、隔離経路でも `spirits managed-pi repair` を復旧手順に含めること。
  - Fix target: Implementation
  - Recommendation: `managedSetFailureMessage` の既存の install 案内を残し、既存定数 `MANAGED_PI_REPAIR_COMMAND` を使って導入済み一式の修復手順を併記する（rule 2）。

#### WARNING
- **[W-2] Bun の欠落・改変時の起動結果と復旧案内を自動検査していない**
  - Location: `packages/spirits/test/managed-pi-install.test.ts:83-94`
  - Evidence: 2 件とも `verifyManagedSet()` の例外までしか検査しない。今回のように隔離経路の表示が異なっても全件成功する。
  - Fix target: Implementation
  - Recommendation: 既存の欠落ケースで隔離起動を呼び、spawn なし、非ゼロ終了、`spirits managed-pi repair` の表示を一緒に検査する（rule 2）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] OpenSpec の CI 基準表記** (reference: WARNING / reason: Next candidates)
  - Location: `openspec/config.yaml:7`
  - Reason: A6 の対象外。別の設定更新で 1.5.0 に揃える。
- **[X-2] Bun と追加資産の同名衝突** (reference: WARNING / reason: Rare composition)
  - Location: `packages/spirits/src/managed-pi/install.ts:189`
  - Reason: 生成 manifest の `assets` は空。追加資産を導入する変更で `bun` を予約する。
- **[X-3] 互換ランナーが現行形式を要求するという説明が残る** (reference: WARNING / reason: Out of reverification scope)
  - Location: `packages/spirits/src/managed-pi/manifest.ts:246-252`
  - Reason: 前回の修正位置外で、前回からこの関数自体に差分があると特定できない。現行の利用者はテストのみ。次回この関数を扱う際に、互換ランナーが呼ぶという記述を削除する。

### Unverified Items
None

### Intent Comparison
- traceable: A1・A2 は固定値、manifest、導入・検証・repair、A3～A5 は環境変数、layout、セル起動、A6 は CI、README、設計資料、開発ゲートに対応する。今回の既定起動と互換ランナー両モードの修正は A7 に対応する。C-4 は復旧手順の未達としてのみ計上した。
- next candidate: X-1。out of scope: 最低版、依存、ロックファイル、Pi の実行方式に変更なし。
- Lines: 28 行（7 + 12 + 5 + 4）、上限 60 行以内。

### Comparison with verify1
前回の深い検証レポートのみが指定されたため、verify1 との比較は省略した。

### Failure Patterns
旧形式の移行と取得可能な起動条件 | review, apply | 旧形式の再導入を加える際は取得元を持たない起動方式でも導入済み一式を取得なしで起動できることを確かめる。 | C-2
旧形式の判別と移行処理の接続漏れ | review, apply | 配布時の必須項目を保存済み入力にも要求せず測定や一時配置の入口でも形式を判別してから追加ファイルを扱う。 | C-3

### Next Steps
FAIL：前回指定の 2 件は修正済み。C-4 を修正し、再検証してからアーカイブする。

### Fix Instructions
~~~text
/skill:openspec-apply-change bundle-bun-in-managed-set
深い検証のうち以下の項目だけを修正してください。記載のない修正、リファクタリング、テスト追加をせず、intent.md を変更しないでください。

## Fix implementation
- [C-4] `packages/spirits/src/managed-pi/verify.ts:238-239`: 隔離起動で Bun の欠落・改変を検出した場合も `spirits managed-pi repair` を表示する必要がある。`managedSetFailureMessage` の install 案内を残し、既存の `MANAGED_PI_REPAIR_COMMAND` を使って導入済み一式の修復手順を併記する（rule 2）。

## Not Fixing
- Next candidates: W-2, X-1, X-2, X-3

## When done
- `openspec validate bundle-bun-in-managed-set --strict` と、隔離 HOME で `bash scripts/test-clean-env.sh check test` を実行し、項目ごとに変更ファイルと結果を報告してください。
- git 操作、openspec archive、openspec sync は実行しないでください。
~~~