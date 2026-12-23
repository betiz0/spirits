## Deep Verification Report: run-host-commands-through-launcher

- Verification target: b38d4389d9e483c424746374675c11ccb56bc4e1..b38d4389d9e483c424746374675c11ccb56bc4e1 (uncommitted changes: yes)
- Test command: 隔離 HOME で `bash scripts/test-clean-env.sh check test`（`bun run check`、`cd packages/spirits && bun test`）
- strict validation: `openspec validate run-host-commands-through-launcher --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/run-host-commands-through-launcher/verify1.md`
- Mode: normal

### Verdict
FAIL

実装は host の失敗も正しく返す。ところが 2 つの delta は `install` で非ゼロ終了が起きないとも読める。実装を変えず、この矛盾を解消してから archive する。CRITICAL 0、SPEC 1（decided）、WARNING 3。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2619 / failure 0（169 ファイル、11715 assertions、check も exit 0） |
| convention check | success 9 / failure 0（規約 ID 単位） |
| unverified | None |
| requirements | as intended 4 / of 4 |
| scenarios | behaviour confirmed 32 / of 32, tests substantive 30 / of 32（下記の文書照合・手動確認を含む。S-1 は意図に対する確認） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 0 (with Decision 0 / without 0), price unrealized 0 |
| duplication | new duplication 0 |
| tasks | completed 11 / of 11 |

### Seams
None

D1・D2 は既存の host plan と既存 options の拡張であり、選択肢は未指定と false の両方が使われる。新しい起動経路、公開型、依存方向、登録先、外部依存、host 改変はない。`bin/startup.ts:51–54` の既存の残余引数転送で十分だった。テスト用の `spawnHostCommand` は期待値を組み立てるだけで製品経路ではない。語表は `src/managed-pi/host.ts:169`、判定は `bin/bootstrap.ts:147` の一か所。help の列挙は従来からある表示で、第二の分類器ではない。

`packages/spirits/test/architecture-conventions.test.ts:25–46` を含む全 suite で、SHALL（must 相当）の ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER（所属と依存方向）、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE（公開境界と解決）、ARCH-CYCLE、ARCH-DUP（循環と重複基数）を検査した。基点の正本と現行は全文一致。許可表、除外、検査の緩和なし。

### Findings

#### CRITICAL
None

#### WARNING
- **[W-1] README が既定の登録先を全書き込みの制約として説明している**
  - Location: `README.md:61,181`、`README.de-CH.md:61,177`、`README.zh.md:61,175`、`README.ja.md:61,175`
  - Evidence: 英語の `Nothing is written outside the agent directory` と独中の同趣旨の断言は、既定経路のバックアップ先だけでも成立しない（`packages/spirits/src/managed-pi/default-route.ts:143–145,200–207`）。さらに信頼済みプロジェクトで `spirits install --local ./ext` とすると、host は agent dir の指定とは別にプロジェクト設定を選ぶ（固定 Pi の `dist/package-manager-cli.js:971–1007`、`dist/core/package-manager.js:668–695`）。4 言語とも同じ段落の「常に bundle が先」も直後の例外と食い違う。
  - Fix target: Documents only
  - Recommendation: 4 版の説明を「通常の `spirits install <source>` のグローバル登録先は明示指定がなければ `~/.spirits/agent`」に限定し、bundle が先という説明の主語を `spirits -- update ...` に絞る（規則 1）。
- **[W-2] bundle の位置と語表の削除漏れについて、手順書が host の動作を逆に説明している**
  - Location: `docs/spirits-default-launch.md:21`、`docs/spirits-host-upgrade.md:339`
  - Evidence: `list -e <bundle>` は prompt ではなく `Unknown option -e`。prompt は `-e <bundle> list` の方である（`packages/spirits/bin/bootstrap.ts:124–129`、固定 Pi の `dist/package-manager-cli.js:927–931`）。また新版 host が dispatch しなくなった語を記述子から消し忘れても、起動役は bundle を省くだけで、廃止済みのコマンドを実行させることはできない（`packages/spirits/src/managed-pi/launch.ts:228–236`）。
  - Fix target: Documents only
  - Recommendation: 前置は prompt、後置はオプションエラーと区別し、削除漏れの結果は「通常なら bundle を付ける入力を bundle なしで渡してしまう」と記す。過去の実測表は変えない（規則 2、D1・D3）。
- **[W-3] 追加拡張とホスト非内包の確認は、起動引数やビルド検査だけでは結果全体を断言できない**
  - Location: `openspec/changes/run-host-commands-through-launcher/specs/binary-distribution/spec.md:16–18,32–34`、`scripts/build-binaries.ts:176–188`、`packages/spirits/test/update-routing.test.ts:254–269`
  - Evidence: ビルドは外部指定と import 残存を検査するが、埋め込み済みソースの不在そのものの断言ではない。通常経路のテストは `-e` と bundle パスの存在を検査するが、`spirits -- -e <拡張パス>` 経由の両ツールの同時利用までは観測しない。互換ランナーの `scripts/managed-pi-compat/run.ts:810–821` は host を直接起動する。コード経路に誤りは見つからない。
  - Fix target: Implementation
  - Recommendation: 次に配布経路の既存検査を更新する際、生成時の入力一覧で host 非内包を確認し、追加拡張の既存観測で起動役を経た両ツールの登録を確認する。今回の実機確認や互換ランナーの項目は増やさない（規則 1）。

#### SPEC
- **[S-1] `install` の非ゼロ終了を禁止する記述と、host の終了コードを返す規定が両立しない**
  - Location: `openspec/changes/run-host-commands-through-launcher/specs/managed-pi/spec.md:23–26`、`openspec/changes/run-host-commands-through-launcher/specs/binary-distribution/spec.md:40–43`
  - Evidence: `WHEN` は成功する source に限定されていない。`spirits install ./存在しない拡張` では固定 Pi の `dist/core/package-manager.js:840–844` が例外を投げ、`dist/package-manager-cli.js:1171–1174` が exit 1 にする。`packages/spirits/src/managed-pi/launch.ts:78–86,237–245` → `default-route.ts:213–223` → `bin/startup.ts:51–54` → `bin/installed-spirits.ts:12–16` も 1 を返す。これは Anchor 4 に一致するが、「拒否メッセージと非ゼロ終了は起こらない」では host 自身の失敗まで排除する。binary 側も非ゼロの主体が曖昧。
  - Fix target: spec
  - Recommendation: 両 THEN の冒頭を「起動役はコマンド語を理由に起動を拒否しない」とし、後段の host 終了コード返却を成功・失敗共通の条件として残す。既存見出しと実装は変更しない（規則 1、Anchor 4）。
  - Ruling: decided

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: `intent.md` の 4 項目は空行・見出しを除き 30 行、上限 60 行以内。next candidate 0、out of scope 0。`main` との merge-base は HEAD。追跡済み 16 ファイルの差分と対象の未追跡成果物を確認し、verify1 は Phase C まで除外した。開始時と判定直前の fingerprint は `3e1e6e45d640984ffc9679abc2c4fc3092db0c200586d881529d8061230e3255` で一致。過去の suite ログによる代替なし。
- A1–A3、タスク 1.1–1.2: `packages/spirits/bin/bootstrap.ts:111–148,319–331` は予約語を先に処理し、第一引数が 7 語なら argv 全体を複製する。先頭 `--` は通常経路だけで一つ除去。`update-routing.test.ts:201–269` は実際の plan と spawn 直前の配列を検査し、7 語、空引数、`--continue`、`-- list`、`--agent-dir <dir> list`、途中の `--`、remove の exit 1 を区別する。置換したのは外部 spawn 等で、分類と配列生成ではない。`agent-dir-arg.ts:113–123` は途中の `--` で走査を止め、固定 Pi の `dist/extensions/mcp/cli.js:120–121,338–361` は残りを command と args に分け `mcp.json` に登録する。
- A4、D2・D5: `default-route.ts:163–223` の fork 拒否、一式準備、バックアップ、失敗時の停止、`environment.ts:91–96` の agent dir と旧変数除去は共通。`launch.ts:234` 以外に切替なし。cwd、stdio、子の終了コード、失敗時処理を維持。新たな並行処理、資源、再試行、データ移行なし。3.2 は `apply-summary.md` §3 に隔離 HOME での登録・一覧・削除・`.pi` 非作成の実施記録があり、依頼の 1 回制限に従い再実行していない。
- A5、D3・D4、1.3–1.4: `src/update/classify.ts`、`guards.ts`、`src/constants.ts`、`bin/bootstrap.ts` の旧拒否処理は削除され、指定した旧識別子の検索は 0 件。`host.ts`・`layout.ts` の変更は説明のみ。`update-routing.test.ts:179–196,271–297` が update の直接実行案内・区切り・help を検査。旧拒否 2 件の置換は依頼どおりで弱体化なし。
- managed-pi 12 件: 上記に加え `managed-pi-default-route.test.ts:111–166,284–310,403–461`、`managed-pi-bootstrap.test.ts:235–308,718–753` で session、継続・再開、予約語、既定・導入済み起動を照合。Pi 1.5.0 の両実測は `update-routing.test.ts:198–200` に残る。単一起動への例外追加は A2 と整合するために必要で、元の要件・シナリオの脱落なし。
- binary-distribution 10 件: `scripts/build-binaries.ts:176–210,589–595` の外部指定・区切り保護・終了コード、`bin/spirits.ts:11` と installed 入口、既存のツール登録と `managed-pi-bootstrap.test.ts:303–345` の OpenSpec 導入・透過を照合。W-3 の 2 件は動作経路のみを確認し、結果のテスト件数から除いた。
- host-upgrade 10 件、2.1–2.4: README 4 言語各 2 箇所、default-launch、design、host-upgrade の現在の案内を照合。手順書 §1–5 の順序・作業場所・依存導入・overlay・Bootstrap、§6–7c の前提・語表・実測、§9 の旧値検索と記録、§10 と失敗時の中止を文書の受入条件と突き合わせた。§7b の比較と増減記録は新方式で、実測表は差分なし。文書の検査であり host の版更新自体を再実行したものではない。

### Comparison with verify1
verify1 独自の指摘なし。11 タスク完了、D1–D5、テスト結果は一致。archive 可には同意しない。verify1 は成功時の install と失敗時の remove を別々に確認し、同じ install が失敗する場合を両 THEN に当てていない（S-1）。W-1・W-2 は既定値と例外、引数の前後、語表と host の能力を分けて照合すると判別できる。W-3 は関連検査の存在と結果そのものの断言を区別した。

### Next Steps
FAIL: 以下だけを apply で修正し、このレポートを渡して reverification を実施する。現状では archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change run-host-commands-through-launcher
深い検証の指摘のうち次だけを直す。列挙していない修正・リファクタ・テスト追加を行わない。intent.md は変更しない。

## Decisions
- [S-1] `openspec/changes/run-host-commands-through-launcher/specs/managed-pi/spec.md:25` と `openspec/changes/run-host-commands-through-launcher/specs/binary-distribution/spec.md:42`: 非ゼロ終了を一律に否定せず、THEN 冒頭を「起動役はコマンド語を理由に起動を拒否しない」とし、成功・失敗とも host の終了コードを返す後段を残す。既存見出しと実装は維持する（規則 1）。
## Fix documents
- [W-1] `README.md:61,181`、`README.de-CH.md:61,177`、`README.zh.md:61,175`、`README.ja.md:61,175`: 書き込み先の説明を通常の install のグローバル登録先の既定値に限り、bundle 先行の説明を `spirits -- update ...` に限定する（規則 1）。
- [W-2] `docs/spirits-default-launch.md:21` は bundle 前置時の prompt と後置時のオプションエラーを区別する。`docs/spirits-host-upgrade.md:339` は削除漏れで通常入力に bundle が付かなくなると直す。実測表は変更しない（規則 2）。
## Not Fixing
- Next candidates: W-3
## When done
- `openspec validate run-host-commands-through-launcher --strict` と隔離 HOME の `bash scripts/test-clean-env.sh check test` を実行し、指摘ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~