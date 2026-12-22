## Deep Verification Report: run-launcher-on-bundled-bun

- Verification target: 58b10bdf98f61d7603444ba1aefca61440f2e54c..58b10bdf98f61d7603444ba1aefca61440f2e54c (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、`sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate run-launcher-on-bundled-bun --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/run-launcher-on-bundled-bun/verify1.md`（Phase C で補足照合）
- Mode: reverification (previous report: `openspec/changes/run-launcher-on-bundled-bun/d-verify1.md`、修正報告 `openspec/changes/run-launcher-on-bundled-bun/d-verify2.md`)

### Verdict
FAIL

前回の CRITICAL 6 件のうち 4 件は解消。C-3 は曖昧な状態でも取得が起こり、C-5 は公開ジョブが旧版を実行できず smoke の手前で停止する。ローカルの実更新成功だけではこの二つを検出できない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（spec-driven、4 成果物 done） |
| test | success 2586 / failure 0（169 ファイル、11530 assertions）。clean-env も 2586/0、installer 165/0、tmux-verify 185/0。check、dotenv、実更新は exit 0 |
| convention check | success 9 / failure 0（全 SHALL、architecture-conventions.test.ts） |
| unverified | None |
| requirements | as intended 19 / of 22（配布成果物、Bootstrap、managed Bun の起動時検証を除く） |
| scenarios | behaviour confirmed 103 / of 108, tests substantive 79 / of 108（前回の範囲外判定を継承。内訳は下記） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 7 (with Decision 7 / without 0), price unrealized 2 |
| duplication | new duplication 3（前回の2群と明示導入時の manifest 解決） |
| tasks | completed 16 / of 16（チェック数。3.2、4.1、6.1 に下記の不足） |

`origin/main` に対応する main の merge-base は HEAD。追跡差分33ファイル、未追跡の実装4ファイルと変更成果物を対象にした。前回も未コミットで差分の直接復元はできないため、指摘箇所と修正報告を変更候補とし、その他は前回の結論を継承した。開始時・判定前の fingerprint は `1e52a7712e7f86717aec43c5c8f24b075e63a8b0b6070d7a55772a5499da9268`。過去ログによる実行代替なし。隔離 HOME で実施。規約は base と全文一致し、ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の検査・許可表に緩和なし。

シナリオ（挙動／直接検査／総数）：binary-distribution 45/35/49（タグ公開・テーマ添付・prerelease と現行 runtime 破損の全条件を満たさない）、host-upgrade 11/1/11、managed-pi 31/28/32（改変 Bun の無通信拒否に例外）、self-update 16/15/16。手順書・workflow の静的確認を自動テストに加算せず、同一 id 再配置の追加テストは要求本文の補強とした。既存の通常系・異常系検査は残り、再更新後の両経路の検査も復帰した。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | シェルと一時 JS | boundary | `scripts/build-binaries.ts:606` | D1 | ARCH-PI-BOUNDARY | W-1 |
| N-2 | JS 前の runtime・引数判定 | boundary | `scripts/build-binaries.ts:323` | D2、D6 | None | C-3、W-4 |
| N-3 | helper 入口と実行引数型 | boundary / abstract type | `packages/spirits/bin/bootstrap-helper.ts:19` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | Bootstrap の準備・repair | boundary | `packages/spirits/src/managed-pi/bootstrap.ts:28` | D3、D4 | ARCH-LAYER | W-5 |
| N-5 | 共通準備 | boundary | `packages/spirits/src/managed-pi/prepare.ts:24` | D3 | ARCH-DUP | W-2 |
| N-6 | installed 専用入口と context | boundary / abstract type | `packages/spirits/bin/installed-spirits.ts:9` | D5 | ARCH-PI-BOUNDARY | None |
| N-7 | build から host・install・guards の参照 | boundary | `scripts/build-binaries.ts:45` | D2、D7、D8 | ARCH-SRC-DEV | None |

前回 N-8 は撤去。新規パッケージ・ホスト改変なし。明示導入は D4 の同じ helper 内の操作であり、独立した新規配布物ではない。

### Findings

#### CRITICAL
- **[C-3] 未解消：旧形式を確定できない状態でも helper を取得する**
  - Location: `scripts/build-binaries.ts:345-395,591-594`、`packages/spirits/src/managed-pi/verify.ts:137-169`
  - Evidence: 旧判定が独立した grep の積で、キーの非検出を欠落とみなす。現行の記録で JSON キー `"bunSha256"` を等価な `"bun\u0053ha256"` と書いた入力を検査した。JSON.parse は長さ64の bunSha256 を返すが、生成済み入口から抽出した7個の形状検査は全て exit 0、Bun キーの2検査は exit 1、空設定の2検査は exit 0。結果は old で、改変 Bun でも実測より先に curl に入る。また必須5フィールドの後ろに余分なコンマを置いた不正 JSON も7検査を通った。リンクも `releases/?*` が `releases/pi-npm-1.10.0/other` のような複数階層を旧 id とする。単純な記録不足と非リンクの修正だけでは不十分。
  - Unmet condition: D2、タスク3.2・6.1では、明確な欠落または確認できた旧形式だけが通常起動時の取得理由であり、現行 runtime の破損は無通信で拒否する。
  - Fix target: Implementation
  - Recommendation: 旧 id は正規の単一 set id のリンクに限定し、同一 id は既知の旧保存形式に全体が一致する場合だけ旧とする。キー非検出だけで旧とせず、不確かな記録は実測一致なら JS 検証へ、不一致なら取得せず拒否する。既存 smoke で上記入力の要求ゼロと正規旧形式の移行を確認する（規則2）。

- **[C-5] 未解消：公開ジョブがダウンロード直後の実行権限のない旧版で停止する**
  - Location: `.github/workflows/spirits-release.yml:130-146`、`scripts/self-update-smoke.sh:336-347,388`
  - Evidence: 新規の `mktemp -d` に `curl -o` で作られる通常ファイルには実行ビットが付かない。sidecar 検証後の141行で `env` がこのファイルを直接実行し、Permission denied（126）で `set -e` が停止する。後続の smoke はコピー先を chmod して版検査するが、そこまで到達しない。今回のローカル試験は実行可能な旧版を直接 smoke に渡しており、更新・再更新とも Pi 1.10.0、Bun 1.5.0、初回両経路も成功した。公開ジョブの起動条件とは異なる。
  - Unmet condition: 正常なタグ公開で検証済みの実 0.9.14 からの必須 smoke を実行し、成功すれば Release 作成へ進めること。
  - Fix target: Implementation
  - Recommendation: workflow の重複した旧版直接実行・版検査（140–142行）を削り、sidecar 検証後は既存 smoke のコピー・chmod・0.9.14 検査をそのまま使う。ダウンロード直後と同じ実行不可の旧版を入力にして確認する（規則1、4）。

#### WARNING
- **[W-1] 未解消：初回の起動先、stdin とシグナル後の掃除の検査が弱い**
  - Location: `scripts/self-update-smoke.sh:315-332`、`scripts/build-binaries.ts:573-581,606-613`
  - Evidence: 初回は終了値・一式・別呼出しの版だけを確認し、その呼出しが返した Pi の版を読まない。stdin とシグナル時の残留も直接検査しない。同期実行中の入口単独への TERM の遅延は [needs confirmation]。
  - Fix target: Implementation
  - Recommendation: 既存 smoke で初回の出力、stdin、終了値、シグナル後の残留を照合する（規則2）。
  - Needs confirmation: 子の入力待ち中に入口 PID のみに TERM を送り終了と残留を観測する。
- **[W-2] 未解消：共通準備の未使用の選択肢**
  - Location: `packages/spirits/src/managed-pi/prepare.ts:35,80`、`packages/spirits/src/managed-pi/bootstrap.ts:93`、`packages/spirits/src/managed-pi/default-route.ts:189`
  - Evidence: 全呼出元が `installMissing: true` を指定し、独立な切替になっていない。
  - Fix target: Implementation
  - Recommendation: `installMissing` を除き `canInstall` で欠落時の取得可否を決める（規則4）。
- **[W-4] 未解消：workflow の配信・版情報と更新拒否文が重複**
  - Location: `.github/workflows/spirits-ci.yml:105`、`.github/workflows/spirits-release.yml:91-128,158`、`scripts/build-binaries.ts:521`、`packages/spirits/src/update/guards.ts:49`
  - Evidence: 配信・待機・版照合が二重で、ノートには一式でなくビルド機の Bun を使う。両者は現状1.5.0。更新拒否文も JS 側だけ変更してもシェルに反映されない。
  - Fix target: Implementation
  - Recommendation: 隔離版照合を共用してノートにその結果を使い、拒否文は既存 formatter から生成する（規則4）。
- **[W-5] 明示導入の manifest 選択を既存処理と二重に実装**
  - Location: `packages/spirits/src/managed-pi/bootstrap.ts:45-60`、`packages/spirits/src/managed-pi/command.ts:68-85`
  - Evidence: 版からのタグ選択、空の override 判別、URL 取得・parse・相対資産の基準 URL 算出が公開済み `fetchManagedManifest` と同じ。将来 CLI のミラー解決だけ直すと、同じ URL の明示導入で helper だけ旧規則が残る。現状の挙動差はない。
  - Fix target: Implementation
  - Recommendation: 明示導入の source 取得を既存 `fetchManagedManifest` の呼出しに置き換える（規則4）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None。全 suite を直接実行した。公開操作は実施せず、workflow は静的追跡とローカルの実資産 smoke で照合した。

### Intent Comparison
- traceable: A1–A4 に入口・JS・同一 tarball の digest・設定隔離、A5 に helper・installer・既定/隔離・更新、A6 に版表示・配布・手順書が対応。テストと翻訳は各変更に対応。次候補・対象外の挙動追加なし。
- Lines: 23 / 60（見出し、空行、Original Request を除外）。超過なし。

### Comparison with verify1
- `d-verify1.md` の C-1 は解消。`scripts/install.sh:353-356` → `bootstrap-helper.ts:45-58` → `bootstrap.ts:45-74` の明示導入は保存済み manifest を再利用しない。`managed-pi-default-route.test.ts:616-646` が同一 id の別の拡張版から対象版への置換を実際に検査する。
- C-2 は解消。`scripts/build-binaries.ts:544-571` で offline、platform、配置先の書込・検索可否を取得前に判定。無 set・書込不可の案内と要求ゼロの smoke 成功。C-4 も解消。`scripts/build-binaries.ts:416-487` の失敗出口で repair・rollback と状態別の install/update、自己更新の installer 案内を出す。取得・checksum・破損の smoke 成功。
- C-6 は解消。`docs/spirits-host-upgrade.md:498-514,704-705` の形式・件数・名前・実測値の手順と表を確認。両 sidecar 検証成功、入口 115299 bytes `bb1b97e5…`、helper 161192464 bytes `438da177…` が一致。W-3 は `packages/spirits/README.md:346`、`README.md:110`、`docs/architecture/fixed-value-constants.md:102,120-137` の訂正で解消。
- S-1 は `scripts/build-binaries.ts:77` 以下の公開 API と別 tarball 選択を除去し解消。S-2 は `specs/binary-distribution/spec.md:144-145` で識別子・埋め込み版の用途を限定し解消。W-1、W-2、W-4 は前回どおり未解消。
- `d-verify2.md` の限定 PASS のうち C-3、C-5 には同意しない。単純な malformed 入力だけでは形状検査の誤認を、実行可能なローカル旧版だけでは curl 後の権限を検出できない。W-5 は C-1 の修正で導入された処理を既存 CLI と比較した結果。
- `verify1.md` の CRITICAL 1、WARNING 2・4 は解消。WARNING 1・3 は上記 C-3・C-5 として継続。明示シナリオの無通信拒否とタグ公開を阻むため CRITICAL。旧 0.8.14 再配置は今回変更のない経路で前回の結論を継承した。

### Failure Patterns
明示導入と既存状態の再利用 | propose, review, apply | 同じ識別子で内容が異なる版を配置し、対象版の実データに切り替わることを確認する。 | C-1
取得前の拒否条件の接続漏れ | review, apply | 前段で取得を追加したときは後段の拒否条件を無状態でも取得前に適用する。 | C-2
旧形式の判別と移行処理の接続漏れ | review, apply | 壊れた記録や曖昧な状態を既知の旧形式と区別し、取得の有無まで確認する。 | C-3
復旧案内の分岐漏れ | review, apply | 処理を前段に移したときは失敗理由と状態に応じて実行できる復旧手順を全出口で保つ。 | C-4
公開ゲートと単体 smoke の実行条件の差 | review, apply | 公開ジョブで実際に取得した直後の権限と配置から必須 smoke に到達することを確認する。 | C-5
配布物変更と実測記録の同期漏れ | propose, review, apply | 成果物の変更時は生成手順だけでなく現行表と照合手順も同じビルドに合わせる。 | C-6

### Next Steps
- FAIL: C-3、C-5 だけを apply で修正し、再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change run-launcher-on-bundled-bun
深い検証のうち以下だけを修正する。記載していない修正・リファクタリング・テスト追加はしない。intent.md は変更しない。

## Fix implementation
- [C-3] `scripts/build-binaries.ts:345-395,591-594`: 取得対象を確定した欠落と旧形式に限定する。旧 id は単一の正規 set id のリンク、同一 id は既知の旧保存形式に全体が一致する場合だけとし、キー非検出だけで旧としない。不確かな記録は実測一致なら JS 検証へ、不一致なら無通信で拒否する。既存 smoke でエスケープされた現行キー、末尾コンマ、不正な多階層リンクの要求ゼロと正規旧形式の移行を確認する（規則2）。
- [C-5] `.github/workflows/spirits-release.yml:140-142`: 実行ビットのない取得直後の旧版を直接実行する重複検査を除去し、sidecar 検証後は既存 smoke 内のコピー・chmod・0.9.14 版確認を使う。実行不可の旧版入力から成功を確認する（規則1、4）。
## Not Fixing
- Next candidates: W-1、W-2、W-4、W-5
## When done
- `openspec validate run-launcher-on-bundled-bun --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh`、修正後の生成入口による dotenv smoke と実 0.9.14 からの self-update smoke を実行し、項目ごとの変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~