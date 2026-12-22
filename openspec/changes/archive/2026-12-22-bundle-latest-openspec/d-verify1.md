## Deep Verification Report: bundle-latest-openspec

- Verification target: 46edfc79b3a28ade1453cff87c0f68277d2051e3..46edfc79b3a28ade1453cff87c0f68277d2051e3 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.GCHpACXoTs bash scripts/test-clean-env.sh check test install tmux-verify`、`HOME=/tmp/tmp.GCHpACXoTs bash scripts/test-clean-env.sh -- sh scripts/self-update-smoke.sh /tmp/old-0914/spirits dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate bundle-latest-openspec --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2613 / failure 0（Bun）、install 171/0、tmux-verify 185/0、移行 smoke 1/0、`bun run check` 終了 0 |
| convention check | success 9 / failure 0（SHALL 9 規約、全 suite 内の architecture-conventions 7 ケース成功） |
| unverified | None |
| requirements | as intended 5 / of 8（有効な要件。別に REMOVED 1 件の廃止を確認） |
| scenarios | behaviour confirmed 32 / of 36, tests substantive 29 / of 36 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 5 (with Decision 5 / without 0), price unrealized 0 |
| duplication | new duplication 2（配置先条件、help 標識） |
| tasks | completed 8 / of 9（チェックは 9/9、1.2 の検証条件が一部未達） |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | GitHubRepository と 2 配布元 | abstract type | `packages/spirits/src/constants.ts:52` | D2・D5 | ARCH-SPIRITS-LAYER | None |
| N-2 | repository・prefix・年齢・時計を取る既存 resolver と TagSelection / ReleaseEntry | extension point | `packages/spirits/src/update/release.ts:39` | D2 | ARCH-LAYER | None |
| N-3 | OpenSpec 配置から既存 resolver への依存 | boundary | `packages/spirits/src/update/openspec-artifact.ts:39` | D2 | ARCH-CYCLE | None |
| N-4 | 公式 OpenSpec Releases API と同一 release の SHA256SUMS | external dependency | `packages/spirits/src/update/openspec-artifact.ts:181` | D2・D3 | None | C-1 |
| N-5 | DownloadChecksummedArtifactOptions と複数 entry 用取得処理 | boundary | `packages/spirits/src/update/download.ts:70` | D3 | ARCH-DUP | C-1 |

同じ変更点を通る型と関数は一組で数えた。StableRelease は既存の結果型の改名。D1 の接続は既存の起動役とサブコマンド内。D3 は既存のストリーム検証を共用し、D2 は spirits と OpenSpec で配布元と選択条件を切り替える。新規パッケージ、層、host 差分、規約・例外の変更なし。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は AST・所属・公開面・解決・循環・重複の既存検査で確認。標識のシェル側への複記は `scripts/install.test.sh:881` の定数照合と公開 help の実行検査がある。配置先条件の複記には実際の差がある。

### Findings

#### CRITICAL
- **[C-1] 別ファイルの SHA256 を対象 archive のものとして受理する**
  - Location: `packages/spirits/src/update/download.ts:56-65`、`openspec/changes/bundle-latest-openspec/specs/binary-distribution/spec.md:34-36,124-126`
  - Evidence: 実関数 `checksumEntryFor` に 64 桁の a と `  openspec-linux-x64.tar.gz backup` を連結した 1 行だけを渡すと、対象名の entry が無いのに 64 桁の a を返した。空白分割の第 2 語だけを読み、後続を捨てるため。別名の行が先なら正しい後続 entry も読まない。`downloadChecksummedArtifact` はその値で archive を要求し、バイト列が一致すれば展開する。公式 v2.4.1 の実リストは対象が 6 行目で現状は正常だが、欠落時の拒否と該当 entry 限定の両条件に反する。
  - Unmet condition: digest に続くファイル名全体が対象 asset を表すことを確認していない。
  - Fix target: Implementation
  - Recommendation: `sha256sum` の区切りと任意のバイナリ印を除いた残り全体をファイル名として照合し、別名は読み飛ばして対象が無ければ取得前に失敗させる（規則 1）。

- **[C-2] 自己更新が利用者の実行できないファイルを自動置換する**
  - Location: `packages/spirits/src/update/openspec-artifact.ts:83-91`、`scripts/install.sh:269-275`、`packages/spirits/bin/bootstrap.ts:191-192`
  - Evidence: 非 root の所有者が持つ mode `0641` の通常ファイルでは、所有者に実行権がなく installer の `-x` は偽。一方 `0641 & 0111` は 1 なので自己更新だけは取得し、成功時に `rename` でそのファイルを失う。D4 と self-update の「CLI でない既存ファイルは自己更新でも保持する」は取得前の保護を両経路に要求する。既存テストは `0644` とリンク切れだけでこの差を検出しない。
  - Unmet condition: いずれかの実行ビットがあることと、更新を実行する利用者が実行可能であることは同じではない。
  - Fix target: Implementation
  - Recommendation: `lstat` で通常ファイルと確認した後に既存の `access` と `fsConstants.X_OK` で実行可否を判定し、確認失敗なら取得せず保持する。未配置の許可と手動経路は変えない（規則 2）。

- **[C-3] 自己更新に追加された要求だけが無通信上限を無視する**
  - Location: `packages/spirits/bin/bootstrap.ts:192,312`、`packages/spirits/src/update/openspec-artifact.ts:169`、`openspec/specs/self-update/spec.md:149-153`
  - Evidence: `SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS=2` では本体と managed が `resolveIdleTimeoutMs` を使う一方、追加した自動取得は timeoutMs を渡さず `OPENSPEC_CLI_TIMEOUT_MS`（15000 ms）になる。OpenSpec API が 3 秒後に初めて応答すると、指定した 2 秒を超えても受理する。未指定でも README.md:48 の 10 秒と異なる。D4 の例外は取得失敗を警告にすることであり待ち時間の変更ではない。
  - Unmet condition: `spirits update` が行う API と asset 要求に自己更新の無通信上限が一貫して適用されていない。
  - Fix target: Implementation
  - Recommendation: 自己更新の `autoFetchOpenspec` から `timeoutMs: resolveIdleTimeoutMs(options.env)` を渡す。時間切れは引き続き警告だけにし、手動導入の既定値は変更しない（規則 2）。

- **[C-4] 1.2 の配置失敗検査は既存 CLI を用意していない**
  - Location: `openspec/changes/bundle-latest-openspec/tasks.md:6`、`packages/spirits/test/openspec-artifact.test.ts:340-357`
  - Evidence: 既存 CLI を置いた展開失敗の検査はあるが、配置失敗は `openspec/` ディレクトリを作り、その下の `content.txt` を確認するだけ。自動経路ならこの配置先は取得前に除外される。実際の rename 失敗を通した点は有効だが、完了済み 1.2 が明記する既存実行ファイルの保持を調べる検査が無い。製品で rename 失敗時に既存ファイルが壊れたという指摘ではない。
  - Unmet condition: 検証済み archive の配置に失敗した時点で、配置先に実行可能な通常ファイルがあり、失敗後も同じ内容であることを確認していない。
  - Fix target: Implementation
  - Recommendation: 既存 CLI を置き、staging 作成後に fixture の取得処理から非 root 所有の配置先親ディレクトリだけを書込不可にして実際の rename を失敗させ、失敗理由と元の CLI の内容を確認し、権限を finally で戻す検査を 1.2 に補う（規則 2）。

#### WARNING
- **[W-1] 最新版で配置を省略した installer の成功結果を検査していない**
  - Location: `scripts/install.test.sh:957-971`、`scripts/install.sh:396-412`
  - Evidence: 同版実行は失敗を注入して警告しか検査しない。成功ケースは VERSION 指定。旧 28g も空の HOME に VERSION を指定しており、名前に反して省略経路の成功検査ではなかった。現行の省略経路は同じ取得関数を呼ぶ。
  - Fix target: Implementation
  - Recommendation: 同版の既設 HOME で VERSION 未指定かつ取得成功のとき、本体不変と CLI 配置を一緒に確認する（規則 2）。

- **[W-2] 起動後の CLI 判定と他機能の利用可否まで検査が届いていない**
  - Location: `packages/spirits/test/managed-pi-bootstrap.test.ts:512-528,642-690`、`packages/spirits/src/index.ts:442-465`
  - Evidence: `launchHostCase` は PATH を `/bin` とし、spawn を成功フラグで代替する。既存 CLI の選択も、無い場合の tsrepl・メモリ・スキルの利用も観察しない。独立した検出下限・供給テストと実装の分離は確認できたが、自己更新の未導入時起動 1 件と integration の起動 2 件について期待結果全体の証拠にはならない。
  - Fix target: Implementation
  - Recommendation: 取得失敗後の HOME を使って拡張を fake host に登録し、PATH 上の有効 CLI の有無による供給差と他機能の登録維持を確認する（規則 2）。

- **[W-3] 静的な非依存シナリオの検査範囲が限定されている**
  - Location: `openspec/changes/bundle-latest-openspec/specs/binary-distribution/spec.md:48-54`、`packages/spirits/bin/bootstrap.ts:12-36`、`scripts/install.sh:269`
  - Evidence: 実装に後段機能・登録一覧参照は無い。ARCH-SPIRITS-LAYER の import 検査だけではシェルのコマンド参照や JS 内の登録済みツール名の直接参照までは判定しない。2 シナリオとも今回はソースで確認した。
  - Fix target: Implementation
  - Recommendation: 既存の起動役契約検査で JS エントリと installer の禁止参照も対象にする（規則 2）。

- **[W-4] 設計解説が自己更新の判定対象を配置済み起動役としている**
  - Location: `docs/spirits-design.md:148`
  - Evidence: 「その標識が配置済み起動役の help に出るときの限り」を installer と自己更新に共用している。置換直後には実行中の旧版と配置済みの新版は異なる。D1、README.md:118 と smoke の初回 0 要求は実行中の版が基準。
  - Fix target: Documents only
  - Recommendation: installer は配置済み、自己更新は実行中の起動役の対応有無で決まると書き分ける（規則 2）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 適格な release が 2 ページ目以降だけにある場合** (reference: WARNING / reason: Rare composition)
  - Location: `packages/spirits/src/update/release.ts:24-25,171-185`
  - Reason: 最新 100 件すべてが非対象で、さらに古いページに適格な版がある構成。今回の公式一覧の先頭 5 件には既に対象版があり、通常利用や記載シナリオではこの構成を必要としない。必要になった時点で適格な先頭が見つかるまで次ページを読むことを別途扱う（規則 5）。

### Unverified Items
None

### Intent Comparison
no intent.md

基準は proposal の Why / What Changes。`git merge-base HEAD main` と HEAD は一致し、追跡差分 17 ファイルと対象変更の未追跡資料を確認した。`release.ts`、定数、`run.ts`、`managed-pi/release-assets.ts` は D2・D5 の共通化、`download.ts` と `openspec-artifact.ts` は D3・D4、起動役と installer は D1・D4。3 つの TS テスト、installer と移行 smoke は 1.1・1.2・2.1・2.2、README と設計文書は 1.3・2.4。main の Purpose は 2.3 の指定どおりで `openspec show openspec-integration --type spec --json --no-scenarios` の overview に反映済み。delta に Purpose はない。旧同意の検査削除は BREAKING と対応し、skip・only・規約緩和なし。

シナリオ内訳（挙動／実質検査／総数）:
- binary-distribution 22/21/25。手動配置・help・PATH・未知語拒否、旧版スキップ・非対話・置換・失敗継続・再導入なし、年齢境界・メジャー・読めない日付・0 候補、LF/CRLF・展開リンク拒否を確認。挙動の例外は C-1 の 2 件と C-2 の実行不可 1 件。検査不足は C-4、W-1、W-3 の計 4 件。通常入力を実質検査するものは境界の漏れがあっても検査数に含めた。
- self-update 7/7/8。実更新、同版・新しい版の no-op、本体・managed 失敗前の抑止、通常起動、取得失敗後の保持と終了コードを確認。C-2 の既存ファイル保護と W-2 の検査が例外。C-3 は既存の横断要件。旧版は公開 `spirits-v0.9.14/spirits-linux-x64.sha256` と手元の SHA256 `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4`、`--version` を照合。既存 dist を使った smoke は初回 0 要求・内容不変、再更新で fixture 版へ置換、Pi 1.10.0・Bun 1.5.0 の起動成功。
- openspec-integration 3/1/3。既存の検出・供給と他機能登録を分離し、`routing/phase.ts:404-416` は展開対象にない starter で開始しない。`routing-phase.test.ts:84` と照合。起動の 2 件は W-2。テレメトリ、検出下限、init 同意の変更なし。

### Comparison with verify1
パスの引き渡しがないため省略。対象ディレクトリの verify 系ファイルは根拠に使用していない。

### Next Steps
FAIL: archive 不可。以下だけを apply で修正し、このレポートを指定して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change bundle-latest-openspec
深い検証の指摘のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加をしない。intent.md を変更しない。

## Fix implementation
- [C-1] `packages/spirits/src/update/download.ts:56`: 空白でファイル名を切り詰めず、sha256sum の区切り・任意のバイナリ印の後の名前全体で対象を判定する。別名は飛ばし、対象なしなら archive 要求前に失敗させる（規則 1）。
- [C-2] `packages/spirits/src/update/openspec-artifact.ts:91`: lstat で通常ファイルと確認後、access と fsConstants.X_OK で利用者の実行可否を確認し、失敗なら自動取得しない。未配置と手動の扱いは維持する（規則 2）。
- [C-3] `packages/spirits/bin/bootstrap.ts:192`: 自己更新の自動取得に timeoutMs: resolveIdleTimeoutMs(options.env) を渡し、失敗は警告のみに保つ（規則 2）。
- [C-4] `packages/spirits/test/openspec-artifact.test.ts:343`: 1.2 の既存 CLI 保持検査を補う。実行可能な既存 CLI を用意し、staging 作成後に取得 fixture から非 root 所有の配置先親だけを書込不可にして実 rename を失敗させ、失敗理由・既存内容を確認し finally で権限を戻す（規則 2）。
## Fix documents
- [W-4] `docs/spirits-design.md:148`: installer は配置済み、自己更新は実行中の起動役の対応有無を基準とすると書き分ける（規則 2）。
## Not Fixing
- Next candidates: W-1, W-2, W-3, X-1
## When done
- `openspec validate bundle-latest-openspec --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test install tmux-verify`、`sh scripts/self-update-smoke.sh <公開0.9.14> <修正版起動役> <版>` を実行し、各項目の変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~