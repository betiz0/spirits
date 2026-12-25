# Tasks

## 1. 定数と harness の書き込み

- [x] 1.1 `packages/spirits/src/constants.ts` の `REVIEW_HTML_FILE_NAME` の近くに `reviewN.md` の名前を表す定数 (`review` の前缀と `.md` の拡張子、または `^review(\d+)\.md$` の正規表現) を追加する。採番 (名前のパターンと最大値 + 1) は `verify/report-name.ts` と同じ責務だが、`ARCH-SPIRITS-LAYER` が `harness` と `verify` の相互依存を許していないため、1 回の採番のために共通層を新設せず harness 側に局所実装する (design D2)。検証: `bun run check` が exit 0。
- [x] 1.2 `packages/spirits/src/harness/review/html.ts` の `writeReviewPage` で、対象 change のディレクトリの `review(\d+).md` の最大値 + 1 の `reviewN.md` に最終回答を書き、次に `review.html` を書く。`reviewN.md` の作成は `shared/regular-file.ts` の排他的作成 (`createRegularFileExclusive`) を使う (design D2)。`reviewN.md` の書き込み失敗は run を失敗させず通知も出さず、その後の `review.html` の処理を継続する。検証: 1.3 のテスト。
- [x] 1.3 `packages/spirits/test/harness-review-html.test.ts` に、`review1.md` から始まる連番、`review1.md` と `review3.md` があれば `review4.md` になること、既存の `reviewN.md` を書き換えないこと、`review.html` を上書きすること、`reviewN.md` がシンボリックリンクなら書かないケースを追加する。あわせて次を追加する (R-7)。
  - 正常時に `reviewN.md` の本文がその run の最終回答と一致し、`review.html` の通知が 1 回だけであること。
  - 既存の run 境界 (settle 前、中断、エラー、settle abort)、対象不成立 (名前なし、`--store`、CLI 解決不能)、非対話 (rpc / print / json) の各ケースに、`reviewN.md` が増えないことを加える。
  - `reviewN.md` の書き込みに失敗しても (対象ディレクトリが書けない、`reviewN.md` が既存のシンボリックリンク) `review.html` の処理が継続し、run が成功して通知が増えないこと。Markdown 固有の失敗を再現できる条件を作ること。
  - Markdown 固有の保存失敗 (R-7): 書き込み可能な既存の `review.html` を用意したうえで、対象 change ディレクトリへの新規ファイル作成だけを拒否する条件に限定する (例: ディレクトリを書き込み不可にする。`review.html` は既存ファイルへの in-place 上書きなので、既存で書き込み可能な `review.html` があればディレクトリの書き込み不可でも更新できる)。その条件で `reviewN.md` が増えないまま `review.html` が新しい内容で上書きされ、通知が 1 回で run が成功することを同時に確認する。`reviewN.md` の名前に既存のシンボリックリンクを置くことは再現条件に含めない (連番スキャンで最大番号が進むため、Markdown 固有の失敗を再現できない)。シンボリックリンクの保護は上の専用ケース (書き込み先がシンボリックリンクなら書かない、rule 4) として別のテストで残す。
  検証: `cd packages/spirits && bun test test/harness-review-html.test.ts`。

## 2. harness の引数解析

- [x] 2.1 `packages/spirits/src/harness/review/html.ts` の対象一致で、`@file` と instruction が続く入力では `review.html` と `reviewN.md` を書き、`--store` が付いた入力では従来どおり書かないようにする。検証: 2.2 のテスト。
- [x] 2.2 `packages/spirits/test/harness-review-html.test.ts` に、`@openspec/changes/<name>/review1.md 指摘解消の確認` が続く入力で `review.html` と `reviewN.md` の両方を書き、`--store other-repo` が付く入力では両方を書かないケースを追加する。あわせて、この入力群で `reviewN.md` の通知が増えないことを確認する (R-7)。検証: `cd packages/spirits && bun test test/harness-review-html.test.ts`。
- [x] 2.3 `docs/spirits-design.md` の「レビュー結果 HTML」の既存記述 (第 1 引数の後ろにほかの引数が続く入力では書かない、の条件) を、`@file` と instruction では書く・`--store` では書かない、に更新する。あわせて `test/harness-review-html.test.ts` の `an input whose name is followed by another argument writes nothing and says so once` のように旧条件を指すテスト名を `--store` を指す名前に更新する (R-9)。検証: `bun run check` と `cd packages/spirits && bun test test/harness-review-html.test.ts`。

## 3. 同梱 skill の本文

- [x] 3.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` に次を追加する。
  - 引数 `<change> @<file> <instruction>` の解析と前回ファイルの読み: change dir 内の読み取り可能な通常ファイルに限定する。展開済み本文も、入力から元のパスを特定し対象 change 内の通常ファイルだと確認できた場合だけ受理し、確認不能・読取不能は前回結果なしとする (design D5)。
  - 前回ファイルの有無による Phase 1 / Phase 2 の切替と、Phase 2 の変更成果物の選び方: 前回 `reviewN.md` より新しい計画成果物を対象とし、時刻精度不足・比較不能なら全計画成果物にする。Phase 1 の全面審査 (A1〜F6 と「every file under the change」) には適用しない (design D9)。
  - 前回指摘と確認結果: 前回の全 R-n を ID・1 行の要約・`解消` / `一部解消` / `未解消` で `## Previous Findings` に載せる。`一部解消` / `未解消` は同じ ID で `## Findings` にも載せ、重大度・Ruling (`- Ruling:`)・修正方向・必要な Q を前回の値のまま維持する (design D7・D8、intent Anchor 5)。
  - `## Previous Findings` 節 (表) の出力。
  検証: 本文に規定があり、`cd packages/spirits && bun test test/bundled-skills.test.ts` が通ること (モデルへの指示で実現する部分に実機観測は必須としない)。
- [x] 3.2 `packages/spirits/test/bundled-skills.test.ts` が SKILL.md の中身を固定している場合は、3.1 の追記に合わせて更新する。検証: `cd packages/spirits && bun test test/bundled-skills.test.ts`。

## 4. 検証

- [x] 4.1 `bun run check`、`cd packages/spirits && bun test`、`bash scripts/test-clean-env.sh` がすべて exit 0 になることを確認する。検証: 各コマンドの exit code。
- [x] 4.2 `openspec validate add-numbered-review-reports --strict` が exit 0 になることを確認する。検証: `openspec validate add-numbered-review-reports --strict` の exit code。

## Workflow follow-up

- レビュー (`sprt-opsx-review-change`) と深い検証 (`sprt-opsx-verify-deep`) を通してから archive する。
- archive 後に `openspec/specs/opsx-review-report/spec.md` が生成されることを確認する。