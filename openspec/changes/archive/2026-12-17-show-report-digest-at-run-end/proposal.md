# Proposal

## Why

深い検証 (`d-verify<N>.md`) と実装前レビューの run 終端の画面表示は全文をそのまま出す。2026-12-12-show-verify-report-at-run-end の follow-up が「実機確認で数百行のレポートの描画が画面運用上困ることが分かれば、表示上限を別の変更として起こす」と残したとおり、実測の `d-verify1.md` (add-openspec-bootstrap、181 行・CRITICAL 10・SPEC 8・WARNING 5) と review.html に載るレビュー結果 (指摘 18 件・Q 1 件) は会話を押しやる。run の終わりに人間が読む部分を 2500 文字以下の要点へ替え、全文はファイル (検証) と最終回答 (レビュー) のまま残す。

## What Changes

- **BREAKING** 深い検証の run 終端ブロック (`verify/transcript.ts`、d-verify 系列だけ): 今まで展開操作を待たず出ていた全文が、折り畳み時は機械抜き出しの要点に替わり、全文を見るには展開操作 (Ctrl+O) が要るになる。要点の順は 判定 → 「利用者の判断が要る」SPEC の問いと選択肢 (省略しない) → CRITICAL・SPEC・WARNING・未検証の 1 件 1 行 (ID と要約) → SUGGESTION と判定に数えない指摘の件数 → 次の手順 → 修正指示の文の全文 (2500 文字には数えない)。
- 実装前レビュー: TUI で正常に終わった run の最終回答が総評の節と指摘の節を持つとき、その後ろに要点ブロックを 1 回出す (最終回答の全文はそのまま、review.html を書かない run でも出す)。要点の順は 総評 → 利用者の判断事項 Q (省略しない) → 指摘の 1 件 1 行 (ID・重大度・「問題」の 1 文。「問題」が取れない指摘は ID のみ)。
- 2500 文字を超えるとき、深い検証は WARNING を、レビューは Major と Minor を、件数と ID の 1 行へまとめる。判定・判断事項・Blocker・CRITICAL・SPEC・未検証は省かない。それでも超える場合は切らずに出す。
- 劣化規則: 要約を取れない指摘は ID だけ出す。深い検証は判定または指摘の節が無いとき今の全文表示のまま。レビューは総評または指摘の節が無いとき要点ブロックを出さない。
- 要点はレポート本文からの機械的な抜き出しで作り、モデルに要約を書かせない。両報告の出力項目・書式・判定規則は変えない。
- sprt-opsx-verify-deep SKILL.md の「レポートの保存」にある画面表示の説明文 (「TUI では run の終端に保存先ファイルの全文が別ブロックとして出る」) を、深い検証の実態 (折り畳み時は要点、展開で全文) に合わせる。レビューの SKILL.md は表示について述べていないので触らない。
- 文档の古い記述を直す: README の「TUI は tool result 行に保存全文」(2026-12-12 で既に古くなった文) を run 終端の要点ブロックの実態へ更新し、docs/spirits-design.md と README 各言語版を一致させる。

## Capabilities

### New Capabilities

- `opsx-review-digest`: 実装前レビューの TUI run 終端に置く要点ブロック (内容の順序、2500 文字予算と Major/Minor の統合、節が見付からないときは出さない、review.html と保存規則から独立、モデルのコンテキストに入らない)。

### Modified Capabilities

- `verification-report-saving`: 「レポートを先に保存し保存済み本文をモード分担で表示する」と「レポート本文は保存の先にチャットへ出さない」の 2 要件を MODIFIED で改める。d-verify 系列の run 終端ブロックは折り畳み時に要点を描き、展開操作 (および描かれる時点で既に展開されている場合) は全文を描く (既定の `verify<N>.md` のブロックは今までどおり常に全文)。非 TUI の session entry 不追加と RPC / JSON / print の運びの規範文は現行から保持する。ADDED で深い検証の要点の内容規則 (順序・省略しない部分・2500 文字予算と WARNING の統合・劣化時の全文表示) を 1 要件加える。保存・連番・督促・自動保存・中断と保存失敗の run の表示・RPC / JSON / print の運びは変更しない。

## Impact

- コード: `packages/spirits/src/verify/transcript.ts` (要点の描き分けと `expanded` を見る renderer)、`verify/register.ts` (保存受受が系列を持つ)、`packages/spirits/src/shared/markdown-sections.ts` (新。フェンス対応の節走査とレビュー報告の Q・R 読み取り。`harness/review/html.ts` は import 元に切り替え、挙動不変)、`packages/spirits/src/harness/review/digest.ts` (新。レビュー要点の生成と `registerReviewHtml` への組込み。既存 listener を共用し、entry 層の新しい `optional` 登録は増やさない)。
- 固定値: `src/constants.ts` に レビュー要点の entry 型名・ブロック見出し・2500 の上限・「判断が要る」等の照合語を追加。`PINNED_PI` と `src/managed-pi/host.ts` は無変更 (ホスト版・artifact・環境変数名を変えない)。設定項目・コマンドは増やさない。
- 層: 新しい層は作らない。新規ファイルは `verify/`・`shared/`・`harness/review/` の既存登録 prefix に収まるため、規約正本 `docs/architecture/convention-registry.md` の所属表・循環許可リスト・重複 baselines の変更は無い (`architecture-conventions.test.ts` は現状のケースのまま通る)。レビュー報告の読み取りを shared へ移すのは写しの増加ではなく移動であり、review 層の内側の import は `html.ts` → `digest.ts` の一方向のみで、逆向きも循環も無い (設計 Decision 1・7)。後段非依存は保つ (レビュー要点は verify を呼ばず、検証要点は harness を呼ばない)。
- ホストの公開面への依存 (使う exports): 現状と同じ `@earendil-works/pi-coding-agent` の `appendEntry` / `registerEntryRenderer` (renderer は `EntryRenderOptions.expanded` と `keyHint` を見る) と `getMarkdownTheme`、`@earendil-works/pi-tui` の `Box` / `Text` / `Markdown`。新しい export は足さない。host へのソース差分は 0 を維持。
- テスト: `verify-report-transcript.test.ts` (要点・展開分岐・追加時点で展開中・d-verify1 fixture・コンテキスト非出現)、新規 `test/verify-report-digest.test.ts` (構成順・23 ID・修正指示のフェンス原文・判断が要る SPEC・2500 の境界 3 本)、レビュー要点の新規 `test/harness-review-digest.test.ts` (review.html サンプルの報告を写した fixture、18 件・Q 1 件の予算と統合、「問題」無しは ID のみ)、`harness-review-html.test.ts` は import 元のみ更新して挙動不変の確認、`bundled-skills.test.ts` (スキル説明文の新版)。
- 文档: `docs/spirits-design.md`(run 終端の画面表示の段落とファイルツリー行)、README.md / README.ja.md / README.zh.md / README.de-CH.md の検証レポート表示とレビュー HTML の説明、sprt-opsx-verify-deep SKILL.md。互換ランナー `scripts/managed-pi-compat/verify-report.ts` の run 終端ブロックの申告 (全文 → 深い検証は要点 + 展開で全文) を実態へ更新する。
