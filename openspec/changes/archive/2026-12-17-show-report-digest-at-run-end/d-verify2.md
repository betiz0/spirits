## Deep Verification Report: show-report-digest-at-run-end（再検証）

- 検証対象: `66c599387367ab292d2e185c3818b6cdd3fc0124..66c599387367ab292d2e185c3818b6cdd3fc0124`（未コミット変更あり。前回レポート d-verify1 と同一 HEAD で、以後の差分 = 块 7 の追改と成果物の revise）
- テストコマンド: `bash scripts/test-clean-env.sh`（check / test / install / tmux-verify）
- strict 検証: `openspec validate show-report-digest-at-run-end --strict`（成功。`Change 'show-report-digest-at-run-end' is valid`）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし。検査 `architecture-conventions.test.ts` も無変更）
- verify1 レポート: 本次は d-verify1 との対照が主なので開いていない
- モード: 再検証（前回レポート: `openspec/changes/show-report-digest-at-run-end/d-verify1.md`）

### 判定
FAIL — d-verify1 の CRITICAL 5 件と S-1 はすべて解消した。ただしその C-2 の代替が実データで別の破綻を起こす。CRITICAL 1 件。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | bun 2328 pass / 0 fail（d-verify1 比 +5: code span、入れ子 bullet、path、CRLF、ID のみの Major）、install 132 / 0、tmux-verify 185 / 0。全スイート exit 0 |
| 規約検査 | `real repo: no violations` / `cycles and duplication match the registry`（循環 0・重複基数 0）が pass（上のテストに含まれる） |
| 未検証 | なし |
| 要件 | 意図どおり 5 / 全 6（深い検証の run 終端ブロックは要点を描く: 下の C-1 で一部不一致） |
| シナリオ | 挙動を確認 39 / 全 40（C-1 の形だけ不一致）、テストが実質的 35 / 全 40（X-3 の範囲は部分表明のまま） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 1 件（`docs/decisions/m5-gate.md`: 別作業の未追跡 ADR。今回も不変） |
| 継ぎ目 | 新規なし（d-verify1 の N-1〜N-6 のまま。Decision あり 21 / なし 0、対価未実現 0） |
| 重複 | 新たな重複なし。既存の X-1・X-2 は不変 |
| タスク | 完了 22 / 全 22（块 7 の 4 件は checked。ただし下記の C-1 を含む） |

### 前回指摘の解消状況（d-verify1）
- **C-1 判断が要る SPEC が digest から消える** — 解消。`verify/digest.ts:69,72` の item 行は行頭限定（入れ子 bullet が entry を割らない）、`:111` の `判断:` 照合は `[*_]` を除いた値。プローブで `判断: **利用者の判断が要る**` と入れ子リンク入りの entry が丸ごと quoted されることを確認。テスト `test/verify-report-digest.test.ts:161`。
- **C-2 要約が最初の `*` で打ち切られる** — 動機どおりの code span 側は解消（`:144` のケース、`- **[C-1] \`path/*\` は対象外。**` → `- C-1 \`path/*\` は対象外。`）。ただし代替として入った `lastIndexOf(BOLD)` が別の形で行儀を伸ばす → 新規 CRITICAL C-1（下記）。
- **C-3 見出しの path が無害化されない** — 解消。`verify/transcript.ts:168` で `escapeTerminalControlChars(path)` を 1 回だけ適用し、折り畳みと展開の両見出しが同じ `title` を使う。テスト `test/verify-report-transcript.test.ts:656`、プローブで `/work/a\x1b[31md…` が両方の状態で無害化されることを確認。
- **C-4 CRLF のレポートで `\x0d` が出る** — 解消。`:174` のとおり折り畳みの要点本文は `digest.replace(/\r\n/gu, "\n")` の後に無害化する。テスト `:676`（`\x0d` なし、`paste line` が見える、展開時は従来どおりの別描画）。
- **C-5 MODIFIED 要求から一般義務の 2 文が落ちている** — 解消。差分 spec `:6` へ「保存成功時のツール結果は保存済み本文と保存先パスを運ぶ。(SHALL)」と「本文をすでに画面へ出している run では別ブロックを描画してはならない。(MUST NOT)」が復元され、本仕様の同文と揃う。
- **S-1 統合行と ID のみの行の矛盾** — 解消。「レビュー要点の内容と順序」は ID のみの規則を `統合しない要点では` に限定し、「2500 文字予算」は「問題」を持たないものを含み Major と Minor と分かる指摘すべてを統合対象とする（`specs/opsx-review-digest/spec.md:43,61`）。実装 `harness/review/digest.ts:75` は重大度だけで `mergeable` を決める。プローブで `- Major・Minor: 29 件 (…)` に R-2 が入り個別行が消えることを確認。テスト `test/harness-review-digest.test.ts:200`。
- **W-3 import の向き** — 解消（`proposal.md:31` と `tasks.md:5,30` が `html.ts` → `review/digest.ts` の一方向という表現）。
- **W-4 README と SKILL の劣化規則** — 解消（README 4 版に深い検証の「節が読めない本文は全文」とレビューの「総評と指摘の節があるときだけ」、`sprt-opsx-verify-deep/SKILL.md` に判定の節と指摘の節が無ければ要点を作らない旨、`metadata.version` 1.17 と `test/bundled-skills.test.ts:532` の版ピン）。
- **W-1 / W-2（重複）** — 未解消。`verify/digest.ts:134` と `harness/review/digest.ts:94` の `quoted()`、`harness/review/digest.ts:70` と `shared/markdown-sections.ts:304` の重大度の切り出しはそのまま。d-verify1 で「直さないもの」。
- **W-5（テストの部分的表明）** — 未解消。块 7 の新テストは別のケースを測り、d-verify1 が挙げた範囲（読み戻し出所、生成時点の展開状態、モード出力の不変、節欠落時の HTML 経路の継続）は覆っていない。
- **W-6（別作業の未追跡 ADR）** — 不変（`docs/decisions/m5-gate.md`）。本変更の範囲外。

### 継ぎ目一覧
新規なし。d-verify1 の N-1〜N-6（共有走査、公開のデータ型、verify / review の要点モジュール、保存層の型、レビュー要点の entry 型と renderer）がそのまま対価まで決まっている。

### 指摘

#### CRITICAL
- **[C-1] 要約が entry 自身の太字の閉じで止まらず、行の後半の別の強調まで呑む**
  - 場所: `packages/spirits/src/verify/digest.ts:96`（`const closedAt = line.line.lastIndexOf(BOLD);`）
  - 根拠: 見出しの後に別の `**` 対が現れる item 行で、要約がその最後のマーカーまで延びる。フェンス外の severity 群と未検証の item 行を `openspec/changes` 直下と archive の検証レポート 109 本で数えると 400 行のうち 36 行が該当し、5 本のレポートで digest の中身が変わる。うち 2 本は水増しが原因で 2500 文字予算を超え、WARNING の個別行が統合行へ潰れる: `archive/2026-12-06-add-project-role-settings/d-verify1.md` は現行規則で base 2411 文字かつ `- WARNING: 3 件 (W-1, W-2, W-3)`、entry 自身の閉じで切る規則なら base 606 文字で統合は起きない（item 見出し 12 本の要約は 3201 文字から 331 文字になる）。`archive/2026-12-05-add-change-name-completion/d-verify2.md` も同じ理由で 2076 文字（統合あり）から 599 文字。統合に至らない 3 本でも要約は 120 文字超で、途中に浮いた `**` を残す。`archive/2026-12-03-narrow-review-findings-to-scope/d-verify1.md` の最長の item 行は 352 文字。spec「CRITICAL・SPEC・WARNING・未検証の 1 件 1 行（ID と見出し文）」と、块 7 task 7.1「見出し内のコード span や別の強調の `*` を終端にしない」が求める形に、実データに対する実装が届いていない。
  - 満たされていない条件: 要約は entry 自身の太字の閉じで止まり、その後に続く別の強調や本文を含まないこと。
  - 修正先: 実装
  - 推奨: `closedAt` を `line.line.indexOf(BOLD, openedAt)` に替える（閉じる `**` が無ければ従来どおり ID のみの行）。code span 内の単独 `*` は `**` でないので C-2 の動機はそのまま保たれ、実データ 109 本の走査でこの規則によって要約を失う item は 0 行、fixture の d-verify1 の digest も同じ。あわせて同じ行の後半に別の強調対を持つ entry（例 `- **[S-1] 旧表記が残る。** \`x\` は本文と逆。**推奨:** 揃える。` → `- S-1 旧表記が残る。`）を `test/verify-report-digest.test.ts` に 1 本足す。規則 1・4。

#### SPEC
なし。

### 判定に数えない指摘
- **[X-1] `quoted()` の重複**（参考: WARNING / 置き理由: 次の候補）— `verify/digest.ts:134` と `harness/review/digest.ts:94`。d-verify1 W-1 から不変。
- **[X-2] 重大度の切り出しの重複**（参考: WARNING / 置き理由: 次の候補）— `harness/review/digest.ts:70` と `shared/markdown-sections.ts:304`。d-verify1 W-2 から不変。
- **[X-3] 一部シナリオのテスト表明が部分的**（参考: WARNING / 置き理由: 次の候補）— d-verify1 W-5 の範囲（読み戻し出所、生成時点の展開状態、モード出力の不変、節欠落時の HTML 経路の継続）は块 7 の新テストでも覆われていない。
- **[X-4] 別作業の未追跡 ADR**（参考: WARNING / 置き理由: 次の候補）— `docs/decisions/m5-gate.md`。本変更の範囲外。

### 未検証の項目
なし。B-0 と B-1 は今回の run で実演済み（隔離 HOME の clean-env 全 4 スイート exit 0、アーキテクチャ検査の real repo の系を含む）。

### 意図からの照合
`intent.md` の「決めたこと」は 4 項目で 28 行、上限内。块 7 の追改は Anchor「1 件 1 行」と「判断が要る SPEC を省略しない」、および劣化時の規則に辿れる。C-1 はその 1 件 1 行から外れる: 実データのレポートで要約が水増しされ、それを原因に WARNING の個別行が統合行へ消えるので、folded の表示が要点を示すという目的も損なう。「やらないこと」（設定・コマンド・新しい層を作らない、保存の規則不変、レビュー HTML の規則不変）は本次も守られている。tasks は块 7 まで 22/22 checked で、code との対応は C-1 を除いて一致。

### verify1 との突き合わせ
d-verify1（`openspec/changes/show-report-digest-at-run-end/d-verify1.md`）との対照のみ。CRITICAL 5 件と S-1・W-3・W-4 は解消、W-1・W-2・W-5・W-6 は不変。d-verify1 が C-2 に与えた指示の代替が新しい CRITICAL を生んだので、前段の指摘への対応として増えた規則は別の形の実データで測る必要があった（块 7 の新テストは `**` 対を 1 つだけ持つ fixture で、行の後半に別の強調がある形を含めない）。

### 次の手順
C-1（1 件）だけ apply で直し、`openspec validate show-report-digest-at-run-end --strict` と `bash scripts/test-clean-env.sh` を通ったうえで、本レポート（d-verify2.md）を前回レポートとして再検証モードで続く。

### 修正指示

~~~text
/skill:openspec-apply-change show-report-digest-at-run-end
深い検証 d-verify2 の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 実装を直す
- [C-1] `packages/spirits/src/verify/digest.ts:96`: item 見出しの要約を `lastIndexOf(BOLD)` ではなく entry 自身の閉じ `indexOf(BOLD, openedAt)` で切る。閉じる `**` が無ければ従来どおり ID のみの行。同じ行の後半に別の強調対を持つ entry で本文が呑れないことを測るケースを `packages/spirits/test/verify-report-digest.test.ts` に 1 本追加（例: `- **[S-1] 旧表記が残る。** \`x\` は本文と逆。**推奨:** 揃える。` → `- S-1 旧表記が残る。`）。code span 内の単独 `*` を終端にしない既存ケースはそのまま通る。

## 完了したら
- `openspec validate show-report-digest-at-run-end --strict` と隔離 HOME で `bash scripts/test-clean-env.sh` を実行し、変えたファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。

## 直さないもの
- 次の候補: X-1、X-2、X-3、X-4。
~~~
