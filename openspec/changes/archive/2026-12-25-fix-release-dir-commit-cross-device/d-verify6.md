## Deep Verification Report: fix-release-dir-commit-cross-device

- Verification target: 8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04..8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、`bun run check`、`bash scripts/test-clean-env.sh check test install`（隔離 HOME）
- strict validation: `openspec validate fix-release-dir-commit-cross-device --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-release-dir-commit-cross-device/d-verify5.md`)

### Verdict
FAIL / UNVERIFIED

ホストの新規 rootless Podman で EXDEV 後の更新に成功したことは確認できた。ただし、前回こちらが用意したのは Ubuntu から作った独自イメージで、指定された `spirits-sandbox` と同一とした前回の完了報告は誤りだった。また、更新後にリンク経由で確認したのはファイルの有無までで、内容を読んだ記録がない。C-2 は一部解消だが完了条件を満たさない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2704 / failure 0（169ファイル、12144 assertions）。check exit 0、clean-env 2704 / 0、install 171 / 0。外部 Podman の記録は12 / 0、指紋 `6ba4d18bbf674375999c1f081189b00f1615943763c21215c853e67594f16d3d` |
| convention check | success 7 / failure 0（単独でも実行） |
| unverified | 1 item（U-1） |
| requirements | as intended 2 / of 2 |
| scenarios | behaviour confirmed 9 / of 9, tests substantive 9 / of 9（2.2 の指定環境の確認とは別） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 1 (with Decision 1 / without 0), price unrealized 0 |
| duplication | new duplication 1（W-3） |
| tasks | completed 7 / of 8（チェックは8/8。2.2 の証拠不足） |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | JSON で結果を渡す隔離テスト子プロセス | boundary | `packages/spirits/test/managed-pi-layout.test.ts:115`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:72` | D4: テストは隔離したテストプロセス内の fs 差し替えで行う | ARCH-SRC-DEV、ARCH-RESOLVE | W-3 |

本番 API に注入点を増やさず単体・4入口で共用。規約正本は base と全文一致。9件すべて SHALL。層所属・依存方向（ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-SRC-DEV）、公開境界・内部解決（ARCH-PI-BOUNDARY、ARCH-RESOLVE）、値の循環（ARCH-CYCLE）、正規化した本体の重複（ARCH-DUP）を `architecture-conventions.test.ts` で確認。許可表・検査・既存の assertion の緩和なし。

### Findings
前回も同じ HEAD 上の未コミット状態で、前回の作業ツリーとの差分を Git だけでは特定できない。前回の対象・指摘箇所と、今回追加されたホスト実測の原記録・完了記録を照合し、変更を特定できない部分は前回の結論を継承した。前回未解決の SPEC はない。

#### CRITICAL
- **[C-2] 未解消：同一 ID の更新成功は確認できたが、指定 sandbox とリンク経由の内容確認が欠けている**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`、`evidence/podman-summary.txt:41`、`evidence/podman-final-state.txt:1-4`（後二者は変更ディレクトリ相対）、`.artifacts/xdev-env/Dockerfile:9-10,43-49`、`.artifacts/xdev-env/run-podman.sh:51-54,102-110`
  - Evidence: `suite-run.log:1` は Phase A と判定直前の両方で `6ba4d18bbf674375999c1f081189b00f1615943763c21215c853e67594f16d3d` と一致。34行目 `sh .artifacts/xdev-env/run-podman.sh` は `podman run exit=0`、35行目 `sh .artifacts/xdev-env/verify-podman.sh` は12件成功・exit 0。後者は今回も12件成功。実行物2点の SHA256 と全文 strace の SHA256 `8ad59fabbaddf73c1b54c25e9965aa732c68321d1090ad1de6a83c25e8639aa5` を再計算し記録と一致。全文の1500行は Bun 配置成功、1510行は退避 EXDEV、2971・20453行は旧目印・旧ディレクトリ削除成功、20454行は同一 ID への配置成功、37945行は current 切替成功。失敗した rename は退避のみ。これは有効な Podman 実測である。
  - Evidence: 一方、実行したイメージ `localhost/spirits-xdev-c2:0.10.3-xdev.2` は `ubuntu:26.04` に初回導入した `/root/.spirits` を使っている。元の `spirits-sandbox` のイメージや起動経路を使った記録はない。さらに `readlink -f`、`test -e`、`test -f` では、例えば空の manifest でも同じ最終結果になる。`manifest.json: present` は内容の読み取り結果ではない。指紋一致はそのコマンドの実行証拠を有効にするが、検査対象を変えない。
  - Unmet condition: 指定された新規 `spirits-sandbox` の同一実行で、下位層の初期状態から更新後に `current` 経由で読み取った新セットの内容まで追跡できない。
  - Fix target: Implementation
  - Recommendation: 2.2 を未完了に戻し、実際の新規 rootless Podman `spirits-sandbox` に修正済み launcher を持ち込み、既存の下位層セットと current を事前変更せず同一 ID を更新する。既存の測定項目に sandbox のイメージ識別子と `current/manifest.json` から読んだ setId・拡張の digest 等の期待値照合を含め、同じ実行の `evidence/*.txt` を保存してから完了にする。独自イメージの結果は参考として区別する（rule 1）。

#### WARNING
- **[W-3] 未解消：子プロセスの結果型が二重定義**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:94-135`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:40-49`
  - Evidence: 親は JSON を独自の `ChildResult` にキャストし、子は別宣言に従って出力する。片方のフィールド名を変更しても型検査で相互照合されない。
  - Fix target: Implementation
  - Recommendation: 子の `ChildResult` を export し、親は `import type` で参照する（rule 4）。
- **[W-4] 未解消：fixture の未使用オプション**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:139-155`
  - Evidence: 176、193、263、280、296行の全呼び出しが引数なしで、`current: false` の分岐を使わない。
  - Fix target: Implementation
  - Recommendation: `current` オプションを除き常に `switchCurrent` を呼ぶ（rule 4）。

#### SPEC
なし。

#### SUGGESTION
なし。

### Findings Not Counted
なし（0件）。

### Unverified Items
- **[U-1] 指定 sandbox でのタスク 2.2**
  - Reason: この環境では `podman --version` が command not found。ホストの指紋付きログで確認できたのは C-2 記載の独自イメージでの更新まで。
  - Needs: ホスト側で指定 sandbox を使い、同一実行の証拠追加後の指紋を先頭行とした `suite-run.log` に実行コマンドと終了値を残す。

### Intent Comparison
- traceable: `packages/spirits/src/managed-pi/layout.ts:146-245` の ENOENT 分岐、実ディレクトリ確認、コピー・削除・復元は Anchor 1–5 と In scope、D1–D3・D5 に対応。`install.ts:224-225` は配置後に切替。D6 のとおり切替失敗時にも同一 ID の既存リンクは配置済みセットを解決する。二重障害・クラッシュの限界は D5 のとおり。
- 既存4シナリオ（起動時に更新しない、明示更新、更新失敗時の維持、破損からの復旧）は前回結論を継承。追加5件は `managed-pi-layout.test.ts:164-542` の単体・実入口で成功、保全失敗、配置失敗、切替失敗、部分削除を含む削除失敗を確認。子は fs 操作を差し替え、実際の入口と配置処理を実行。親は354行等で manifest の内容も読んでいるが、これはホスト実測を代替しない。
- next candidate: なし。out of scope: レイアウト、自己更新、起動規則、実際の sandbox 設定の変更なし。`.pi/skills/openspec-review-rounds.md` は提出対象外との前回判断を継承。
- Lines: 27 / 60、超過なし。

### Comparison with verify1
通常検証レポートの指定がないため省略。`d-verify5.md` は前回の深い検証として比較した。

### Failure Patterns
指定環境と代替実測の混同 | review, apply | 指定された実行環境の識別子と同一実行で読み取った内容を照合し、同じ障害を再現する独自イメージの成功だけで完了にしない。 | C-2

### Next Steps
- FAIL: C-2 の実測・記録のみ修正し再検証する。現状では archive 不可。
- UNVERIFIED: U-1 の指定環境で実測し、証拠追加後の指紋付きログを用意する。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-release-dir-commit-cross-device
深い検証のうち次だけを修正する。記載のない修正、リファクタリング、テスト追加は禁止。intent.md は変更しない。

## Fix implementation
- [C-2] `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`: 2.2 を未完了に戻す。既存の Ubuntu 独自イメージの結果は参考として区別し、実際の新規 rootless Podman `spirits-sandbox` で下位層のセットと current を事前変更せず修正済み launcher の同一 ID update を実測する。実行コマンド、sandbox イメージと実行物の識別子、下位層の初期状態、退避 EXDEV・削除・配置・current 切替、リンク経由で読み取った manifest の setId と拡張 digest 等の期待値照合、exit 0 を同一実行の `evidence/*.txt` に保存した後だけ完了にする。環境がなければ未完了のままとする（rule 1）。
## Not Fixing
- Next candidates: W-3, W-4
## When done
- `openspec validate fix-release-dir-commit-cross-device --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install` を実行し、変更ファイルと結果を報告する。外部実測は証拠追加後の作業ツリー指紋を先頭にした `suite-run.log` にコマンドと終了値を記録する。指紋を取得できない場合は利用者に依頼する。
- git 操作、openspec archive、openspec sync は行わない。
~~~