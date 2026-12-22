## Deep Verification Report: run-launcher-on-bundled-bun

- Verification target: 58b10bdf98f61d7603444ba1aefca61440f2e54c..58b10bdf98f61d7603444ba1aefca61440f2e54c (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh`、`sh scripts/install.test.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、`sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate run-launcher-on-bundled-bun --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/run-launcher-on-bundled-bun/d-verify7.md`、同ディレクトリの `d-verify6.md` と修正報告 `d-verify8.md` も照合)

### Verdict
FAIL

**d-verify6・7 の C-3 は解消。** d-verify8 の修正結果を再現した。W-1、W-2、W-4、W-5 は未解消。別件で公開前の版表示検査に、従来は拒否した出力を通す説明のない緩和があり、機械的停止条件に該当する。実際の生成物の版表示や自己更新が失敗したわけではない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2586 / failure 0（169 ファイル、11530 assertions）。clean-env 全成功、installer 165 / 0、tmux-verify 185 / 0、check・dotenv・実更新は exit 0 |
| convention check | success 9 / failure 0（規約単体 7 pass） |
| unverified | None |
| requirements | as intended 22 / of 22 |
| scenarios | behaviour confirmed 108 / of 108, tests substantive 79 / of 108（前回の未変更分を継承） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 7 (with Decision 7 / without 0), price unrealized 2 |
| duplication | new duplication 3（配信、拒否文、manifest 解決。今回の修正による追加なし） |
| tasks | completed 16 / of 16 |

`main` の merge-base と HEAD は同一。spec-driven の全成果物が done。前回も同じ HEAD の未コミット検証で、当時のツリーは復元できない。d-verify6・7 の指摘箇所と d-verify8 が明示する `scripts/build-binaries.ts`、`scripts/test-dotenv-smoke.sh` を対象に再検証し、その他は機械的停止条件を除いて前回結論を継承した。シナリオ内訳は binary-distribution 49、host-upgrade 11、managed-pi 32、self-update 16。公開 workflow は静的照合と判定式の実行で確認し、公開自体は実行していない。

隔離 HOME で各スイートを実行。過去ログの代替利用なし。開始時と判定前の fingerprint は `7bf9fb7dfd2ec7fe1c16a66738ae486c3f72f40b206a2431cda575435b873787`。入口・helper・managed 配布物・実旧版の sidecar が一致。旧版 SHA256 は `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4`。更新後と再更新後の既定・隔離経路は Pi 1.10.0、無 set の両初回起動も成功し、最終表示は `spirits 0.9.15-smoke (Bun 1.5.0)`。`git diff --check HEAD` と各シェルの構文検査も成功。規約は base と同一で、ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の検査・許可表に緩和なし。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | シェルと一時 JS | boundary | `scripts/build-binaries.ts:590` | D1 | ARCH-PI-BOUNDARY | W-1 |
| N-2 | JS 前の runtime・引数判定 | boundary | `scripts/build-binaries.ts:324` | D2、D6 | None | W-4 |
| N-3 | helper 入口と引数型 | boundary / abstract type | `packages/spirits/bin/bootstrap-helper.ts:19` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | Bootstrap 準備・repair | boundary | `packages/spirits/src/managed-pi/bootstrap.ts:28` | D3、D4 | ARCH-LAYER | W-5 |
| N-5 | 共通準備 | boundary | `packages/spirits/src/managed-pi/prepare.ts:24` | D3 | ARCH-DUP | W-2 |
| N-6 | installed 入口と context | boundary / abstract type | `packages/spirits/bin/installed-spirits.ts:9` | D5 | ARCH-PI-BOUNDARY | None |
| N-7 | build から host・install・guards への参照 | boundary | `scripts/build-binaries.ts:45` | D2、D7、D8 | ARCH-SRC-DEV | None |

### Findings

#### CRITICAL
- **[C-7] 公開前の版表示検査で行頭の製品名を保証しなくなった**
  - Location: `.github/workflows/spirits-release.yml:123-128`（base の同ファイル 95–101 行）、`packages/spirits/src/version.ts:29-31`
  - Evidence: base は先頭行の `case` で `"spirits $version "*` を要求した。現在は先頭行の任意の位置に `spirits $version (Bun ` と `)` があれば通る。`not-spirits 0.9.15-smoke (Bun 1.5.0)` を現行の両 `grep -F` に渡して exit 0 を確認した。base の行頭一致はこれを拒否する。後続の `scripts/self-update-smoke.sh:282` も部分一致なので補えない。D8 はローカル導入後の版確認を求め、ここでは helper 準備も別コマンドで済んでいる。行頭条件を外す説明はない。再検証でも説明のない既存検査の緩和は停止条件となる。
  - Unmet condition: 公開ゲートは Bun 表示の検査を維持しながら、先頭行が `spirits <タグの版> ` で始まらなければ失敗すること。
  - Fix target: Implementation
  - Recommendation: release の2つの部分一致を、先頭行に対する Bash の `[[ "$first_line" == "spirits $version (Bun "*")" ]]` に置き換える。版は引用したままリテラルとして照合する（規則2、4）。

#### WARNING
- **[W-1] 未解消：初回出力・stdin・シグナル終了時の検査不足**
  - Location: `scripts/self-update-smoke.sh:315-332`、`scripts/build-binaries.ts:558-561,593-595`
  - Evidence: 無 set 初回の終了成功と別呼出しの版を確認するが、初回出力の Pi 版、stdin、シグナル時の残留は照合していない。C-3 の追加検査もこの経路には触れない。
  - Fix target: Implementation
  - Recommendation: 既存 smoke で初回の Pi 版、stdin、終了値、シグナル後の一時ディレクトリを照合する（規則2）。
- **[W-2] 未解消：共通準備で使い分けのない選択肢**
  - Location: `packages/spirits/src/managed-pi/prepare.ts:35,80`、`packages/spirits/src/managed-pi/bootstrap.ts:94`、`packages/spirits/src/managed-pi/default-route.ts:189`
  - Evidence: 両呼出元で `installMissing: true` 固定。
  - Fix target: Implementation
  - Recommendation: `installMissing` を外し、`canInstall` で取得可否を決める（規則4）。
- **[W-4] 未解消：配信・版情報と拒否文の重複**
  - Location: `.github/workflows/spirits-ci.yml:115-146`、`.github/workflows/spirits-release.yml:96-128,156,175`、`scripts/build-binaries.ts:502-515`、`packages/spirits/src/update/guards.ts:53`
  - Evidence: ローカル配信の手順が二重でノートにはビルド機の Bun 版を使用。拒否文は JS 側の変更が入口に反映されない。
  - Fix target: Implementation
  - Recommendation: 隔離版確認を共用してその版をノートにも使い、拒否文を既存 formatter から生成する（規則4）。
- **[W-5] 未解消：明示導入時の manifest 選択の重複**
  - Location: `packages/spirits/src/managed-pi/bootstrap.ts:45-60`、`packages/spirits/src/managed-pi/command.ts:68-85`
  - Evidence: override、タグ、取得・解析、基準 URL 算出が別々で、CLI 側の変更が helper に伝わらない。
  - Fix target: Implementation
  - Recommendation: 明示導入の取得元解決には既存 `fetchManagedManifest` を使う（規則4）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 版更新手順書の検証用起動役と今回の生成物の実測値が異なる** (reference: WARNING / reason: Out of reverification scope)
  - Location: `docs/spirits-host-upgrade.md:704`
  - Reason: 同じ `0.9.15-smoke` で記録は 115,299 バイト・`bb1b97e5…`、今回の sidecar 検証済み入口は 114,423 バイト・`02de044bc4debbe99cfa666f1a628da0c57a48e37350aac469e1870c8bae997e`。d-verify8 の修正ファイルにも d-verify6・7 の未解消箇所にも手順書は含まれない。次回の記録更新時に、検証した入口のサイズと SHA256 を同時に転記する（規則2）。

### Unverified Items
None

### Intent Comparison
- traceable: A2–A4 に生成入口・一時 JS・runtime 検査、A5 に Bootstrap・installer・更新・両経路、A6 に版表示・配布 workflow が対応する。旧形式の限定と既存 smoke の拡張は移行と現行 set の保護に対応。新規パッケージ、ホスト変更、計測マトリクス追加なし。next candidate / out of scope なし。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
verify1 の指定がないため省略。以下は指定された深い検証と修正報告の照合結果。

- **C-3（d-verify6・7）解消。** `scripts/build-binaries.ts:365-396`、生成入口 93–94 行は `LC_ALL=C tr` でタブ・CR・LF を空白へ変え、`LC_ALL=C grep -aEq` で全体を照合する。生成入口の実際の式を抽出し、両 digest なし・Bun のみ・空設定のみの各形状に対し `schemaVersion` の 1 とコンマの間に 0x00〜0x20 を挿入。受理は 09、0A、0D、20 のみ。末尾 NUL、末尾 NUL+x、先頭 x+NUL は全て不一致。両 digest ありの現行形も旧形式に一致しない。`scripts/test-dotenv-smoke.sh:434-533` の実入口では正規3形状で再導入・両 digest 保存が成功し、改変 Bun と不正記録の組合せでは要求増分ゼロ、非ゼロ終了、起動マーカー・Pi 記録なし。d-verify8 の C-3 に限定した PASS に同意する。
- **C-5 解消維持。** `.github/workflows/spirits-release.yml:136-144` は旧版の照合後に直接実行せず、`scripts/self-update-smoke.sh:336-347` がコピー先を chmod 755 してから版確認する。C-7 は旧版の権限ではなく新入口の出力判定の問題。
- W-1、W-2、W-4、W-5 は未解消、悪化なし。前回 SPEC なし。以前の C-1、C-2、C-4、C-6、S-1、S-2、W-3 は未変更部分の結論を継承。d-verify8 は C-3 の修正報告で、公開前検査の旧条件と新条件の比較は扱っていない。

### Failure Patterns
旧形式の判別と移行処理の接続漏れ | review, apply | 旧形式として取得に進める保存記録を限定し、JSON 外の空白や NUL を含む記録では部分一致せず要求が発生しないことを生成入口で確認する。 | C-3

### Next Steps
- FAIL: C-7 のみ apply で修正し、再検証する。archive 不可。C-3 の追加修正は不要。

### Fix Instructions
~~~text
/skill:openspec-apply-change run-launcher-on-bundled-bun
深い検証の指摘のうち下記だけを修正する。記載のない修正・リファクタリング・テスト追加をせず、intent.md は変更しない。

## Fix implementation
- [C-7] `.github/workflows/spirits-release.yml:125-127`: 公開前の版確認で従来の行頭一致を維持する。先頭行を取り出した後の2つの grep を `[[ "$first_line" == "spirits $version (Bun "*")" ]]` に置換する。正規の版表示は通り、同じ行の先頭に `not-` が付く場合は失敗することを確認する（規則2、4）。
## Not Fixing
- Next candidates: W-1、W-2、W-4、W-5、X-1
## When done
- `openspec validate run-launcher-on-bundled-bun --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh` を実行し、変更ファイルと結果を項目別に報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~