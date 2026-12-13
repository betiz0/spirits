## Deep Verification Report: add-review-html

- 検証対象: `401f5adf573f5d0f2a5cdb7d040ef0b73b907ccf` (origin/main との merge-base)..`401f5adf573f5d0f2a5cdb7d040ef0b73b907ccf` (HEAD)、未コミット変更あり。前回も未コミットだったため、前回 HEAD との差分だけでは前回以降の編集を切り出せない。前回の指摘箇所と記載された旧挙動から編集箇所を絞り、その他は前回の結論を引き継いだ。
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh check test`、`bash scripts/test-clean-env.sh install`、`bash scripts/test-clean-env.sh tmux-verify`。規約検査を同じく隔離した `bash scripts/test-clean-env.sh -- bun test --cwd packages/spirits test/architecture-conventions.test.ts` で単独再実行した。
- strict 検証: `openspec validate add-review-html --strict` 成功。`status` / `instructions apply` 成功。MODIFIED 2 要件の既存 7 シナリオの見出しを保持。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更あり。`registry:layer-members` の `spirits:harness` に `harness/review/` を明記。許可表・循環・重複の基数と検査側は無変更）。
- verify1 レポート: 指定なし。開いていない。
- モード: 再検証（前回: `openspec/changes/add-review-html/d-verify1.md`）。開始と判定直前の作業ツリー照合は一致。ログによる補完なし。

### 判定
**FAIL / BLOCKED — archive 不可。** strict と全テストは成功。LF のフェンス、回答切替、明示コピーと store 指定の誤書き込みは修正された。一方、CRLF の回答から実際の Q/R が落ち、書き込みは別ファイルと同じ実体を共有する場合にそのファイルも変更する。差分 spec の失敗条件と規約検査にも未決着がある。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 2111 成功 / 0 失敗（144 ファイル、9475 expect）。installer 97 / 0、tmux 185 / 0。Biome と 2 型検査も成功 |
| 規約検査 | 単独実行 7 成功 / 0 失敗（正本の機械検査 8 規約、実リポジトリの違反・循環・重複基数は 0）。検出できない範囲は S-1 |
| 未検証 | 拒否された必須スイートなし |
| 要件 | 意図どおり 8 / 全 13（ADDED 11、MODIFIED 2、未変更範囲は前回を引き継ぎ） |
| シナリオ | 挙動を確認 42 / 全 48、実質的なテスト 31 / 全 48（未変更範囲は前回を引き継ぎ） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件（前回 C-4 は解消）。仕様に紐づく未充足は指摘欄へ |
| 継ぎ目 | 基点から追加 13 群（Decision あり 13 / なし 0）、前回の未実現 2 群は残る（W-6） |
| 重複 | 意味上 8 件（前回 7 件＋回答種別の値 1 件）。機械判定の同一本体の増加 0 |
| タスク | チェック済み 19 / 19、未チェック 0。対応物を確認。一部の完了条件に不一致または試験不足が残る（C-5、W-3） |

シナリオ数の内訳（挙動 / 実質テスト / 全数）: 作成 6/4/6、対象 6/6/6、書き込み保証 0/0/1、単一ファイル 2/2/3、意図表示 4/3/4、判断事項 3/2/3、文の形 3/1/3、文の内容 2/0/2、作成とコピー 4/4/4、取得 4/2/4、配信を起こさない 2/1/2、意図 HTML の取得拒否 6/6/6、スキル 0/0/4。判断事項の 3 シナリオの固定フィクスチャでは成立するが、引用を含む CRLF の反例はスキル側の抽出シナリオと要件全体の判定に反映した。モデルへの指示 3 シナリオは本文を確認したが、実モデル出力を観測していないため確認数に含めない。

### 継ぎ目一覧
前回 N 番号を保持。N-4（Q/R 型の公開）は取り除かれた。新しい外部依存、フォーク元差分、追加の層はない。

| # | 継ぎ目 | 種別 | 場所 | Decision | 規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `harness/review/` と entry の任意登録 | 境界 | `packages/spirits/src/index.ts:291` | 1 | ARCH-LAYER-UNKNOWN、ARCH-SPIRITS-LAYER | S-1（所属表の登録自体は修正済み） |
| N-2 | HTML → `paste.js` の text import、テスト → module import | 境界 | `packages/spirits/src/harness/review/html.ts:54` | 1、5 | ARCH-RESOLVE | なし |
| N-3 | `paste.d.ts` の text / module 両面と受け渡し型 | 抽象型 | `packages/spirits/src/harness/review/paste.d.ts:12` | 5（tasks 3.2） | ARCH-PI-BOUNDARY | なし |
| N-5 | review の phase・CLI・配信 URL の注入と shared 参照 | 境界 / 抽象型 | `packages/spirits/src/harness/review/html.ts:538`、`packages/spirits/src/index.ts:291` | 1〜4 | ARCH-SPIRITS-LAYER、ARCH-RESOLVE | なし |
| N-6 | `input` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:582` | 4 | ARCH-PI-BOUNDARY | なし |
| N-7 | `agent_end` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:595` | 3、7 | ARCH-PI-BOUNDARY | W-1 |
| N-8 | `agent_before_settle` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:607` | 3 | ARCH-PI-BOUNDARY | W-1 |
| N-9 | `agent_settled` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:613` | 3 | ARCH-PI-BOUNDARY | W-1 |
| N-10 | `IntentHtmlPage`、起動要求の `page` | 抽象型 / 境界 | `packages/spirits/src/shared/intent-html-serving.ts:25` | 2 | ARCH-SPIRITS-LAYER | W-6 |
| N-11 | サーバーの起動口と `servedUrls` の分離 | 拡張点 | `packages/spirits/src/harness/intent/serve.ts:61,210` | 2 | ARCH-SPIRITS-LAYER | W-6（レビューに起動権を渡さない対価は実現） |
| N-12 | serve / review → ファイル読み取り、review → 書き込み | 境界 | `packages/spirits/src/shared/regular-file.ts:26,41,52` | 7 | ARCH-SPIRITS-LAYER、ARCH-DUP | C-5 |
| N-13 | verify / review → 最終回答抽出、抽出 → 公開ホスト型 | 境界 | `packages/spirits/src/shared/run-answer.ts:15,18,27` | 3、7 | ARCH-PI-BOUNDARY、ARCH-DUP | なし |
| N-14 | テスト → レビュー形式の fixture | 境界 | `packages/spirits/test/review-fixtures.ts:12,22` | 5（tasks 5.0） | ARCH-SRC-DEV | なし |

### 前回の指摘の解消状況

| 前回 ID | 状態 | 今回の根拠 |
|---|---|---|
| C-1 | 解消 | `harness/review/html.ts:470` は現在のラジオ値を渡し、`harness/review/paste.js:102` は「自分の案」のときだけその文を採る。組み立てと埋め込み module の切替テストがともに成功。 |
| C-2 | 解消 | `harness/review/html.ts:194,210,253` は選択肢欄内の名前・説明付き行と、`機械的` の完全一致だけを採る。現行パーサーの fixture 実行で Q の択数 2, 2, 0、機械的な R は R-1 のみ。 |
| C-3 | 未解消（部分修正） | LF のチルダとインデント終了行は動く。CRLF で同じ内容を渡すと、引用後の実項目も落ちる。 |
| C-4 | 解消 | `harness/review/html.ts:509–536` は作成時に表示だけ更新する。`harness-review-html.test.ts:374` は作成直後の書き込み 0 と、コピー操作後の 1 回を検査する。 |
| C-5 | 未解消（保証を一部変更） | `review.html` 自身の既存内容を途中失敗で失う場合は明示的に保証外となったが、他ファイルを書き換えない保証は残り、実装も直接切り詰めのまま。非通常ファイルの条件は S-4。 |
| C-6 | 解消（個別要件を変更） | `opsx-review-html/spec.md:119–121` が意図の読み取り失敗を欠位扱いと決めた。`shared/regular-file.ts:26–43` → `harness/review/html.ts:389,661` は「intent.md なし・リンクなし」のページを生成する。総則との矛盾は S-5。 |
| C-7 | 解消 | `harness/review/html.ts:589–591` は引数全文が第 1 引数だけの場合しか候補を保持しない。`harness-review-html.test.ts:656` 付近の複数引数のケースはファイルなし、CLI 呼び出しなし、通知 1 回を確認する。 |
| C-8 | 解消（今回の変更について） | `registry:layer-members` に新規境界を明示。現行の変更は必須文を満たす。検査一般の穴は S-1。 |
| W-1 | 未解消 | 成功時やルーティングを閉じない fake phase での削除は改善したが、本番の非完了 settle ではルーティングが先に ID を消す。 |
| W-2 | 解消（自動テストの指摘） | `harness-review-html.test.ts:313–448` が埋め込み module を実行し、切替、空入力、機械的 R のみ、作成とコピー、失敗時の全選択を押さえる。実ブラウザ観測は別。 |
| W-3 | 未解消 | 既定ポート、解決済み change の欠位または非通常、実 URL の通知、異なる本文での上書き、意図全文の比較は前回と同じ不足が残る。 |
| W-4 | 未解消（部分修正） | `proposal.md`、Decision 5、タスクの JSON と現測、製品設計書の意図欄と未解決通知は更新済み。製品設計書と task 5.1 に失敗・コピーの旧説明が残る。 |
| W-5 | 未解消 | コマンド語の二重定義などが残る。回答切替の採用判定は一箇所になったが、`"own"` の値を別々に持つようになった。 |
| W-6 | 未解消 | 本番の起動側は `intent` だけ。`review` から起動するテスト経路は残る。 |
| S-1 | 未解消（部分修正） | Decision 1 が明示登録を選び、今回の境界も登録済み。検査は依然として親の prefix しかなくても通す。 |
| S-2 | 解消 | `harness/review/html.ts:88,104` の 2 型が非 export になり、他モジュールの型依存を増やさない。 |
| S-3 | 解消 | `opsx-review-html/spec.md:51,71–74` が追加引数時の対象外と未解決通知を規定。 |
| G-1 | 解消（参考） | `harness/review/html.ts:643` の書き込み関数から未使用の `cwd` 引数が消えた。 |

### 指摘

#### CRITICAL
- **[C-3] CRLF のレビューでは、引用の後にある実際の判断事項・指摘まで落ちる**
  - 場所: `packages/spirits/src/harness/review/html.ts:68,80,134–151`、`openspec/changes/add-review-html/specs/sprt-opsx-review-change/spec.md:23–26`。
  - 根拠: 現行実装を読み込み、チルダ引用を閉じた後の Q-1 と、同種の R-1 fixture を実行した。LF はそれぞれ `[Q-1]`、`[R-1]`。文字列の改行だけを CRLF に変えると両方 `[]`。`split("\n")` が残す `\r` に終了フェンスと項目見出しの式が一致しない。Markdown の有効な改行で、仕様に LF 限定はない。
  - 満たされていない条件: 行の区切り方によらず、引用だけを除いて実際の Q/R は構造化しなければならない。
  - 修正先: 実装。
  - 推奨: 抽出で行を切る段階で LF/CRLF を同じように扱い、元の全文表示は変えず、引用の内外を両方の改行で検査する。対象外にすると CRLF の最終回答から実際の Q/R が消えるため、現行仕様の FAIL は変わらない。

- **[C-5] 出力が別ファイルと同じ実体を共有すると、別ファイルも書き換わる**
  - 場所: `packages/spirits/src/shared/regular-file.ts:52–64`、`packages/spirits/src/harness/review/html.ts:661–664`、`openspec/changes/add-review-html/specs/opsx-review-html/spec.md:86–93`。
  - 根拠: 書き込みは `O_TRUNC` で開く時点ですでに既存ファイルの実体を切り詰める。最終シンボリックリンクは拒否するが、ハードリンクで同じ実体を参照する別ファイルは保護されない。旧ページ自体の途中失敗は保証外になっても、「どの場合も intent.md とほかのファイルは書き換えない」は残る。ソースで確認し、破壊を伴う実行確認はしていない。
  - 満たされていない条件: `review.html` の書き込みを、共有先を含む他ファイルに反映させてはならない。
  - 修正先: 実装。
  - 推奨: 最終シンボリックリンクの拒否を保ち、別ファイルと共有し得る実体を直接切り詰めずに出力先だけを更新する。完成した通常ファイルで置き換える方式なら、既存の実体に書かずに済む。対象外にすると別ファイルを変更し得るため、現行仕様の FAIL は変わらない。

#### WARNING
- **[W-1] 本番では中断・エラーの settle でレビューの一時データが残る**
  - 場所: `packages/spirits/src/harness/review/html.ts:607–622`、`packages/spirits/src/index.ts:197,291`、`packages/spirits/src/routing/register.ts:386`、`packages/spirits/src/routing/phase.ts:438–445`。
  - 根拠: 非 completed のとき before-settle が ID を保存しない。先に登録された routing が `continuing: false` のステップを閉じるため、レビュー側 settled の `runningRun()` も undefined。削除できず、エラーや中断の回答が runtime 内に残る。テストの phase は settle 時に閉じないため、非書き込みだけを検査しても区別できない。
  - 修正先: 実装。
  - 推奨: before-settle では outcome と独立に ID を記録し、settled 冒頭でその ID を消費してから書くか決める。routing が先に閉じる順で検査する。対象外にすると中断・エラーごとの滞留が残るが、判定は変わらない。

- **[W-3] HTTP・通知・上書き・意図全文のケースの前提が不足している**
  - 場所: `packages/spirits/test/harness-intent-html-serve.test.ts:130–141,561–575,635–649`、`packages/spirits/test/harness-review-html.test.ts:201–208,578–602,765–779`。
  - 根拠: 既定を謳うケースはポートを指定する。欠位と非通常を謳うケースは解決済み change の `review.html` を通常ファイルのまま残しており、作ったリンクは許可名とは別。実待ち受けのケースは起動前の空 URL を harness に渡す。上書きは同じ本文、意図全文は 1 行だけを比較する。回帰テストの弱体化ではなく、今回追加する保証の検査不足。
  - 修正先: 実装（テスト）。
  - 推奨: 意図ページから既定ポートで起動し、解決済み change の正しい対象名で欠位・非通常を試す。実 URL を通知と比較し、異なる本文で 2 回目の書き込みと意図全文を比較する。対象外にするとこれらを壊す将来の変更をテストで検出できないが、判定は変わらない。

- **[W-4] 読み取りの例外とコピー操作の旧説明が残る**
  - 場所: `docs/spirits-design.md:149`、`openspec/changes/add-review-html/tasks.md:29,40`。
  - 根拠: 製品設計書の「作る」は組み立ててコピーすると読め、意図ページの書き込みと同じ開き方とも読めるが、実装のコピーは独立操作であり、意図ページの書き込みは `packages/spirits/src/harness/intent/html.ts:393` の `writeFile`。タスクの失敗時に「ファイルも通知も無い」という総称は意図の欠位扱い・途中書き込みの例外と揃っていない。
  - 修正先: 文書のみ。
  - 推奨: 作成とコピーを別操作として書き、最終リンク拒否の共用は配信側の読み取りとの関係に限定し、失敗説明は決着後の差分 spec に合わせる。対象外にすると説明の食い違いが残るが、判定は変わらない。

- **[W-5] コマンド語と回答種別などの知識を重ねて持つ**
  - 場所: `packages/spirits/src/constants.ts:595,1689`、`packages/spirits/src/harness/review/html.ts:428,456,501`、`packages/spirits/src/harness/review/paste.js:49–74`。
  - 根拠: 前回のエスケープ、JSON の `<` 処理、コピーの代替、trim、フェンス長、更新コマンド語、settle 2 境界が残る。エスケープ・JSON・settle は Decision 1 に理由あり。コマンド語の片方だけを変えると、組み立て側の定数を期待値にしたテストが通っても、貼り戻した文を routing が認識しなくなる。今回増えた `"own"` は HTML と組み立て側が別々に持つため、片側だけを改名すると自由入力を選べても文に出ない。
  - 修正先: 実装（共有しないと決めた箇所は文書のみ）。
  - 推奨: 更新ステップの starter とページのコマンド語を同じ定義から取り、回答種別の値は描画から組み立て側へのデータとして一つに揃える。残りは Decision 1 の許容範囲を明示する。対象外にすると変更を揃える場所が複数残るが、現時点の判定は変わらない。

- **[W-6] 起動要求が製品では使わないレビュー起動を表す**
  - 場所: `packages/spirits/src/shared/intent-html-serving.ts:25–34`、`packages/spirits/src/harness/intent/serve.ts:193–210`、`packages/spirits/test/harness-intent-html-serve.test.ts:573,593,641`。
  - 根拠: 製品の起動要求は 2 箇所とも `intent`。レビューは読み取り口だけなので、起動への `review` 引数と、読み取り口の製品側の汎用性（レビュー 1 呼び出しのみ）は使われない。テストの一部は製品にない起動経路を通る。
  - 修正先: 実装。
  - 推奨: 起動要求を意図専用に絞り、ページ種別は起動済みの URL を読む側にだけ残す。テストも意図から開始する。対象外にすると余分な起動面とテストの前提が残るが、判定は変わらない。

#### SPEC
- **[S-1] 新しいサブディレクトリの明示登録を、規約どおりには検出できない**
  - 場所: `docs/architecture/convention-registry.md:48,91–97`、`openspec/changes/add-review-html/design.md:26`、`packages/spirits/test/architecture/layers.ts:254–265,315–329`、`packages/spirits/test/architecture/check.ts:71–85`。
  - 根拠: 今回は `harness/review/` を明示し規約を満たす。必須文は「新しいディレクトリは同じ変更で所属表を更新しない限り通らない」だが、検査は親にマッチした時点で割り当て、基点も新設パスも見ないため、前回のような未登録を見逃す。今回の新しい規約違反や検査の弱体化としては数えない。
  - 修正先: 規約 / 検査。
  - 推奨: 明示登録方針を残すなら、基点に対する新設ディレクトリを検査に渡し、親だけでは通らないケースを追加して Decision 1 の方針を検査でも実現する。この必須条件を取り除くなら、親登録で足りる範囲を規約と design に明記し、その境界のケースを検査に置く。対象外にして必須文と現行検査を両方残すなら見逃しが解消しないため、この指摘の BLOCKED は変わらない。

- **[S-4] 非通常ファイルがある場合を、同じ差分 spec が保証外にも無書き込み保証にもしている**
  - 場所: `openspec/changes/add-review-html/specs/opsx-review-html/spec.md:86–93`、`packages/spirits/src/shared/regular-file.ts:52–58`。
  - 根拠: 要件本文は FIFO 等を保証外とするが、直下のシナリオの GIVEN は「通常ファイル以外」全体を含み、THEN は書き込み・通知なし。コードは開けたハンドルの種類を判定しない。ディレクトリなどで開けなかった場合と、開ける非通常ファイルは同じ経路ではない。
  - 修正先: spec。
  - 推奨: 保証しないという設計を採るなら GIVEN を実際に書き込み先を開けない場合に限定し、他ファイル不変を維持する。非通常をすべて拒否するなら保証外から外し、実装で変更前に拒否する。非通常ファイルの結果を対象外にしても、C-5 の他ファイル不変は残るため全体の FAIL は変わらない。

- **[S-5] 失敗時の総則が、新しい書き込みと意図読み取りの個別規則と矛盾する**
  - 場所: `openspec/changes/add-review-html/specs/opsx-review-html/spec.md:51,88,119–126`。
  - 根拠: 「読み書きと生成の失敗は、通知を出さずに何もしない」としながら、意図が読めない場合はページを作り、書き込みを開始した後の旧ページの内容は保証しない。さらに全文表示の GIVEN が単に「intent.md がある」ため、読めない無表示の分岐とも重なる。読み取りの実装は個別規則に従う。
  - 修正先: spec。
  - 推奨: 総則で意図が読めない場合を明示的に除外し、書き込み開始前は無変更、開始後は成功通知なしと旧ページへの保証の範囲を分ける。全文表示シナリオは「読める通常ファイル」に限る。対象外にして例外の優先順位を決めない場合は archive 後も反対の結果が要求として残り、BLOCKED は変わらない。

#### SUGGESTION
なし。前回 G-1 は解消。

### 判定に数えない指摘
- **[X-1] store のレビューも HTML を生成・配信する**（参考: SUGGESTION / 置き理由: 次の候補）
  - 場所: `openspec/changes/add-review-html/design.md:51–53`。
  - 理由: 依頼に store の完全対応はなく、指定時に別 change へ書かない対策は済んだ。将来足すならレビュー対象と貼り付け先の両方に同じ store を渡す。対象外のままなら明示 store では通知のみで、判定は変わらない。

### 未検証の項目
必須スイートで環境に拒否されたものはない。PC・スマホの実ブラウザでの表示、再読み込みの入力復元、`file://`、実 TUI への貼り戻しは `tasks.md` の利用者向け Workflow follow-up のまま。新しいモデル出力は観測せず、スキル本文の指示と配布テストまで確認した。タスク 8.1 のソースを故意に壊す確認は読み取り専用のため再実施せず、現行のバンドル本文を検査するケースは全件実行で成功した。

### 意図からの照合
- 4 項目は合計 30 行（Anchor 10、やること・やらないこと 12、完了条件 5、未決事項 3）、上限 60 行以内。
- run の登録・引数・解決・通知は A-1〜3、既存サーバーの 2 ページ化は A-4、構造化データと意図・レビュー本文の表示は A-5〜7、切替・作成と明示コピーは A-7・A-8・A-10、同梱スキルの変更は A-9。今回の規約正本の所属表更新は新層の追加ではなく、A-1 の実装境界の明示。変更の範囲から辿れない新規挙動は確認しなかった。C-3/C-5 は対象機能内の不一致。

### verify1 との突き合わせ
指定なしのため省略。前回の深い検証とは「前回の指摘の解消状況」で突き合わせた。

### 次の手順
- FAIL: C-3・C-5 を apply で修正し、再検証する。
- BLOCKED: S-1 の規約をどう検出するか、S-4/S-5 の保証範囲と例外の明文化を決めてから反映する。今回の検証では実装・テスト・成果物を編集していない。

### 修正指示
- **[C-3]** `packages/spirits/src/harness/review/html.ts:134`：LF と CRLF の両方で引用の外にいる実際の Q/R を抽出する。行分割で改行を同じように扱い、引用の内外を両形式で検査する。
- **[C-5]** `packages/spirits/src/shared/regular-file.ts:52`：`review.html` の更新では共有先を含む他ファイルに変更が及ばないようにする。最終シンボリックリンクを拒否したまま、既存の実体を直接切り詰めず出力先だけを更新する。