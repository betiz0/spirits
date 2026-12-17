# Tasks

## 1. 保管コア (shared/failure-patterns.ts)

- [x] 1.1 `constants.ts` にプロジェクト全体の定数を追加する: 保管ファイル名 `FAIL_PATTERNS_FILE_NAME`、レポートの節見出し (`### 失敗の型`)、供給節名 `spirits_failure_patterns` とステップ節の見出し、塊の固定分用の英語ブロック見出し `Failure patterns` と英語の注意文 3 文 (既存要件「指示文と出力の言語」に従う)、記録失敗の知らせ文 (対話/stderr の 2 形)。項目区切り `" | "`、保管 5 項目・レポート 4 項目、日付 10 と回数 5 の上限は Decision 7 のとおり shared/failure-patterns.ts の file-local とし constants.ts には置かない。`test/constants-verify-report.test.ts` と同じ方針の新ケースで、見出しがレポート template の他見出しと衝突しないことを確かめる
- [x] 1.2 `packages/spirits/src/shared/failure-patterns.ts` を作る: 保管の 5 項目行とレポートの 4 項目行の解析 (壊れた行は読み捨て)、レポート行から 5 項目行への展開 (固定済みの対象 change 名と保存日を補う)、同一行マージ (同一名は change 集合と日付だけ更新、他行不順不変)、工程フィルタ → 日付新しい順 10 → 回数 (change 名数) 多い順最大 5 の選択、供給節と名前一覧の組み立て (3 つの注意込み)。読み取りは `readRegularTextFile` を呼び出し側が渡した既存 CLI 解決のプロジェクトルート基準の場所で行い、不在は空。実ファイルの既定 3 行の確認はここに入れない (5.2 のタスク)。新 test `shared-failure-patterns.test.ts` で spec failure-patterns の各 Scenario (壊れ行・不在・新名追加の 4→5 項目展開・同名列 change/日付のみ・同じ change で回数不変・11 件と別工程の高回数行を含む選定の境界) を通す
- [x] 1.3 記録ゲートの読み取りと同じ test で通す: `- モード:` は冒頭の値だけを読み、`### 失敗の型` はフェンス外の実節 (`shared/markdown-sections.ts` の fence-aware 走査) からだけ行を取り出す。模板引用 (フェンス内の `### 失敗の型` 見出しとその行) を含むレポート、同名見出し・該当行の引用だけを含むレポート、`### verify1 との突き合わせ` などの他節、節が無いレポート、「なし」のみのレポート、通常モード (`- モード:` が再検証でない・読めない) のレポートでは何も記録しないことをケース化する

## 2. ステップへの供給

- [x] 2.1 `packages/spirits/src/harness/openspec/failure-patterns.ts` を作る (新規ディレクトリは作らない): `before_agent_start` で step 名が opsx-propose / sprt-opsx-review-change なら 1.2 で選んだ型 (名前+避け方+3 注意) を `sections["spirits_failure_patterns"]` に、opsx-apply は塊の briefing (オーケストレーション state) の無い run だけ同じ独立節を入れ、state のある run は固定分が供給하므로独立節を入れない (供給は各入口 1 回)。sprt-opsx-verify-deep には工程・件数で絞らない有効な行すべての名前一覧を入れ、0 件・ファイル不在では何も入れない。handler は throw しない。新 test `harness-failure-patterns-prompt.test.ts` (fake host の systemPromptOptions) で 4 ステップの節と、opsx-apply でオーケストレーション state が有効な run に独立節が出ないこと、他ステップ (opsx-verify, opsx-archive) とステップ外の無を確かめる
- [x] 2.2 `commands/apply-prompt.ts` の固定分に失敗の型ブロックを Project context の後ろ・intent.md の前へ入れる: shared (1.2) の選択関数を直接呼び、配線が渡すのは解決済みのプロジェクトルートだけ (`verify/change-root.ts` の既存 OpenSpec CLI 解決からプロジェクトルートを併せて読むように拡張する)。ブロックは英語見出し `Failure patterns`・英語の注意 3 文・保管の名前と避け方は原文のまま。0 件・保管が読めないでは入れず他の分はそのまま。既存 `test/spirits-apply-prompt.test.ts` に型あり (context の次に来る) / 型なし (現状どおり) / state と step ゲートの両方が有効な run で供給が各入口 1 回 (固定分のみ・独立節なし) のケースを足して通す

## 3. 記録フック (verify/register.ts)

- [x] 3.1 SaveWindow に成功した保存の本文の保持 (`pendingRecords`: tool save の `onSaved` と `writeDeepReport` の `written`、fallback が受けた分を含む) を持ち、run の完了境界 (`agent_settled` で中断なし・outcome settled) で対象が pinned・`pin.storeId() === undefined`・`- モード:` が再検証を確認してから、保持した各本文から shared のマージを 1 度ずつ呼ぶ。保存直後に中断した run、error の run、`--store` を実際に指定した run はどの経路でも呼ばない。中断 run のあと続く正常な run は各自の保持で記録する。レポート保存自体のタイミング (agent_end の書き込みと既存の autoSaved / modelSaved / pendingDisplay) は変えないことを既存 `test/verify-report-save.test.ts`・`test/verify-report-register.test.ts` の通過で確かめる。同じ fake 環境方針の新 test で、両保存経路 → 行追加/日付更新/同じ change で回数不変、不変ケース 3 種 (節なし・「なし」・通常モード) を通す
- [x] 3.2 記録失敗の 1 行の知らせを mode 分岐 (`ctx.ui.notify` / stderr) で追加し、保管の場所が既にあるが通常ファイルとして開けないケース (ディレクトリ・リンク) で新規作成も上書きもしないこと、レポートは保管更新が無いときと同じ場所に保存され run が失敗しないことを新ケースで確かめる。nudge の挙動が変わらないことを既存 verify test の通過で確かめる

## 4. 同梱スキル sprt-opsx-verify-deep

- [x] 4.1 `src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` の「出力形式」に `### 失敗の型` (配置は `### verify1 との突き合わせ` の後ろ、`### 次の手順` の前) を追加し、「## 再検証モード」に節の規則 (前回 CRITICAL で正しかったものだけ / 誤りと固有ものは載せない / 1 行は型の名前・工程・避け方・前回レポート ID の 4 項目を ` | ` 区切りで書き、change 名一覧と日付は書かない / 既にある型名をそのまま使い、当たる型が無いときだけ新規命名 / なしも書く) を 1 段落足す。通常モードでは出さないことを明記。`bundled-skills.test.ts` の template ケースを通す
- [x] 4.2 run に名前一覧が渡される場合、節の命名 (既にある型の名前の再利用と、当たる型が無いときの新規命名) にだけ使い指摘・判定の根拠にしない旨を同じ段落に書く (spec sprt-opsx-verify-deep / 再検証モードの失敗の型の節と対応させる)。検証は SKILL.md 本文の該当段落の照合とし、新たなモデル実行テストは作らない

## 5. データと文書

- [x] 5.1 このリポジトリの `openspec/failure-patterns.md` を作る: 先頭に `# 失敗の型`、依頼で決まった 3 行を決まった形で入れる
- [x] 5.2 実リポジトリの `openspec/failure-patterns.md` を 1.2 の解析で読んだ新ケース (`shared-failure-patterns.test.ts` の別 case) を通す: 既定の 3 型すべてが名前・工程・避け方・change 名一覧 (回数)・日付が揃って読める (旧 1.2 から移設)
- [x] 5.3 `docs/spirits-design.md` の深い検証・同梱スキル・プロンプト節の記述に失敗の型 (保管ファイル、記録点、供給先 4 ステップ+/spirits-apply 固定分) を追記し、README.ja.md / README.md / README.zh.md / README.de-CH.md の該当記述 (sprt-opsx-verify-deep のレポート構成と step 中の節) を実態へ合わせる。検証はこれらの文書の該当箇所の記述が実装と一致する事の照合

## 6. 統合検査

- [x] 6.1 architecture baselines を再記録し (`packages/spirits/test/architecture-conventions.test.ts` の方針)、新規ファイル (`shared/failure-patterns.ts`、`harness/openspec/failure-patterns.ts`) が層規則を通ることを `bun run check` の全出力で確かめる
- [x] 6.2 `bash scripts/test-clean-env.sh check test` が通り (他の作業を止めて単独実行)、`openspec validate add-failure-patterns --strict` が exit 0 であることを確かめる
