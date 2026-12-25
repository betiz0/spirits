## Deep Verification Report: fix-release-dir-commit-cross-device

- Verification target: 8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04..8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh check test install`（隔離 HOME）
- strict validation: `openspec validate fix-release-dir-commit-cross-device --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-release-dir-commit-cross-device/d-verify4.md`)

### Verdict
FAIL / UNVERIFIED

前回の3件はすべて未解消。archive を止めるのは C-2。新しい記録は指定環境を起動できないことの確認であり、更新成功の実測ではない。W-3・W-4 は前回の修正対象外で、これらは archive を妨げない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2704 / failure 0（169ファイル、12144 assertions）。`bun run check` exit 0。clean-env も 2704 / 0、install 171 / 0、exit 0 |
| convention check | success 7 / failure 0（`architecture-conventions.test.ts` を単独でも実行） |
| unverified | 1 item（U-1） |
| requirements | as intended 2 / of 2 |
| scenarios | behaviour confirmed 9 / of 9, tests substantive 9 / of 9（指定環境の実測を除く） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 1 (with Decision 1 / without 0), price unrealized 0 |
| duplication | new duplication 1（W-3） |
| tasks | completed 7 / of 8（2.2 未完了） |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | JSON を受け渡す隔離テスト子プロセス | boundary | `packages/spirits/test/managed-pi-layout.test.ts:115`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:17` | D4: テストは隔離したテストプロセス内の fs 差し替えで行う | ARCH-SRC-DEV、ARCH-RESOLVE | W-3 |

単体と4入口が同じ仕組みを使用し、本番への注入引数は不要。規約正本は base と全文一致。全9件が SHALL。所属と依存方向（ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-SRC-DEV）、公開面・解決（ARCH-PI-BOUNDARY、ARCH-RESOLVE）、値の循環（ARCH-CYCLE）、正規化した本体の重複（ARCH-DUP）を検査。検査・許可表の緩和はない。テストの型は ARCH-DUP 対象外。

### Findings
前回も同じ HEAD の未コミット状態のため、前回の作業ツリーだけを Git で復元できない。base からの差分と未追跡資料を確認し、前回の対象・指摘箇所と追加の環境確認を照合した。変更を特定できない範囲は前回の結論を継承した。前回の未解決 SPEC はなく、解消済みの C-1、W-1、W-2、W-5、S-1 に再発の証拠はない。

#### CRITICAL
- **[C-2] 未解消：新規 rootless Podman での同一 set id の更新が未実測**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`、`openspec/changes/fix-release-dir-commit-cross-device/evidence/environment-check-2.txt:8-11`、`openspec/changes/fix-release-dir-commit-cross-device/evidence/summary.txt:4-7`
  - Evidence: 2.2 は未チェックで CLI も 7/8。追加資料はランタイムとソケットがないことを示す。既存の exit 0 は `repro-overlayfs.sh:66-88` で用意した別マウント `merged-update` と `merged-repair` の結果。指定環境での実測は検証スキル実行や archive 自体を指す作業ではない。
  - Unmet condition: 新規 sandbox のイメージ下位層から同一 ID の更新が成功するまでを同じ実行の証拠で追跡できない。
  - Fix target: Implementation（実測と証拠）
  - Recommendation: 新規 rootless Podman `spirits-sandbox` で修正済み実行物の `spirits managed-pi update` を実行し、コマンド、実行物の識別子、下位層の初期状態、退避 EXDEV、削除、配置、下位層の `current` 切替、リンク経由の内容、exit 0 を同一実行の追跡可能な `evidence/*.txt` に保存してから 2.2 を完了にする（rule 1）。

#### WARNING
- **[W-3] 未解消：結果型の二重定義**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:94-135`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:40-49`
  - Evidence: 子の出力型と親が JSON 解析後に指定する `ChildResult` は別宣言。片側でフィールド名を変えても型検査で相互照合されない。
  - Fix target: Implementation
  - Recommendation: 子の `ChildResult` を export し、親は `import type` で参照する（rule 4）。

- **[W-4] 未解消：fixture の未使用オプション**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:139-155`
  - Evidence: 176、193、263、280、296 行の全呼び出しが引数なしで、`current: false` の分岐を使わない。
  - Fix target: Implementation
  - Recommendation: `current` オプションを除き、常に `switchCurrent` を呼ぶ（rule 4）。

#### SPEC
なし。

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
- **[U-1] タスク 2.2 の新規 rootless Podman spirits-sandbox 実測**
  - Reason: 今回も `podman --version` と `spirits-sandbox --help` がともに command not found（exit 127）。対象の `suite-run.log` もない。自動検査は今回直接実行した。
  - Needs: 新規 sandbox を起動できる環境で C-2 を実測する。別環境の結果を使う場合は、証拠追加後の指紋を先頭行にした `suite-run.log` にコマンドと終了値を残す。今回の検査前後の指紋はともに `d6a93c0f20dc19bbbb7cfc3fbe1b148d60015522b5e8e21c32a1d4f656e0082b`。

### Intent Comparison
- traceable: `packages/spirits/src/managed-pi/layout.ts:146-245` の ENOENT 分岐、実ディレクトリ検査、コピー・削除・復元は Anchor 1–5、In scope、D1–D3・D5 に対応。`install.ts:224-225` は配置後にリンクを切り替える。D6 のとおり同一 ID なら切替失敗でも既存リンクが新配置を解決する。復元自体の失敗とクラッシュは設計上の限界。
- 既存4件（起動時に更新しない、明示更新、更新失敗時の維持、破損からの復旧）は前回結論を継承。追加5件は `managed-pi-layout.test.ts:360-542` で4入口の成功と host 終了値 0/3、保全失敗時の削除なし、配置失敗・部分削除後の復元、切替失敗時のリンク解決と表示を確認。D4 の子は対象の fs 操作を差し替え、実際の入口・配置処理を通す。起動確認は検証後の spawn 要求まで。既存テストの削除や緩和なし。
- next candidate: なし。out of scope: 起動規則、自己更新、レイアウト、環境側の回避への変更なし。`.pi/skills/openspec-review-rounds.md` は `apply-summary.md:45-47` で提出対象外。
- Lines: 27 / 60、超過なし。

### Comparison with verify1
通常検証レポートの指定がないため省略。指定された `d-verify4.md` は前回の深い検証として照合した。

### Failure Patterns
指定環境と代替実測の混同 | review, apply | 指定環境での同一実行を追跡できるまで代替マウントの成功や環境調査を実測完了に算入しない。 | C-2

### Next Steps
- FAIL: 2.2 完了まで archive 不可。今回の修正対象は実測と記録のみ。
- UNVERIFIED: U-1 を実行できる環境で証拠と指紋付き `suite-run.log` を用意し、再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-release-dir-commit-cross-device
深い検証のうち次だけを修正する。記載のない修正、リファクタリング、テスト追加は禁止。intent.md は変更しない。

## Fix implementation
- [C-2] `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`: 新規 rootless Podman spirits-sandbox で修正済み実行物による同一 ID の `spirits managed-pi update` を実測する。コマンド、実行物の識別子、下位層の初期状態、退避 EXDEV、削除、配置、下位層 current の切替、リンク経由の内容、exit 0 を同一実行の追跡可能な `evidence/*.txt` に保存した後だけ 2.2 を完了にする。指定環境がなければ未完了のままにし、代替マウントの成功で完了にしない（rule 1）。
## Not Fixing
- Next candidates: W-3, W-4
## When done
- `openspec validate fix-release-dir-commit-cross-device --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install` を実行し、変更ファイルと結果を報告する。別環境の結果は証拠追加後の指紋を先頭行にした `suite-run.log` にコマンドと終了値を記録する。
- git 操作、openspec archive、openspec sync は行わない。
~~~