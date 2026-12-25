## Deep Verification Report: fix-release-dir-commit-cross-device

- Verification target: 8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04..8b67a95bb524e815bc0eda03aa3f31fc3ba9ef04 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（隔離 HOME で `bash scripts/test-clean-env.sh check test install` の test として全件実行）
- strict validation: `openspec validate fix-release-dir-commit-cross-device --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/fix-release-dir-commit-cross-device/verify1.md`
- Mode: normal

### Verdict
FAIL / UNVERIFIED

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2702 / failure 0、install 171 / 0、`bun run check` exit 0 |
| convention check | success 7 / failure 0（architecture-conventions.test.ts 単独でも再実行） |
| unverified | 1 item（U-1） |
| requirements | as intended 2 / of 2（要件本文。旧形式の例示は S-1） |
| scenarios | behaviour confirmed 8 / of 9, tests substantive 7 / of 9（入口別の追加条件は C-1） |
| out-of-spec changes | behaviour changed 0 / none 1 |
| seams | added 1 (with Decision 1 / without 0), price unrealized 0 |
| duplication | new duplication 1 |
| tasks | completed 6 / of 8（チェックは 8/8、1.6・2.2 は未達） |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | テスト親子間で JSON を渡す隔離プロセス | boundary | `packages/spirits/test/managed-pi-layout.test.ts:115`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:17` | D4: テストは隔離したテストプロセス内の fs 差し替えで行う | ARCH-SRC-DEV、ARCH-RESOLVE | W-1、W-3 |

単体・入口の両方が同じ子を利用し、本番 API に注入点を増やしていない。D4 の境界は計画どおりで、内部の差し替え手段だけが却下案と一致する。新たな本番モジュール、公開型、外部依存、ホスト変更はない。`git show` で基準の規約と全文一致。SHALL 9 件は AST による所属・依存方向（ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-SRC-DEV）、ホスト公開面と解決（ARCH-PI-BOUNDARY、ARCH-RESOLVE）、値の循環（ARCH-CYCLE）、正規化した本体の重複（ARCH-DUP）。いずれも全件検査に含まれ、許可表・基数・検査の緩和なし。dev の型の重複は基数の対象外。

### Findings

#### CRITICAL
- **[C-1] 完了扱いの 1.6 に入口別の失敗・復元検証が欠けている**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:10`、`packages/spirits/test/managed-pi-layout.test.ts:396-467`
  - Evidence: 配置・コピー・切替・部分削除の失敗は update だけ。repair は旧形式の切替失敗だけで、install と自動再導入は成功後の host 非ゼロを含む成功系だけ。配置失敗で読むのは旧マーカーで、Bun、CLI、bundle が再び検証・起動できることも、破損した repair 元の状態に戻ることも検査しない。`command.ts` の install は例外を直接受け、update/repair は `runInstallManagedSet`、自動再導入は `default-route.ts` の catch を通るため、表示・終了・spawn は共通処理だけでは証明できない。
  - Unmet condition: 1.6 が要求した各入口で該当する失敗段階から表示、非ゼロ終了、旧状態または確定済みの配置まで確認する検査が実装されていない。
  - Fix target: Implementation
  - Recommendation: 既存の `runEntry` で各入口に保全・削除（途中を含む）・配置・切替失敗を適用し、理由、終了値、コピー失敗時の target 削除なし、切替前後の実内容、自動経路の非起動を検査する。復元前に起動できたセットは復元後の検証と起動、破損済み repair は元の欠落状態、旧形式は既存規則を確認する（rule 1）。

- **[C-2] 2.2 の指定環境での実測が未実施のまま完了している**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`、`openspec/changes/fix-release-dir-commit-cross-device/apply-summary.md:35-41`、`openspec/changes/fix-release-dir-commit-cross-device/evidence/README.md:13-18`
  - Evidence: 同一コンテナで `unshare -rm` した別マウント。両経路の `strace-*-excerpt.log` には EXDEV → AT_REMOVEDIR 成功 → 配置成功 → current の rename 成功があり、`summary.txt:4-7` も exit 0、目印なし、manifest あり。フォールバックの実測として有効だが、新規 spirits-sandbox では未実施と実装記録に明記されている。さらに実行・strace の4ログは `git check-ignore -v` で `.gitignore:4` に一致し、現状の差分に入らない。
  - Unmet condition: 新規の rootless Podman spirits-sandbox のイメージ下位層を使った同一実行の証拠がない。
  - Fix target: Implementation（実測と証拠）
  - Recommendation: 指定環境で修正済み実行物による同一 ID の update を実測し、コマンド、実行物の識別、下位層の初期状態、EXDEV・削除・配置・current 切替、リンク越しの内容と exit 0 を `evidence/` の追跡可能な `.txt` に保存する。実測できるまで 2.2 を未完了に戻す（rule 1）。

#### WARNING
- **[W-1] D4 が子プロセスで実際に使う手段を却下している**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/design.md:58`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:72`、`openspec/changes/fix-release-dir-commit-cross-device/apply-summary.md:15`
  - Evidence: `mock.module` で rename/rm/cp を差し替える。隔離で他テストへの影響は防ぐが、実験的 API への依存は残る。実装記録は逸脱なしとしている。
  - Fix target: Documents only
  - Recommendation: D4 と実装記録に子内限定で採用した理由、隔離の効果と API 変更リスクを記し、却下対象を親プロセスでの置換に限定する（rule 4）。

- **[W-2] D5 の配置失敗時の復元操作が実装と違う**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/design.md:68`、`packages/spirits/src/managed-pi/layout.ts:168-170`
  - Evidence: D5 は target へ再 rename と書くが、実装は `cp` で再作成・マージしてから退避コピーを削除する。復元の失敗を捕捉しても退避コピーの削除は試みる。二重障害での喪失は D5 の既知の限界であり、原子的な復元ではない。
  - Fix target: Documents only
  - Recommendation: D5 の再 rename の記述を実際のコピー復元と後片付けの順序に直す（rule 4）。

- **[W-3] 親子が同じ結果型を別々に定義している**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:93`、`packages/spirits/test/fixtures/managed-pi-cross-device-child.ts:40`
  - Evidence: `ChildResult` の全フィールドを二重に宣言し、親は JSON を型アサーションで受けるため片側の変更を型検査で検知できない。現時点の不一致はない。
  - Fix target: Implementation
  - Recommendation: 子の結果型を親から型のみで参照し、宣言を一つにする（rule 4）。

- **[W-4] 一度も選択されない fixture の分岐がある**
  - Location: `packages/spirits/test/managed-pi-layout.test.ts:138-155`
  - Evidence: `makeCommitFixture` の5呼び出しはすべて引数なし。`current: false` を使う検査はない。
  - Fix target: Implementation
  - Recommendation: 未使用のオプションを除き、常に `switchCurrent` を呼ぶ（rule 4）。

- **[W-5] 再導入修正と独立したレビュー手順が混在している**
  - Location: `.pi/skills/openspec-review-rounds.md:1-6`
  - Evidence: 未追跡のプロジェクト用手順はレビューの反復範囲と停止条件を定める。製品の動作変更はなく、D1–D6、タスク、intent のどれにも対応しない。
  - Fix target: Documents only
  - Recommendation: この変更の提出対象から外し、作業ツリーのファイル自体は削除・変更しない（rule 1）。

#### SPEC
- **[S-1] 旧形式の repair 後の拒否例に再導入できない条件がない**
  - Location: `openspec/changes/fix-release-dir-commit-cross-device/specs/managed-pi/spec.md:52`、`openspec/specs/managed-pi/spec.md:70-80,651,670-672`、`packages/spirits/src/managed-pi/launch.ts:123-139`、`packages/spirits/src/managed-pi/prepare.ts:86-96`
  - Evidence: 「既存の再導入規則に従う」とした直後に、旧形式 repair 後は起動時に明示更新を案内して非ゼロになると無条件に例示している。取得可能なインストール済み起動役は同じ ID の旧形式を再導入できる。`managed-pi-layout.test.ts:429` は compiled と fetch を渡さない隔離起動で拒否を確認し、`:380` は取得可能時の起動を確認する。`no recorded Bun runtime` は直接の検証エラーで、隔離起動の案内文そのものではない。
  - Fix target: spec
  - Recommendation: 例の拒否を「未コンパイルの隔離経路など、再導入しない経路」に限定し、取得可能時は既存規則に従うとする。`design.md:69` と `tasks.md:10` も直接検証と起動の案内を区別する。起動コードは変更しない（rule 1）。
  - Ruling: decided

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
- **[U-1] タスク 2.2 の新規 rootless Podman spirits-sandbox**
  - Reason: `podman --version`、`spirits-sandbox --help` ともに command not found。既存のマウント実測は確認したが指定環境ではない。全テストは直接実行し、過去ログによる代替なし。
  - Needs: 新規 spirits-sandbox を起動できる環境で C-2 の実測が必要。実行証跡には対象ツリーと一致する指紋付き `suite-run.log` も残す。

### Intent Comparison
- traceable: `layout.ts:146-245` の ENOENT 分離、実ディレクトリ確認、退避コピー、削除、配置と復元は Anchor 1–5、In scope、D1–D3・D5、1.1–1.4 に対応。`install.ts:224-225` で検証後に commit → switch の順序は不変。D6 のリンク切替失敗では配置を戻さず、同一 ID の既存リンクが新配置を解決する。新しいテストと子プロセスは D4、1.2–1.6。テストの削除・緩和なし。
- 既存4シナリオは現行形式のローカル検証、明示更新、チェックサム失敗時の旧版維持、欠落 bundle の repair を `managed-pi-update.test.ts`、`managed-pi-install.test.ts`、`managed-pi-repair.test.ts` と照合。新規5シナリオは4入口の成功と host 0/3、保全失敗時の削除なし、配置失敗からの復元、切替失敗時の確定、部分削除復元と元エラーの伝播を追跡。配置後の起動可能性の検査不足と切替後の例示は C-1、S-1。コピーの追加容量、復元も失敗する場合、処理中のクラッシュは設計記載の制約。並行実行を直列化する仕組みは追加されていない。
- next candidate: W-5 のみ。out of scope: 自己更新、配置レイアウト、起動判定、環境側の回避に変更なし。
- Lines: 27 / 60、超過なし。

### Comparison with verify1
- D4 の指摘に同意（W-1）。1.6 の不足、2.2 の代替環境も事実に同意するが、どちらも検証自体が完了条件であるため、WARNING・SUGGESTION ではなく C-1・C-2。共有処理と代替観測は入口固有の表示や指定環境の証明にはならない。
- 単行ヘルパーと動的 import の指摘は確認したが、今回の規約レジストリ違反や動作不良ではなくスタイルのため判定外。
- S-1 は旧形式の起動テストで省略された取得条件と現行仕様の比較、W-2 は復元操作の比較、W-3・W-4 は型と呼び出しの横断確認、W-5 は未追跡ファイルの逆照合で検出。シナリオ名と成功結果だけでは区別できない。

### Next Steps
- FAIL: 以下のみ apply で修正し、再検証モードで確認する。現状は archive 不可。
- UNVERIFIED: U-1 を指定環境で実行し、同一実行の証拠と作業ツリーの指紋を先頭にした `suite-run.log` を保存して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-release-dir-commit-cross-device
深い検証のうち次だけを修正する。記載のない修正、リファクタリング、テスト追加は禁止。intent.md は変更しない。

## Decisions
- [S-1] `openspec/changes/fix-release-dir-commit-cross-device/specs/managed-pi/spec.md:52`: 旧形式 repair 後の非ゼロ拒否例を未コンパイルの隔離経路など再導入しない経路に限る。取得可能時は既存規則に従う。`design.md:69`、`tasks.md:10` で直接検証のエラーと起動時の明示更新案内を区別し、起動コードを変えない（rule 1）。
## Fix implementation
- [C-1] `packages/spirits/test/managed-pi-layout.test.ts:396`: 1.6 の各入口に既存 runEntry で保全、削除（途中を含む）、配置、切替失敗を適用する。非ゼロ、理由、保全失敗時の削除なし、旧状態または確定した新配置、自動経路の非起動を検査する。元が起動可能なら復元後の検証・起動、欠落済み repair なら元の欠落状態、旧形式なら既存規則を検査する（rule 1）。
- [C-2] `openspec/changes/fix-release-dir-commit-cross-device/tasks.md:15`: 新規 rootless Podman spirits-sandbox で修正済み実行物の同一 ID update を実測する。コマンド・実行物の識別・下位層の初期状態・EXDEV・削除・配置・current 切替・リンク越しの内容・exit 0 を同一実行の追跡可能な evidence/*.txt に残す。指定環境がなければ 2.2 は未完了に戻し、代替マウントで完了にしない（rule 1）。
## Fix documents
- [W-1] `openspec/changes/fix-release-dir-commit-cross-device/design.md:58`: 子内限定の mock.module 採用理由、隔離効果、残る API リスクを D4 と apply-summary.md に記録し、却下対象を親プロセスの置換に限定する。
- [W-2] `openspec/changes/fix-release-dir-commit-cross-device/design.md:68`: 再 rename ではなく cp による復元と退避コピー削除の実際の順序を記す。
- [W-5] `.pi/skills/openspec-review-rounds.md:1`: この変更の提出対象から除外する。ファイルは変更・削除しない。
## Not Fixing
- Next candidates: W-3, W-4
## When done
- `openspec validate fix-release-dir-commit-cross-device --strict`、`bun run check`、`cd packages/spirits && bun test`、リポジトリルートで `bash scripts/test-clean-env.sh check test install` を実行し、項目ごとの変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~