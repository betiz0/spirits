## Deep Verification Report: bundle-bun-in-managed-set

- Verification target: afab55fdae2b437078682d715d8a0df8ae70edb4..afab55fdae2b437078682d715d8a0df8ae70edb4 (uncommitted changes: yes)
- Test command: `HOME=/tmp/spirits-recheck-Djgb8vS8 bash scripts/test-clean-env.sh test`（内部で `cd packages/spirits && bun test`）
- strict validation: `openspec validate bundle-bun-in-managed-set --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/bundle-bun-in-managed-set/d-verify1.md`)

### Verdict
FAIL

前回の修正対象 C-1 と W-3 は解消した。ただし C-1 の修正で、未コンパイルの起動でも旧形式の一式を開くと開発版のリリースを取得しに行くようになった。さらに前回 W-1 の旧形式入力の拒否は、設計上の差にとどまらず、既存の互換ランナーの動作を変えるため判定を訂正した。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 成功 2566 / 失敗 0（168 ファイル） |
| convention check | 成功 7 / 失敗 0（9 規約を含む検査。別途 `bun run check` も成功） |
| unverified | None |
| requirements | 意図どおり 3 / 4 |
| scenarios | 動作確認 12 / 13、実質的なテスト 12 / 13（起動拒否の全条件を除く） |
| out-of-spec changes | 動作変更あり 1 / なし 0（C-3） |
| seams | 追加 7（Decision あり 7 / なし 0）、効果未達 0。前回修正による新設なし |
| duplication | 前回からの環境変数名の複製 1、今回の修正で追加 0 |
| tasks | チェック済み 17 / 17 |

前回も同じ HEAD 上の未コミット検証であり、前回の作業ツリーだけを Git で復元できない。main との全差分 37 ファイルと未追跡の変更資料を確認し、前回指摘箇所と修正のあった既定経路・テスト・配置図を再判定した。それ以外は機械的停止条件を除いて前回の結論を引き継いだ。スイートの過去ログは採用していない。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | Bun を含む manifest の型 | boundary | `packages/spirits/src/managed-pi/manifest.ts:55` | D1 | None | None |
| N-2 | 保存形式の判別 | abstract type | `packages/spirits/src/managed-pi/manifest.ts:77` | D10 | None | C-2, C-3 |
| N-3 | 一式内の実行ファイル位置 | boundary | `packages/spirits/src/managed-pi/layout.ts:74` | D3 | None | None |
| N-4 | npm の取得元 | external dependency | `packages/spirits/src/managed-pi/manifest.ts:101` | D4 | None | None |
| N-5 | セル子の実行ファイルを渡す環境変数 | extension point | `packages/spirits/src/managed-pi/environment.ts:35` | D5, D6 | ARCH-REPL, ARCH-SPIRITS-LAYER | None |
| N-6 | 導入済み digest と検証済みパス | boundary | `packages/spirits/src/managed-pi/verify.ts:51` | D3, D5 | None | None |
| N-7 | 起動時のパス受け渡し | boundary | `packages/spirits/src/managed-pi/launch.ts:154` | D5 | None | None |

### Findings

前回指摘の状態：
- **C-1：解消**。`packages/spirits/src/managed-pi/default-route.ts:166` で legacy を判別し、コンパイル済み起動で同じ版の manifest を再取得する。`packages/spirits/test/managed-pi-default-route.test.ts:300` の追加ケースは実行ファイルの内容、`bunSha256`、取得計 2 回、起動成功を検査して合格。別途、旧形式にしたローカル fixture で `spirits-v0.1.0` の manifest、Pi、Bun、拡張の順に取得し、exit 0 を確認した。隔離経路は旧形式でも取得なしで起動できた。
- **W-1：未解消**。旧形式の拒否を再現した。コードの悪化ではなく、前回の重大度を訂正した（C-3）。
- **W-2：未解消**。検証関数の例外を調べるテストのままで、起動経路の復旧案内を検査していない。
- **W-3：解消**。`docs/spirits-managed-pi.md:49` と `:51` に `pi.tar.gz` と `bun.tgz` が追加され、`install.ts` が展開後も残すファイルと一致した。
- 前回 SPEC はなし。前回の修正対象外の G-1、X-1、X-2 は変更なし。

#### CRITICAL
- **[C-2] 未コンパイルの既定起動が導入済みの旧形式一式を使えない**
  - Location: `packages/spirits/src/managed-pi/default-route.ts:166-168`, `:225`、`packages/spirits/src/version.ts:9`
  - Evidence: `!options.compiled` の取得防止は `setId === undefined` の場合だけ。旧形式には ID があるため、追加された `legacy` 分岐から `spirits-v0.0.0-dev` を取得する。旧形式のローカル fixture に `compiled: false` を渡し、取得先を記録してオフラインを模擬すると、`/betiz0/spirits/releases/download/spirits-v0.0.0-dev/spirits-managed-pi-manifest.json` への要求が発生し、`exitCode: 1, launched: false` になった。`openspec/specs/managed-pi/spec.md:492-494` はソース実行で導入済みホストを検証して起動する契約。新テストの既定値は `compiled: true` でこの分岐を通らない。
  - Unmet condition: 自分のリリースを持たないソース実行では、検証可能な旧形式の一式をネットワークなしで起動できること。
  - Fix target: Implementation
  - Recommendation: `legacy` の判定を `options.compiled && setId !== undefined && …` に限定する。未コンパイルの導入済み一式は既存の `verifyManagedSet` に進める（rule 1、A7）。

- **[C-3] 互換ランナーが従来受け付けた Bun なしの入力を拒否する（前回 W-1）**
  - Location: `scripts/managed-pi-compat/official.ts:153`、`scripts/managed-pi-compat/fixture-bundle.ts:71-76`
  - Evidence: `official` は Pi の照合前に `requireCurrentStoredManifest` で旧形式を拒否する。`fixture --bundle` は manifest を読む前に存在しない `bun` をコピーする。旧形式の fixture で `stageFixtureBundle` を呼び、`ENOENT: no such file or directory, lstat '…/releases/pi-1.10.0/bun'` を再現した。基準版にはいずれの拒否条件もない。リリース導入時の新形式必須化は、既存の測定入力を却下する根拠にはならない。D8 は公式測定で Bun を不要とし、D10 は旧形式の fixture 起動を維持する。
  - Unmet condition: 測定対象の Pi と拡張が揃う従来の入力に対して、Bun の追加だけを理由に測定を中止しないこと。
  - Fix target: Implementation
  - Recommendation: 両モードで保存 manifest の共通部分を受け取り、fixture だけは形式を先に判定し、現行形式のときだけ `bun` をコピーする。リリース用の必須検査は変えない（rule 1、A7）。

#### WARNING
- **[W-2] Bun の欠落・改変時に起動結果と復旧案内を確認するテストがない**
  - Location: `packages/spirits/test/managed-pi-install.test.ts:80-94`、`packages/spirits/src/managed-pi/launch.ts:131`
  - Evidence: `verifyManagedSet()` の例外だけを検査している。既定経路では `managedRepairHint` が `spirits managed-pi repair` を含むが、隔離経路では `managedSetFailureMessage` が `install` のみを示す。前回からその経路もテストも変わっていない。
  - Fix target: Implementation
  - Recommendation: 既定経路で Bun を削除して起動し、Pi 未起動、非ゼロ終了、`spirits managed-pi repair` の表示を同時に確認する（rule 2）。

#### SPEC
None

#### SUGGESTION
前回 G-1 の文言改善は再判定対象外。新規なし。

### Findings Not Counted
- **[X-1] OpenSpec の CI 基準表記** (reference: WARNING / reason: Next candidates)
  - Location: `openspec/config.yaml:7`
  - Reason: A6 の対象外。別の設定更新で基準を 1.5.0 に揃える。
- **[X-2] `bun` と同名の追加資産の衝突** (reference: WARNING / reason: Rare composition)
  - Location: `packages/spirits/src/managed-pi/install.ts:189`
  - Reason: 生成する manifest の `assets` は空。追加資産を導入する変更で実行ファイル名を予約する。

### Unverified Items
None

### Intent Comparison
- traceable: A1・A2 は固定値、manifest、導入、検証、repair と配置図、A3～A5 は子環境と supervisor、A6 は CI、README、開発ゲート、A7 は旧形式移行と互換性。C-2 と C-3 は A7 の未達で、別件に重複計上していない。
- next candidate: X-1。out of scope: 最低版・依存・ロックファイル・ホストの実行方式に変更なし。
- Lines: 28 行（7 + 12 + 5 + 4）。上限 60 行以内。

### Comparison with verify1
今回は前回の深い検証レポートのみが指定されたため、verify1 との比較は省略した。

### Failure Patterns
旧形式の判別と移行処理の接続漏れ | review, apply | 旧形式を読めることだけで完了とせず、移行を担う入口から起動して取得回数と保存状態の変化を確かめる。 | C-1

### Next Steps
FAIL：以下の修正後に再検証する。現時点ではアーカイブ不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change bundle-bun-in-managed-set
深い検証のうち以下の項目だけを修正してください。記載のない修正、リファクタリング、テスト追加をせず、intent.md を変更しないでください。

## Fix implementation
- [C-2] `packages/spirits/src/managed-pi/default-route.ts:166`: 旧形式の再導入判定を `options.compiled && setId !== undefined && …` に限定し、未コンパイルで導入済みなら取得せず従来の検証と起動に進める（rule 1）。
- [C-3] `scripts/managed-pi-compat/official.ts:153` と `scripts/managed-pi-compat/fixture-bundle.ts:71-76`: 両モードで旧形式も読める共通の manifest 型と読み取り結果を使い、fixture は形式判定後、現行形式のときだけ Bun をコピーする。リリース導入用の必須検査は維持する（rule 1）。

## Not Fixing
- Next candidates: W-2, G-1, X-1, X-2

## When done
- `openspec validate bundle-bun-in-managed-set --strict` と `cd packages/spirits && bun test` を実行し、項目ごとに変更ファイルと結果を報告してください。
- git 操作、openspec archive、openspec sync は実行しないでください。
~~~