# Proposal

## Why

深い検証 (sprt-opsx-verify-deep) で、同じ種類の CRITICAL が別の change で繰り返し出ている (例: CRLF の行処理、画面に出す外部由来文字列の escape、利用者ファイルの実体確認)。同じ失敗を毎回あらためて指摘させ続ける代わりに、再検証で「指摘が正しかった」と確かめた型をプロジェクトに 1 ファイルで溜め、propose・実装前レビュー・apply のステップのシステムプロンプトへ渡して、繰り返しを減らす。

## What Changes

- 新しい capability `failure-patterns`: 保管ファイル (既存の OpenSpec CLI 解決が示すプロジェクトルートの `openspec/failure-patterns.md`。型 1 つ 1 行、name / 工程 / 避け方 1 文 / 出現 change 名 / 最後に出た日) と、レポートの 4 項目 (名前・工程・避け方・前回レポート ID) をこの 5 項目行へ展開する規則と、ステップへの供給 (propose・review・apply は名前と避け方まで、深い検証は工程・件数で絞らない名前だけの一览) を定める。供給側は読めない保管を空とする。記録側は不在だけを新規作成扱いとし、既在で開けない場所は書かず上書きしない。
- 同梱スキル sprt-opsx-verify-deep の再検証モードの出力模板に「### 失敗の型」の節を加える (前回の CRITICAL のうち再検証で正しかったものだけ。無ければ「なし」。1 行は名前・工程・避け方・前回レポート ID の 4 項目)。判定・重大度・指摘の範囲は変えない。
- 再検証レポートの保存 (ツール保存と自動保存の両方) はその run の成功分を保持だけし、run の境界で完了結果と中断なしが揃った時点で対象・store・モードを確認し、各レポートのフェンス外の実節から `openspec/failure-patterns.md` を 1 度ずつ更新する。保存直後に中断した run、通常モード、既定の verify、`--store` 指定では記録しない。
- `/spirits-apply` の塊の briefing 固定分へ型を 1 ブロック足す (`openspec/config.yaml` の context を入れる今の形と同じ扱い。見出しと注意文は英語、保管された名前と避け方は原文)。briefing の無い run (通常の opsx-apply) だけ独立節を受け、同じ run で二重に供給しない。opsx-propose・sprt-opsx-review-change と同じ仕組みで `before_agent_start` の節として渡す (intent 節と同一の仕組みの形)。
- **BREAKING**: 再検証レポートの保存が `openspec/failure-patterns.md` を更新する。sprt-opsx-verify-deep の読み取り専用が保つ「検証でレポート新規ファイル以外に新規作成・変更・削除が無い」保証が、製品による保管更新分だけ狭まる。例外はこの保管更新と、塊 briefing 固定分への当該ファイルの供給だけであり、既存の見出しとシナリオは保持する。
- このリポジトリの `openspec/failure-patterns.md` に、過去のレポートで確かめた 3 行 (CRLF の改行 / 画面に出す外部由来の文字列 / ファイルの実体の確認) を最初から入れる。
- 記録に失敗したら 1 行知らせるだけ。レポートの保存と判定には影響しない。設定項目・コマンド・新しい層・外部依存は増やさない。

## Capabilities

### New Capabilities
- `failure-patterns`: 失敗の型の保管ファイルの形式と更新規則 (追加・同一行の日付/change 名だけの変更・他行不変)、読み取り (壊れた行の扱い、供給側は不在・読めない保管を空、記録側は不在のみ新規作成で既在で開けないものは非破壊の失敗)、工程別の供給 (最後に出た日で 10 件、回数順で最大 5 件の名前+避け方、深い検証には工程・件数で絞らない名前のみ)、記録失敗の 1 行の知らせ。

### Modified Capabilities
- `sprt-opsx-verify-deep`: 現行要件「読み取り専用」を既存の見出しと全シナリオを保った MODIFIED とし、製品による保管更新だけを例外として足す (この 2 つ以外に例外を作らない — 保管更新と塊固定分への供給)。ADDED で再検証モードのレポートへ「### 失敗の型」の節を常備する (なしの場合もその旨。1 行は 4 項目)。判定・重大度・指摘の範囲と集計は変更しない。ステップへ名前の一覧が渡るとき、それは型の命名にだけ使う。
- `spirits-apply`: 現行要件「システムプロンプトの節としての本文供給」を既存の見出しと全シナリオを保った MODIFIED とし、固定分へプロジェクトの前提の後・intent.md の前に英語見出し `Failure patterns` の失敗の型ブロックを加える (説明文は英語、保管の名前と避け方は原文。0 件・読み取り失敗では入れない)。塊は固定分だけから型を受け、同じ run に独立節を足さない。既存の保存・要点表示・nudge の挙動は変えない (記録は failure-patterns の新要件として定める)。

## Impact

- コード: `packages/spirits/src/shared/failure-patterns.ts` (新: 保管 5 項目行とレポート 4 項目行の解析・展開・選択・マージ。項目区切りと項目数と上限はここへ file-local)、ステップ節登録を既存ディレクトリ `src/harness/openspec/` の `before_agent_start` Handler (intent prompt と同型。opsx-apply は briefing の無い run だけ独立節)、`verify/register.ts` (保存成功時の本文保持と run 完了境界での対象・store・モードゲートによる 1 度ずつの反映、失敗時 1 行の知らせ)、`commands/apply-prompt.ts` (shared の選択関数を直接呼び、固定分へ英語見出しのブロック。配線は解決済みプロジェクトルートだけ渡す)、`verify/change-root.ts` (既存 CLI 解決からプロジェクトルートも読む)、`constants.ts` (ファイル名・見出し群・塊用英語見出しと注意文・セクション名のプロジェクト全体定数)。
- 同梱スキル: `sprt-opsx-verify-deep/SKILL.md` の出力模板。配布 bundle と manifest に載る (バージョンディレクトリは次リリース分)。
- データ: このリポジトリに `openspec/failure-patterns.md` を追加 (既定 3 行)。
- ホストの公開面への依存: 新規なし。既存で使う `before_agent_start` の `event.systemPromptOptions.sections` と既存保存経路のみ。Pi のソースへの差分は 0 を維持。
- 固定値・配布物への影響: `constants.ts` に定数を追加。PINNED_PI と host.ts は変えない。テストの architecture baselines は新規ファイル分の再記録が必要。
