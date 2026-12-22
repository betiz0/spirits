## Deep Verification Report: run-launcher-on-bundled-bun

- Verification target: 58b10bdf98f61d7603444ba1aefca61440f2e54c..58b10bdf98f61d7603444ba1aefca61440f2e54c (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、`sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate run-launcher-on-bundled-bun --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/run-launcher-on-bundled-bun/verify1.md`
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（spec-driven、4 artifact とも done） |
| test | success 2585 / failure 0（169 ファイル）。clean-env でも同数、installer 165/0、tmux-verify 185/0。check、dotenv、自己更新 smoke、実 0.8.14 再配置は exit 0 |
| convention check | success 9 / failure 0（全 SHALL、全 suite 内の architecture-conventions.test.ts。重複基数・循環とも 0） |
| unverified | None |
| requirements | as intended 15 / of 22（19 MODIFIED、3 ADDED） |
| scenarios | behaviour confirmed 98 / of 108, tests substantive 79 / of 108（下記の照合範囲） |
| out-of-spec changes | behaviour changed 0 / none 0（設計と異なる継ぎ目は別計上） |
| seams | added 8 (with Decision 7 / without 1), price unrealized 2 |
| duplication | new duplication 2（D2 が意図した分類・digest 比較は除外） |
| tasks | completed 16 / of 16（チェック数。実装の不足は下記） |

`main` との merge-base は HEAD。追跡差分33ファイルに未追跡の4実装ファイルと変更成果物を加えた。開始時と判定前の fingerprint はともに `c46934bec2b90fb6a6b12ecbbd4f19f8491b7b3a46e0699ee8eb98082387c82b`。過去の suite-run.log は不使用。実配布旧版 SHA256 `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4`、新入口 `5ee14090c5be1c6e63088e20604a00c9d8ef8c1aa2a35b884301669df2558a99` は変更内の出所記録と一致。双方の起動経路、無 set、再更新で Pi 1.10.0、Bun 1.5.0 を観測。生成入口・helper の sidecar とシェル構文も成功。テストは隔離 HOME で実施した。

シナリオ照合（挙動／期待値を直接検査するテスト／総数。手順書の目視、workflow の静的追跡、代理 fixture だけでは実物の検査に数えない）:

- binary-distribution 49/35/49。`installed-spirits.ts` → `runLauncher` → `planLauncherArgs` の版・help・区切り・OpenSpec・host 拒否、環境の既定値、agent dir、ゲート、既定経路、release のタグと添付物、Bootstrap の準備・repair を照合。生成入口の実行と分類単体は区別した。通知の実画面、登録ツールを含む無引数セッション、公開イベント、旧コンパイル版固有のゲートなどは静的追跡を含む。インストーラが同一 id の別リリースを再利用する問題は個別の初回起動例ではなく要求本文の違反。
- host-upgrade 8/1/11。手順の順序、overlay、隔離、語表、停止条件、正式再測定と実更新を追跡。§9 の照合・記録と Bootstrap 記録の3例は不足。文書自体の照合は実更新 smoke と区別した。
- managed-pi 28/28/32。`readCurrentSet` → `managedSetIsCurrent` → 導入または `verifyManagedSet` → platform・agent 保護 → `spawnManagedSet` を既定・隔離で照合。取得不能な旧形式の案内、Bun 記録必須時の案内、旧形式の明示更新案内、取得失敗時の非 fallback の4例は全条件を満たさない。旧 id・旧形式を作る helper テストはシェルの状態判定を通さない。
- self-update 13/15/16。分類、offline、ガード、stable 解決、checksum、rename、後続導入、後始末を追跡。書き込み不可2例とネットワーク失敗は無 set だと既存ガード・案内に到達しない。JS のガード単体の成功は生成入口の順序の証明ではない。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | シェルと一時 JS の境界 | boundary | `scripts/build-binaries.ts:249` | D1 | ARCH-PI-BOUNDARY | W-1 |
| N-2 | JS 前の runtime 検査と分類 | boundary | `scripts/build-binaries.ts:307` | D2、D6 | None | C-2、C-3、C-4 |
| N-3 | helper 実行入口と注入用 runtime | boundary / abstract type | `packages/spirits/bin/bootstrap-helper.ts:18` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | Bootstrap の準備・repair 操作と引数型 | boundary | `packages/spirits/src/managed-pi/bootstrap.ts:17` | D3、D4 | ARCH-LAYER | C-1 |
| N-5 | 既定経路と helper の共通準備 | boundary | `packages/spirits/src/managed-pi/prepare.ts:24` | D3 | ARCH-DUP | W-2 |
| N-6 | installed 専用入口と LauncherContext | boundary / abstract type | `packages/spirits/bin/installed-spirits.ts:9`、`packages/spirits/bin/bootstrap.ts:65` | D5 | ARCH-PI-BOUNDARY | None |
| N-7 | build から host、install、guards への参照 | boundary | `scripts/build-binaries.ts:45` | D2、D7、D8 | ARCH-SRC-DEV | None |
| N-8 | 公開ビルド API、3引数・結果型と独立した Bun 入力選択 | extension point / abstract type | `scripts/build-binaries.ts:77` | None | None | S-1 |

新パッケージ、host 改変、登録 API、未登録層、型だけの禁止依存はない。D1 の単一資産で旧 updater が動き、D3 の helper はホストを起動せず、D5 の両 context は実際に使われる。`isCompiledRun` のテスト削除は D5 による関数廃止と対応し、置換先の期待値変更は D6 と一致。規約・許可表の緩和はない。

### Findings

#### CRITICAL
- **[C-1] インストーラが別リリースの拡張を残して成功する**
  - Location: `scripts/install.sh:347-355`、`packages/spirits/src/managed-pi/bootstrap.ts:35-44`、`packages/spirits/src/managed-pi/prepare.ts:86-103`、`packages/spirits/src/managed-pi/verify.ts:267-272`
  - Evidence: 版 A と B が同じ `pi-npm-1.10.0` を使う場合、A の正常な set を残して B を配置すると、helper の `prepare` は id と2つの記録の存在で current と判定し、A の保存済み manifest で A を検証して成功する。インストーラが渡した B の manifest URL はこの分岐で読まれない。`VERSION` 再配置でも同じ。`scripts/install.test.sh:778` は偽 helper への引き渡しだけを確認する。
  - Unmet condition: 起動役配置後はそのタグの manifest で一式を導入する必要がある（D4、`openspec/specs/binary-distribution/spec.md:405`）。
  - Fix target: Implementation
  - Recommendation: インストーラによる配置後の明示導入だけを helper 内で既存の指定リリース導入処理に直結し、通常起動の `prepare` は現行破損を自動置換しないままにする。既存 fixture で同一 id・異なる拡張版の再配置を照合する（規則1、2）。

- **[C-2] 自己更新の拒否より先に helper を取得する**
  - Location: `scripts/build-binaries.ts:478-508`、`packages/spirits/src/update/run.ts:101-124`
  - Evidence: シェルは拒否形と offline だけを判定し、無 set・旧形式なら `prepare` に入る。platform と配置先の書込可否は後続 JS にしかない。配置先のない隔離 HOME、`SPIRITS_RELEASE_BASE_URL=http://127.0.0.1:1` で生成入口の `update` は exit 1、`Bootstrap download failed` となり installer 案内なし。書込不可でも同じ順序で、取得に成功すれば拒否前に set まで変わる。
  - Unmet condition: D3・D6 は自己更新の全拒否条件を helper 取得より前に適用する。
  - Fix target: Implementation
  - Recommendation: 有効な自己更新形だけ、offline の早期拒否を保ち、helper 取得前に対応環境と実際の配置先ディレクトリの書込可否を既存の案内で判定する。無 set・書込不可時の要求ゼロを既存 smoke で確認する（規則2）。

- **[C-3] runtime 以外の状態破損で JS を遮断し、不完全な記録から helper も取得する**
  - Location: `scripts/build-binaries.ts:309-360,506-519`、`packages/spirits/src/managed-pi/verify.ts:137-169`
  - Evidence: `installed.json` が読めないだけで Bun と空設定の実測前に `ambiguous` → 拒否となり、正常な runtime でも JS の検証や `managed-pi update` に進めない。逆に `{"schemaVersion":1,"setId":"pi-npm-1.10.0"}` は2つのキーと括弧があるため `old` → ダウンロードとなるが、既存検証では必須の拡張等の記録を欠く破損である。`readlink` の一律 missing 扱いも存在する非リンクを欠落と区別しない。
  - Unmet condition: D2 は確定した欠落・旧形式だけを取得対象にし、runtime が一致する他の破損は JS に渡す。
  - Fix target: Implementation
  - Recommendation: 欠落と既知の旧保存形式だけを取得対象とし、不明な状態では実際の Bun・空設定が一致すれば JS の既存検証へ、不一致ならローカル拒否へ進める。旧形式判定に失敗したこと自体を取得理由にしない（規則2）。

- **[C-4] Bootstrap 失敗時に復旧案内が欠ける**
  - Location: `scripts/build-binaries.ts:379-419,508-512`、`packages/spirits/bin/bootstrap-helper.ts:59`、`openspec/changes/run-launcher-on-bundled-bun/specs/managed-pi/spec.md:104,123,148`
  - Evidence: 無 set で到達不能の loopback URL を指定した通常起動は exit 1、取得失敗と `Repair: spirits managed-pi repair` の2行だけ。set がないのでその repair は保存 manifest を使えない。helper 内の manifest 取得例外も理由だけで終了する。現行 runtime 拒否にも rollback がなく、旧形式の取得失敗には明示 update がない。
  - Unmet condition: 既定起動の取得・検証失敗は理由、repair、旧版への戻し方、取得不能の旧形式は明示更新、自己更新失敗はインストーラ再実行の案内が必要。
  - Fix target: Implementation
  - Recommendation: 既存の `managedRepairHint`、更新・導入案内を生成時と helper の失敗出口に適用し、呼出形と状態に対応する案内を非ゼロ終了前に出す（規則2）。

- **[C-5] 公開前の自己更新 smoke が削除された**
  - Location: `.github/workflows/spirits-release.yml:83-132`、`.github/workflows/spirits-ci.yml:154`、`scripts/self-update-smoke.sh:382`
  - Evidence: base の `sh scripts/self-update-smoke.sh ...` が消え、現行はローカル `--version` だけで公開に進む。CI は `sh -n` のみ。疑似旧版の廃止は D6 通りだが、D8 が残す実更新検査の削除は説明されていない。また現版での2回目の更新後は以前 `assert_managed_set` 内で実行した隔離起動が消え、ファイルの存在と Bun の版だけでは Pi の起動失敗を検出できない。
  - Unmet condition: リリース対象の移行失敗を公開前に止め、既存の再更新後の起動検証も維持する。
  - Fix target: Implementation
  - Recommendation: 公開前に `spirits-v0.9.14` の実資産と sidecar を照合し、その実体と対象成果物で smoke を実行して失敗時は停止する。再更新後にも既存の `assert_routes` を呼ぶ（規則1、2）。

- **[C-6] ホスト更新手順を完了しても新資産の記録が揃わない**
  - Location: `docs/spirits-host-upgrade.md:485-511,685`、`openspec/changes/run-launcher-on-bundled-bun/specs/host-upgrade/spec.md:20,39,51`
  - Evidence: §5 は生成を説明するが、§9 の表と検索には旧起動役形式の検出、新入口・helper の資産名と digest の更新がない。現行表も旧 81,405,408 バイトの起動役のみで helper 行なし。検索を通しても要求された記録が残らない。
  - Unmet condition: 手順書そのものが成果物であり、記録値の照合・更新・Bootstrap 記録の3シナリオを実行できる必要がある。
  - Fix target: Implementation
  - Recommendation: §9 に両資産の名前・digest を同じビルドから照合して記録するコマンドと旧形式の残存確認を加え、現行表をその測定値で更新する。旧測定を残すなら履歴と分ける（規則2）。

#### WARNING
- **[W-1] シェルの stdin・シグナル終了と初回起動先を smoke が十分に判別しない**
  - Location: `scripts/test-dotenv-smoke.sh:126-135`、`scripts/self-update-smoke.sh:324-331`、`scripts/build-binaries.ts:494-527`
  - Evidence: 通常終了と一時ディレクトリは検査するが、透過・初回は exit 0 だけでも通り、Pi の版かを検査しない。stdin の到達とシグナル終了時の掃除も直接検査しない。同期子の終了待ち中はシェル単独への TERM が遅延し得る [needs confirmation]。
  - Fix target: Implementation
  - Recommendation: 既存 smoke 内で初回出力の Pi 版と、stdin・終了コード・シグナル後の残留を検査する（規則2）。
  - Needs confirmation: 子が入力待ちの間に入口 PID だけへ TERM を送り、終了と一時ファイルの有無を確認する。

- **[W-2] 共通準備に常に真の選択肢がある**
  - Location: `packages/spirits/src/managed-pi/prepare.ts:35,80`、`packages/spirits/src/managed-pi/default-route.ts:189`、`packages/spirits/src/managed-pi/bootstrap.ts:43`
  - Evidence: 全呼出元が `installMissing: true` で、`canInstall` と独立した使い分けがない。
  - Fix target: Implementation
  - Recommendation: `installMissing` を除き、欠落時は `canInstall` で決める（規則4）。

- **[W-3] 初回準備と同梱内容の説明が実装と異なる**
  - Location: `packages/spirits/README.md:346`、`README.md:110`、`docs/architecture/fixed-value-constants.md:103,124`
  - Evidence: コピーした入口が無 set なら起動しないという説明は fresh smoke と反する。組み込みスキルは launcher payload ではなく拡張 bundle 側。固定値文書は helper の用途から新規導入を落とし、照合を将来のグループの作業と書く。
  - Fix target: Documents only
  - Recommendation: 無 set・旧形式での同タグ準備と取得不能時の拒否を記し、スキルの収録先と固定値の現在の照合範囲を訂正する（規則1）。

- **[W-4] workflow のローカル配信手順と版の情報源が二重化している**
  - Location: `.github/workflows/spirits-ci.yml:105`、`.github/workflows/spirits-release.yml:91-129,140,159`
  - Evidence: 両方に配信・待機・隔離起動が重複する。版検査は `(Bun ` と `)` の存在しか見ず、ノートにはビルド機の `bun --version` を使う。現在はともに 1.5.0 だがビルド機だけを変えるとノートがずれる。もう一つの重複は `scripts/build-binaries.ts:457` と `packages/spirits/src/update/guards.ts:49` の拒否文面で、JS だけを更新しても配布版には届かない。
  - Fix target: Implementation
  - Recommendation: 既存の隔離 smoke の版照合を共用し、ノートには検証した一式の版を使う。拒否文は既存 formatter から生成する（規則4）。

#### SPEC
- **[S-1] D8 の既存ビルド内部処理を越える公開 API と別 tarball 選択**
  - Location: `scripts/build-binaries.ts:77-105,168,184,227,249,545-548,592-598`
  - Evidence: N-8。base にない3つの公開型とビルド関数群は他ファイルから利用されない。`--bun-tarball` は `--inputs` の `bun.tgz` を独立に上書きでき、配布 manifest と違う実行ファイルの期待値を焼ける。D2・D8 は同じ入力を使う既存スクリプトを選んでおり、この選択点の Decision はない。
  - Fix target: Implementation
  - Recommendation: 外部利用のないビルド関数・型をファイル内に閉じ、独立した tarball 上書きを除いて `inputsDir` の配布用 `bun.tgz` に一本化する（規則4）。
  - Ruling: decided

- **[S-2] インストーラに許された情報と新形式の判別方法が矛盾する**
  - Location: `openspec/changes/run-launcher-on-bundled-bun/specs/binary-distribution/spec.md:141-144,225-230`、`scripts/install.sh:192-215`
  - Evidence: 依存先を資産名・checksum・`--version`・`--help` のみに限定する一方、同名資産を helper 失敗と独立に判別する必要がある。実装は先頭2行と `SPIRITS_RELEASE_VERSION` を読む。無 set での版確認が取得を起こさないこの方式は合理的だが、現在の列挙に含まれない。
  - Fix target: spec
  - Recommendation: 配布形式識別子と埋め込み版だけをインストーラが読める配布メタデータとして明記し、JS 内部・登録内容への非依存は維持する（規則2、4）。
  - Ruling: decided

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: A2–A4 は生成スクリプト、2つの bin 入口、runtime 定数、環境 smoke。A5 は共通準備・既存分類・install・更新先・テスト・実移行の証拠。A6 は版、CI、release、配布文書と Purpose。変更された挙動に独立した next candidate、Out of scope への抵触はない。N-8 は継ぎ目としてのみ計上した。
- Lines: 23 / 60（見出し・空行・Original Request を除く）。超過なし。

### Comparison with verify1
- CRITICAL 1 を C-2 として採用。WARNING 1 は正常な runtime で明示更新まで遮断し、不完全な状態から逆に取得するため C-3。WARNING 2 は手順そのものが要求対象のため C-6。WARNING 3 は既存検査を削除したため機械的停止条件 C-5。WARNING 4 は W-3 に採用。
- 未確認だった実 0.8.14 は `setsid -w env -i PATH=/usr/bin:/bin HOME=<隔離HOME> VERSION=0.8.14 sh scripts/install.sh` で公開 GitHub 資産を取得・照合し exit 0。`current -> releases/pi-1.6.0`、拡張 0.8.14、`spirits 0.8.14 (Bun 1.4.2)` を確認した。
- 独自指摘 C-1 は偽 helper への URL 引き渡しと実際の導入の差、C-4 は非ゼロだけでなく案内全体を比較した結果。W-1、W-2、W-4、S-1、S-2 は assertion の対象、全呼出元、base の公開面、仕様間の許可範囲まで照合した差である。

### Next Steps
- FAIL: 下記だけを apply で修正し、このレポートを前回結果として再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change run-launcher-on-bundled-bun
深い検証のうち以下だけを修正する。記載していない修正・リファクタリング・テスト追加はしない。intent.md は変更しない。

## Decisions
- [S-1] `scripts/build-binaries.ts:77,545,592`: 外部利用のない公開型・関数を内部化し、独立した tarball 上書きを外して配布入力の bun.tgz だけから期待値を生成する（規則4）。
- [S-2] `openspec/changes/run-launcher-on-bundled-bun/specs/binary-distribution/spec.md:144`: 形式識別子と埋め込み版だけを追加の配布メタデータとして許可し、JS 内部への依存禁止を保つ（規則2、4）。
## Fix implementation
- [C-1] `scripts/install.sh:353`、`packages/spirits/src/managed-pi/bootstrap.ts:35`: 配置後の明示導入は既存の対象リリース導入処理を必ず使う。通常起動の破損拒否は維持し、同一 id・異なる拡張版での再配置を既存 fixture で確認する（規則1、2）。
- [C-2] `scripts/build-binaries.ts:478`: 自己更新の対応環境・配置先書込可否を helper 取得前に既存案内付きで判定する。offline 早期拒否を維持し、無 set・書込不可の要求ゼロを既存 smoke で確認する（規則2）。
- [C-3] `scripts/build-binaries.ts:309`: 確定した欠落・旧形式だけを取得に回す。不明な記録は取得せず runtime が一致すれば既存 JS 検証に渡し、不一致は実行前に拒否する（規則2）。
- [C-4] `scripts/build-binaries.ts:379`、`packages/spirits/bin/bootstrap-helper.ts:59`: helper 取得・検証・実行と runtime 拒否の各失敗で、理由と既存の repair・rollback、取得不能な旧形式の明示更新、自己更新の installer 案内を呼出形に合わせて出す（規則2）。
- [C-5] `.github/workflows/spirits-release.yml:83`、`scripts/self-update-smoke.sh:382`: 公開前に実 spirits-v0.9.14 と sidecar を取得・検証して対象成果物で既存 smoke を必須実行する。再更新後も assert_routes で検証する（規則1、2）。
- [C-6] `docs/spirits-host-upgrade.md:485,685`: §9 に旧形式の残存確認と入口・helper の名前と digest の照合・記録手順を追加し、現行表を同一ビルドの実測値へ更新する（規則2）。
## Fix documents
- [W-3] `packages/spirits/README.md:346`、`README.md:110`、`docs/architecture/fixed-value-constants.md:103,124`: 欠落時の準備、取得不能時の拒否、組み込みスキルの収録先、固定値照合の現状を訂正する。
## Not Fixing
- Next candidates: W-1、W-2、W-4
## When done
- `openspec validate run-launcher-on-bundled-bun --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートから `bash scripts/test-clean-env.sh`、生成入口の dotenv smoke と実 0.9.14 からの self-update smoke を実行し、項目ごとの変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~