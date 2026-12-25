## Verification Report: fix-release-dir-commit-cross-device

検証対象: `fix-release-dir-commit-cross-device` (schema: spec-driven)
アーティファクト: `proposal.md`, `specs/managed-pi/spec.md`, `design.md`, `tasks.md`, `intent.md`
対象コード: `packages/spirits/src/managed-pi/layout.ts`, `packages/spirits/test/managed-pi-layout.test.ts`, `packages/spirits/test/fixtures/managed-pi-cross-device-child.ts`

### Summary
| Dimension    | Status |
|--------------|--------|
| Completeness | 8/8 tasks, 2 reqs (MODIFIED 1 + ADDED 1) |
| Correctness  | 2/2 reqs covered, 9/9 scenarios covered |
| Coherence    | Issues (design D4 deviation 1, task 1.6 verification gap 1) |

Skipped checks: なし。spec / design / tasks のすべてが存在し、Code Pattern Consistency も実行した。

独立再実行したゲート (すべて exit 0):
- `bun run check` → exit 0 (biome / tsc scripts / tsc spirits)
- `cd packages/spirits && bun test` → 2702 pass / 0 fail (169 files)
- `bash scripts/test-clean-env.sh check test install` → 171 passed / 0 failed
- `bunx openspec validate fix-release-dir-commit-cross-device --strict` → exit 0
- `bun test test/managed-pi-layout.test.ts test/managed-pi-install.test.ts test/managed-pi-repair.test.ts test/managed-pi-default-route.test.ts` → 71 pass / 0 fail

### Issues by Priority

#### CRITICAL
なし。ADDED/MODIFIED の要件はすべて実装済みで、REMOVED 要件はない。

#### WARNING

1. **Design decision not followed: design D4 は `mock.module` を却下しているが、テストは `mock.module` を使っている**
   - design.md D4 は採用として「隔離したテストプロセスで rename・rm・copy だけを差し替え」を掲げ、代替案 1 として `mock.module("node:fs/promises")` を「実験段階の API で壊れやすいため却下」と明記している。
   - 実装は隔離子プロセスという採用の骨格を満たすが、差し替え機構に `mock.module("node:fs/promises")` を使っている (`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:44`)。D4 が懸念した実験的 API の不安定さは隔離で解消されない。
   - `apply-summary.md` は「Deviations from design: なし」と記録しており、design D4 の却下事項と矛盾する。
   - Recommendation: design D4 を更新し、隔離子プロセス内での `mock.module` を採用機構として記録する (隔離による緩和を明記)。または非実験的な差し替え手段 (`--preload` など) に置き換える。少なくとも apply-summary の「Deviations なし」を実態に合わせる。

2. **Task 1.6 の「各入口から退避 EXDEV を発生させ」が update と repair の一部に留まっている**
   - tasks.md 1.6 は「各入口 (update / repair / 明示 install / 自動再導入) から退避 EXDEV を発生させ」と検証方法を定めている。
   - 実装された失敗・復元の実経路テストは「配置失敗 (update)」「コピー失敗 (update)」「切替失敗 (update)」「旧形式の切替失敗 (repair)」「削除失敗 (update)」で、明示 install と自動再導入の失敗経路は直接カバーされていない (`packages/spirits/test/managed-pi-layout.test.ts:396-475`)。
   - spec の失敗シナリオは入口を列挙しておらず、いずれも `commitReleaseDir` を共有するため正しさは成立する。これはタスクの検証網羅性の差で、実装欠陥ではない。
   - Recommendation: install / default の失敗変種を追加するか、`commitReleaseDir` 共有経路であることを tasks.md に明記して 1.6 の検証範囲を正確にする。

#### SUGGESTION

1. **単一呼び出しの小さなヘルパー `isMissingPath`**
   - `packages/spirits/src/managed-pi/layout.ts:147` の `isMissingPath` は呼び出しが 1 か所のみ。AGENTS.md の「Inline single-line helpers that have only one call site」に照らすとインライン化できる。
   - Recommendation: 呼び出し場所以降にインラインするか、2 か所以降の利用になるまで残す。

2. **テスト fixture の動的 import**
   - `packages/spirits/test/fixtures/managed-pi-cross-device-child.ts` は `await import("../../src/managed-pi/layout.ts")` などを実行時 import している。AGENTS.md は top-level import のみを求めるが、`mock.module` を本番モジュールの import より先に登録する必要があり、テスト上やむをえない例外である。
   - Recommendation: 理由をコメントに残すか、`--preload` で mock を先に登録する形にし top-level import に戻せるか検討する。

3. **tasks 2.2 の「新しい隔離コンテナ」は適用されていない**
   - tasks.md 2.2 は「新しい隔離コンテナで修正を含む実行物を使用」と定めているが、実際は同一コンテナ内の新しい overlayfs マウント (`unshare -rm`) で代替されている。`evidence/README.md` と `apply-summary.md` には記録済みで、要求された観測 (退避 EXDEV、削除、配置、下位層 `current` 切替、`current` 経由の最終内容、exit 0) は実物実行物で確認されている。
   - Recommendation: 環境制約 (兄弟コンテナを起動する権限がない) を tasks.md か design.md の完了条件にも記し、アーカイブ時の記録を一致させる。

### Scenario Coverage Detail

MODIFIED 「明示的な更新と復旧」 (delta の新 MUST を含む):
- 起動時に更新しない / 明示更新 / 破損からの復旧: 既存挙動で変更なし。
- 更新失敗時の維持: フォールバックのコピー失敗・削除失敗・配置失敗で旧セットを維持 (`layout.ts:196-215`)。
- 配置成功後の切替失敗の例外 (新 MUST): 配置成功後に `current` 切替が失敗しても復元しない。テスト「切替失敗時は配置済みのセットをリンクが解決する」(`managed-pi-layout.test.ts:414`) と「旧形式の repair 後も起動拒否は従来どおり」(`:429`) がカバー。

ADDED 「クロスデバイスファイルシステム上での再導入」:
- クロスデバイスファイルシステムでの再導入: commit 直接テスト + update / repair / 明示 install / 自動再導入の実経路テスト + host 終了コード伝播 (`:359-394`)。
- 退避不能後に旧セットを保全できなかった場合: 「コピー失敗時は旧セットを削除しない」+ 実経路版 (`:261`, `:405`)。
- クロスデバイス再導入の削除後の配置失敗: 「配置失敗時は旧セットを復元する」+ 実経路版 (`:191`, `:396`)。
- クロスデバイス再導入の配置成功後の切替失敗: 上記 2 テスト。
- 不在以外の退避失敗を握り潰さない: 「不在以外の退避失敗を握り潰さない」+ 「削除途中の失敗で旧状態が復元される」+ 実経路版 (`:278`, `:294`, `:457`)。

### Final Assessment

No critical issues found in the checks that ran. 2 warnings, 3 suggestions to consider. Ready for archive (with noted improvements).

警告のうち design D4 の `mock.module` 採用は design か apply-summary のどちらかを実態に合わせて更新すれば解消する (アーカイブ前の record 整合性の修正)。task 1.6 の検証網羅性は `commitReleaseDir` 共有経路ゆえ正しさには影響しない。チェックのスキップはない。