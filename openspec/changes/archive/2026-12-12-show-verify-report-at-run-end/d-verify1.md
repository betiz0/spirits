## Deep Verification Report: show-verify-report-at-run-end

- 検証対象: 4e8be55624a48c9c2c80177e2f68bbace4d8f531..4e8be55624a48c9c2c80177e2f68bbace4d8f531（未コミット変更: あり）
- テストコマンド: `bash scripts/test-clean-env.sh check test`（`bun run check` と `cd packages/spirits && bun test`）
- strict 検証: `openspec validate show-verify-report-at-run-end --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: あり）
- verify1 レポート: `openspec/changes/show-verify-report-at-run-end/verify1.md`
- モード: 通常

### 判定
BLOCKED

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 成功 2022 / 失敗 0（`bun run check` も同一スクリプトで成功） |
| 規約検査 | 成功（`architecture-conventions.test.ts` を含む全スイート。正本の `must` は同スイートが判定） |
| 未検証 | なし |
| 要件 | 意図どおり 3 / 全 3 |
| シナリオ | 挙動を確認 20 / 全 20、テストが実質的 18 / 全 20 |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件 |
| 継ぎ目 | 追加 2 件（Decision あり 2 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 0 件 |
| タスク | 完了 18 / 全 18 |

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `verify/transcript.ts`（run 終端ブロックのモジュール） | 境界 | `packages/spirits/src/verify/transcript.ts:71` | Decision 8 | なし | なし |
| N-2 | `spirits:verify` → `host:pi-tui` の新しい許可向き | 境界 | `docs/architecture/convention-registry.md:35` / `packages/spirits/src/verify/transcript.ts:29` | Decision 9 | `registry:layers`（層の host 許可） | なし |

許可表の拡大は Decision 9 に理由があり、`routing` の禁止は残している。検査の弱体化には当たらない。対価（`Box` / `Text` / `Markdown` を verify 層で使い、`harness/intent` は import しない）は実装で実現している。

### 指摘

#### CRITICAL
なし。

#### WARNING
- **[W-1] シナリオ「別ブロックはモデルのコンテキストに入らない」を検証するテストがない**
  - 場所: `openspec/changes/show-verify-report-at-run-end/specs/verification-report-saving/spec.md:83`
  - 根拠: 実装は `packages/spirits/src/verify/transcript.ts:91` の `appendEntry`（session entry の `type: "custom"`）で、host の `sessionEntryToContextMessages` は custom entry を `[]` にする（`packages/spirits/node_modules/@earendil-works/pi-coding-agent/dist/core/session-manager.js` の同関数、コメント "do not participate in context"）。挙動はホストの公開実装で確認した。同種の検査は意図表示にある（`packages/spirits/test/harness-intent-transcript.test.ts:771`）が、新しい型 `spirits_verify_report_transcript` では通していない。
  - 修正先: 実装
  - 推奨: `packages/spirits/test/verify-report-transcript.test.ts` に、保存成功後の entry を実セッションへ置き、`sessionEntryToContextMessages` が `[]` を返すことを assert するケースを 1 件足す（意図表示の `the displayed entry is stored and projects to no context message` と同じ形）。対象外にすると、この entry 型が文脈に入らないことはホスト実装の読解だけが根拠のまま残る。対象外でも判定は変わらない（S-1 が残る）。

- **[W-2] シナリオ「会話を再開すると記録から描画される」の期待結果をテストが検証していない**
  - 場所: `openspec/changes/show-verify-report-at-run-end/specs/verification-report-saving/spec.md:89`
  - 根拠: `packages/spirits/test/verify-report-transcript.test.ts` の「a reload does not repeat the run before it」は、記録に entry が 1 件残り次の run が再 append しないことだけを見る。描画は host の `addCustomEntryToChat`（`interactive-mode.js`）が登録済みレンダラーを呼ぶ経路で、レンダラー自体は「the renderer draws the destination over the whole body, closed」が閉じた状態の全文を見ている。復元した entry をそのレンダラーに通す assert はない。挙動はホストの再描画経路と登録順（拡張ロード時に `registerEntryRenderer` が先）で確認した。
  - 修正先: 実装
  - 推奨: 同テストの復元 entry を `rendererOf` に 1 回渡し、見出し `検証レポート` と本文が出ることを assert する。対象外にすると、resume / `/reload` の再描画はホスト実装の読解だけが根拠のまま残る。対象外でも判定は変わらない（S-1 が残る）。

- **[W-3] proposal が実装と delta から遅れている**
  - 場所: `openspec/changes/show-verify-report-at-run-end/proposal.md:40`
  - 根拠: Impact は使う host API に `sessionManager.getBranch` を挙げるが、表示側は記録走査を持たない（Decision 3・5。`verify/transcript.ts` に `getBranch` はない。`register.ts` の `getBranch` は既存の継続記録読み取り）。同ファイル 30 行は New Capabilities「なし」のままで、delta が ADDED する 2 要件（保存規則に依存しない、ホストの公開面だけを使う）を Capabilities 節に書いていない。本仕様には同期されない。
  - 修正先: 文書のみ
  - 推奨: `proposal.md:40` から `sessionManager.getBranch` を削る。`proposal.md:34` の `verification-report-saving` の箇条書きに ADDED 2 要件を足す（新 capability ではないので New Capabilities は「なし」のままでよい）。対象外にすると、使っていない API 名と ADDED 要件の記載漏れが proposal に残る。対象外でも判定は変わらない（S-1 が残る）。

#### SPEC
- **[S-1] 未改訂の本仕様要件が、新しい画面レポートの作り方と食い違う**
  - 場所: `openspec/specs/verification-report-saving/spec.md:407`
  - 根拠: 要件「レポート本文は保存の先にチャットへ出さない」は「画面の検証レポートはツール結果から作り」と言う。delta の MODIFIED「レポートを先に保存し保存済み本文をモード分担で表示する」は、TUI の画面レポートを run 終端で保存先ファイルを disk から読み戻したものにする（`packages/spirits/src/verify/transcript.ts:80-91`）。delta はこの兄弟要件を MODIFIED していない。archive すると両方とも本仕様に残り、同じ capability 内で画面レポートの出所が相反する。RPC / JSON の全文保証はツール結果イベントのまま（`packages/spirits/src/verify/tool.ts:137`）なので、「常に保存先ファイルから作る」への単純な置換もモード分担と食い違う。文言の切り方は人間の判断が要る。
  - 修正先: spec
  - 推奨: delta に同要件の MODIFIED を追加し、407 行の文をモード分担に合わせる。TUI の画面レポートは run 終端の disk 読み戻し、RPC と JSON の全文はツール結果イベント、チャットへの先行全文出力は前提にしない。既存シナリオ「指示は本文を先に保存手段へ渡す」はそのまま残す。対象外にすると、本仕様に「ツール結果から作る」と「disk から読み戻す」が併存する。対象外でも、この SPEC を却下しない限り判定は BLOCKED のままである。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 見出しの保存先パスは制御文字を無害化していない**（参考: WARNING / 置き理由: まれな構成）
  - 場所: `packages/spirits/src/verify/transcript.ts:128`
  - 理由: 本文は `escapeTerminalControlChars` を通すが、パスは `Text` にそのまま渡す。通常の change 名と `verify<N>.md` には制御文字が無く、design が挙げたリスクは本文だけである。制御文字を含むディレクトリ名は、述べたシナリオにも通常の使い方にも通らない。

### 未検証の項目
なし。

### 意図からの照合
- 辿れる: run 終端の disk 読み戻し、両系列、1 run 高々 1 本（最後のファイル）、自動保存・中断・失敗では出さない、TUI 以外は entry を足さない、`renderResult` を足さない、保存規則を変えない。いずれも「やること」の項目に対応する。
- 次の候補: なし。
- 範囲外: なし。「やらないこと」（ツール行の 10 行プレビュー維持、保存・採番・督促・自動保存・フォールバックを変えない、host 差分 0、表示上限を足さない）に反する挙動変更は無い。
- 行数: Anchor 7 + やること 6 + やらないこと 6 + 完了条件 6 + 未決事項 5 = 30 行。上限 60 行を超えていない。
- S-1 は意図の「やること」が兄弟要件の文を偽にするため、意図から外した指摘にはしない。既存の SPEC だけを残す。

### verify1 との突き合わせ
- verify1 の「別ブロックはモデルのコンテキストに入らない」: 採用し W-1 とした。verify1 は行を `spec.md:66-70` と書いたが、該当シナリオは `spec.md:83-87` である。
- verify1 の「会話を再開すると記録から描画される」は提案だった。シナリオの期待結果（記録から描画される）を assert していないので、verify2 では W-2 とする。
- verify1 の `boundaryWasAborted` の `unknown` cast は採らない。挙動は正しく、型の書き方は深い検証の対象外である。
- verify1 の本仕様 407 行は警告で、archive 可としていた。verify2 では S-1 とする。delta が触れていない本仕様の文が archive で残り、かつ verify1 の推奨文「画面の検証レポートは保存先ファイルから作り」は RPC / JSON のツール結果イベントと両立しない。文言は判断が要る。
- verify1 の proposal のずれは提案だった。古い記述・実在しない名前なので W-3 とする。
- verify1 の「未コミット」は採らない。この検証の対象は作業ツリーであり、コミットの有無は欠陥ではない。

### 次の手順
- BLOCKED: S-1 について、delta に兄弟要件の MODIFIED を足すか、この SPEC を却下するかを決める。却下しない限り archive に進まない。
- WARNING は archive 可否を決めない。S-1 を解消したあとは、文書だけの W-3 を直しても再検証せずに進めてよい。W-1 と W-2 はテスト追加であり、直すなら再検証モードで実行する。

### 修正指示
該当なし。S-1 は利用者の判断待ちであり、判断前の修正指示は出さない。
