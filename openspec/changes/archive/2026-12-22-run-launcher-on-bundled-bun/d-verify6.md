## Deep Verification Report: run-launcher-on-bundled-bun

- Verification target: 58b10bdf98f61d7603444ba1aefca61440f2e54c..58b10bdf98f61d7603444ba1aefca61440f2e54c (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh`、`sh scripts/install.test.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、`sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate run-launcher-on-bundled-bun --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/run-launcher-on-bundled-bun/d-verify5.md`
- Mode: reverification (previous report: `openspec/changes/run-launcher-on-bundled-bun/d-verify4.md`)

### Verdict
FAIL

C-5 は解消。C-3 の既報の再現例は塞がれたが、不正な保存記録を旧形式と確定して取得を始める経路が残る。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2586 / failure 0（169 ファイル、11530 assertions）。clean-env も 2586 / 0、installer 165 / 0、tmux-verify 185 / 0。check、dotenv、実更新は exit 0 |
| convention check | success 9 / failure 0（規約検査単体 7 pass） |
| unverified | None |
| requirements | as intended 21 / of 22（Bootstrap 取得条件を除く） |
| scenarios | behaviour confirmed 108 / of 108, tests substantive 79 / of 108（C-3 は明記された現行形式の例とは別に D2 の取得条件に違反） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 7 (with Decision 7 / without 0), price unrealized 2 |
| duplication | new duplication 3（配信処理、拒否文、manifest 解決。前回から追加なし） |
| tasks | completed 16 / of 16（チェック数。3.2、6.1 の取得条件には C-3 が残る） |

`main` の merge-base は HEAD。spec-driven の全 artifact は done。指定の d-verify4 は表の途中で終わり HEAD がなく、前回の未コミット状態を差分として復元できない。記載の2ファイルと指摘箇所を再検証候補にした。比較段階で指摘元の d-verify3 を参照し、未変更部分の結論・直接検査数を継承した。binary-distribution 49/49、host-upgrade 11/11、managed-pi 32/32、self-update 16/16。公開経路は静的追跡であり GitHub Actions を実行したという意味ではない。過去ログによるスイートの代替なし。

隔離 HOME で旧版・新入口・helper の sidecar 一致を確認。実 0.9.14（SHA256 `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4`）から更新後・再更新後の両経路と無 set の両初回起動が成功。Pi 1.10.0、Bun 1.5.0。生成入口、installer、self-update smoke は `sh -n` 成功。規約正本は base と一致し、ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の緩和なし。コンパイル判定のテスト削除は D5 の判定廃止に対応する。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | シェルと一時 JS | boundary | `scripts/build-binaries.ts:590` | D1 | ARCH-PI-BOUNDARY | W-1 |
| N-2 | JS 前の runtime・引数判定 | boundary | `scripts/build-binaries.ts:323` | D2、D6 | None | C-3、W-4 |
| N-3 | helper 入口と引数型 | boundary / abstract type | `packages/spirits/bin/bootstrap-helper.ts:19` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | Bootstrap 準備・repair | boundary | `packages/spirits/src/managed-pi/bootstrap.ts:28` | D3、D4 | ARCH-LAYER | W-5 |
| N-5 | 共通準備 | boundary | `packages/spirits/src/managed-pi/prepare.ts:24` | D3 | ARCH-DUP | W-2 |
| N-6 | installed の入口と context | boundary / abstract type | `packages/spirits/bin/installed-spirits.ts:9` | D5 | ARCH-PI-BOUNDARY | None |
| N-7 | build から host・install・guards への参照 | boundary | `scripts/build-binaries.ts:45` | D2、D7、D8 | ARCH-SRC-DEV | None |

### Findings

#### CRITICAL
- **[C-3] 未解消：JSON で許されない空白を含む記録でも旧形式として取得に進む**
  - Location: `scripts/build-binaries.ts:365-375,430,573-575`、`packages/spirits/src/managed-pi/verify.ts:137-145`、`openspec/changes/run-launcher-on-bundled-bun/design.md:48`
  - Evidence: 生成済み `dist/spirits-linux-x64` から実際の `grep -Eq` パターンを取り出して照合した。schemaVersion、setId、piExecutableSha256、extensionSha256、overlaySha256 の順で id を `pi-npm-1.10.0`、各 digest を `a` 64 字にした記録で、`1` と直後のコンマの間に生の垂直タブ（0x0B）または改ページ（0x0C）を1文字入れると、どちらも JSON.parse は拒否、grep は exit 0。改行を空白に変える tr はこの2文字を変えない。`[[:space:]]` が両方を許すため `old` で直ちに return し、Bun の実測に達せず `spirits_bootstrap prepare` が sidecar を curl する。正規旧2形状は一致、現行形・エスケープしたキー・末尾コンマは不一致、多階層のリンクも case で拒否するようになった。問題は過去の例ではなく、D2 が明示した不確かな状態からの取得禁止がまだ成立しない点にある。
  - Unmet condition: 同一 id の通常起動では、確定した旧保存形式だけが runtime 検査より先に helper 取得へ進めること。
  - Fix target: Implementation
  - Recommendation: 旧形式照合前に JSON の許す空白だけ（タブ、CR、LF、スペース）をスペースに正規化し、旧形式パターンの空白はリテラルのスペースだけに限定する。不一致は既存の実測分岐へ流す。上記2入力と改変 Bun の組合せで要求ゼロ、正規の旧2形状では移行可能であることを確認する（規則2）。

#### WARNING
- **[W-1] 未解消：初回呼出しの出力・stdin・シグナル後の掃除の検査不足**
  - Location: `scripts/self-update-smoke.sh:315-332`、`scripts/build-binaries.ts:558-561,593-595`
  - Evidence: 初回呼出しの成功と別呼出しの版を調べるが、初回自身の Pi 版、stdin やシグナル時の残留を照合しない。
  - Fix target: Implementation
  - Recommendation: 既存 smoke で初回の Pi 版、stdin、終了値、シグナル終了後の一時ディレクトリを照合する（規則2）。
- **[W-2] 未解消：共通準備の使い分けのない選択肢**
  - Location: `packages/spirits/src/managed-pi/prepare.ts:35,80`、`packages/spirits/src/managed-pi/bootstrap.ts:94`、`packages/spirits/src/managed-pi/default-route.ts:189`
  - Evidence: 両呼出元とも `installMissing: true` で固定される。
  - Fix target: Implementation
  - Recommendation: `installMissing` を除き `canInstall` で取得可否を決める（規則4）。
- **[W-4] 未解消：配信・版情報と拒否文が重複**
  - Location: `.github/workflows/spirits-ci.yml:115-126`、`.github/workflows/spirits-release.yml:96-107,156,175`、`scripts/build-binaries.ts:509`、`packages/spirits/src/update/guards.ts:56`
  - Evidence: 配信処理が二重でノートの版はビルド機の Bun から取得する。拒否文も JS の formatter 変更が入口に反映されない。
  - Fix target: Implementation
  - Recommendation: 隔離版確認を共用してその版をノートにも使い、拒否文は既存 formatter から生成する（規則4）。
- **[W-5] 未解消：明示導入時の manifest 選択の重複**
  - Location: `packages/spirits/src/managed-pi/bootstrap.ts:45-60`、`packages/spirits/src/managed-pi/command.ts:68-85`
  - Evidence: override の判定、タグの選択、取得・解析・基準 URL の計算が両方にあり、CLI 側だけの変更が helper に伝わらない。
  - Fix target: Implementation
  - Recommendation: 明示導入の取得元解決には既存 `fetchManagedManifest` を使う（規則4）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: A2–A4 に生成入口・一時 JS・runtime 検査、A5 に Bootstrap・installer・更新・既定/隔離経路、A6 に版表示・配布 workflow が対応する。修正2箇所ともこの範囲。その他の変更は前回結論を継承。next candidate / out of scope はなし。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
指定の `d-verify5.md` は通常の verify1 ではなく、途中で切れた `d-verify4.md` と同じ修正の完了報告。C-5 の解消に同意する。`.github/workflows/spirits-release.yml:136-144` は sidecar 照合後、旧版を直接実行せず smoke に渡す。`scripts/self-update-smoke.sh:336-347` はコピー先を chmod 755 してから版を確認する。今回の実更新入力は実行可能なファイルで、0644 の結果は比較先の記録。C-3 の限定した再現例の解消には同意するが、全面解消には同意しない。比較先は末尾コンマ等を調べた一方、POSIX 空白と JSON 空白の差を調べていない。W-1、W-2、W-4、W-5 は報告どおり未修正。以前に解消した C-1、C-2、C-4、C-6、S-1、S-2、W-3 は未変更部分の結論を継承した。

### Failure Patterns
旧形式の判別と移行処理の接続漏れ | review, apply | 保存形式の照合で受理する文字の集合を正規の読み取り処理と比較し、不正な記録から取得しないことを確認する。 | C-3
公開ゲートと単体 smoke の実行条件の差 | review, apply | 取得直後の実行権限のまま公開ゲートを通し、コピー先での実行権限設定より先に旧版を実行しない。 | C-5

### Next Steps
- FAIL: C-3 のみ apply で修正して再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change run-launcher-on-bundled-bun
深い検証の指摘のうち、下記だけを修正する。記載のない修正・リファクタリング・テスト追加をせず、intent.md は変更しない。

## Fix implementation
- [C-3] `scripts/build-binaries.ts:365-375`: 同一 id では確定した旧保存形式だけが実測前に取得へ進めること。旧形式照合前に JSON が許すタブ・CR・LF をスペースに正規化し、正規表現の空白はリテラルのスペースだけに限定する。不一致時は既存の runtime 実測分岐へ流す。schemaVersion の 1 とコンマの間に生の 0x0B または 0x0C を置いた記録と改変 Bun で要求ゼロ、正規旧2形状で移行可能なことを確認する（規則2）。
## Not Fixing
- Next candidates: W-1、W-2、W-4、W-5
## When done
- `openspec validate run-launcher-on-bundled-bun --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、実 0.9.14 からの `sh scripts/self-update-smoke.sh <old-bin> dist/spirits-linux-x64 <ver>` を実行し、変更ファイルと結果を項目別に報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~