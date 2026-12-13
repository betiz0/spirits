# Design

## Context

- 動く部品はすべて既にある。`harness/intent/html.ts` は run 終了確定後に `intent.md` の写しを 1 ファイル HTML にして change ディレクトリへ書き、`harness/intent/paste.js` はブラウザ側で動く純粋関数 (製品文字列を持たない) をソース文字列として HTML に埋め込み、`harness/intent/serve.ts` は 1 ロード 1 個の読み取り専用サーバーで `/<change>/intent.html` を配信し、`shared/intent-html-serving.ts` が書き手と配信の seam と通知文の組合せを担う。`verify/change-root.ts` の resolver は entry が注入する (`index.ts`)。本変更はこれらと同じ型の部品をレビュー run 用に増やし、サーバーだけ第 2 のファイル名を受け付ける (A-4, A-5, A-8)。
- レビューの run は `STEP_DEFINITIONS` の `sprt-opsx-review-change` (`continuing: false`) として routing phase が名前を持つ。step gate と runId は intent の追跡器と同じ読み方ができる (`harness/intent/target.ts`)。
- ホスト挙動 (固定ホスト Pi 1.8.0 の `core/agent-session.js` の発行順序で確認済み): `agent_end` は `messages` を運び、settle 前の境界 `agent_before_settle` (outcome を運ぶ) より前に来て、最後に `agent_settled` が来る。intent.html が終了判定に 2 境界の組合せを使う理由 (Decision 1 の元) も同じ箇所。
- `/skill:openspec-update-change <change>` の 2 行目以降は改行を保ったまま skill に渡る (`/opsx-update` テンプレートは改行が空白になるという確認済みの前提の対)。

## Goals / Non-Goals

**Goals:**

- レビュー結果から、intent.md・選択肢・判断材料・推奨・機械的 R-n・レビュー全文を表示し、Q への回答から修正用の文を組み立てる単一 HTML を、対象 change のディレクトリへ run 終了確定後に書く。
- intent.html と同じ安全規則 (エスケープ、JSON 埋め込み、CLI による解決、run をまたがない) をレビュー用部品にも守らせる。

**Non-Goals:**

- intent.md の編集手段 (意図改訂は intent.html と `/spirits-intent-apply` のまま)、HTML→spirits の書き戻し、新しいコマンド、ブラウザ側の状態保存、deep verify などほか run の HTML 化、レビューの判定・観点・重大度の変更、共通 HTML 生成層の新設 (proposal のやらないこと)。

## Decisions

### Decision 1: レビュー結果 HTML の本体は `harness/review/` の新規モジュールに置き、`harness/intent/` は拡張しない (A-1, A-5)

- **選択肢**: (a) `harness/review/html.ts` + `harness/review/paste.js` を新設する (採用)。(b) `harness/intent/html.ts` を汎用化してレビュー用にパラメータ化する。(c) `harness/intent/` にファイルを足す。
- **理由**: (b) は意図ページ専用に固定された見出しテンプレート・SHA 改版標識・編集欄と、レビュー用の Q ラジオ・R 一覧・全体指示を 1 箇所に混ぜ、片方の改修がもう片方を壊す結合になる。(c) はディレクトリの名前 (intent) と中身が嘘をつく。新規モジュールは層の追加ではなく `spirits:harness` の内部に置くが、規約正本は `src/` に新しいディレクトリを足す変更で所属表の更新を必須とするので、`registry:layer-members` の `spirits:harness` に `packages/spirits/src/harness/review/` を明示する (既定の親登録に任せず、検査は変えない)。抽出結果を表す 2 型 (`ReviewQuestion` / `ReviewFinding`) は `html.ts` の中に閉じ、公開面にしない — 今のところ他のモジュールはその型名を import しない。
- **対価**: 選択肢 (a) はエスケープ関数と JSON 埋め込み (`<` → `\u003c`) と settle 2 境界の書式を intent 側から写す重複を持つ。写した 2 箇所はテストが同じ規則 (要素を閉じない・マークアップにならない) で検証して揃える。リンクを追わない開き方と最終回答の抽出だけは Decision 7 で `shared/` に置く。
- **撤回条件**: 同じ書式を要求する 3 番目のページが出るか、写した箇所どうしの不一致が実バグになった時点で、Decision 7 の共用面を広げて吸収する (shared は harness・verify 両方から見える唯一の置き場)。
- **足さない案で失う挙動**: (b) では意図ページとレビューページが一方の仕様変更にもう一方が巻き込まれる。共通層新設 (新しい層・汎用 interface) は F3 の先回りになるので置かない。

### Decision 2: 配信は既存サーバーの許可ファイル名を 2 つにし、レビュー側は起動せず意図ページと同じ条件で開く (A-4、Q-1)

- **選択肢**: (a) 既存サーバーがページ種別を受け、レビュー側は待ち受けを起こさない読み取り口 (`servedUrls`) だけを借り、レビューページは意図編集 HTML と同じ条件 (同じ待ち受け・同じアドレスとポート) で返す (採用)。(b) レビューの書き込みも `ensureStarted` を呼んで初回の待ち受けを起こす。(c) レビュー用の別サーバー (別ポート) を立てる。(d) 配信せず `file://` で開くだけにする。
- **理由**: (b) は現行 opsx-intent の「意図編集 HTML の配信の起動」が書く前は待ち受けないことを決めるので、レビューからの起動は意図とは別の起動元を増やす。採用策では (i) 意図ページ側が既に持つ起動規則を変えず、(ii) レビューは既に待ち受けが動いているときだけ URL を得る。レビューページだけを別の待ち受け条件にすると、同じ change ディレクトリの 2 つのファイルに別々の開き条件が付き、その条件を理解する面が利用者と code の両方に増える (意図と同じ規則なら新規の環境変数は 0 個)。共用するのは待ち受け・URL ホスト・listen 失敗の 1 回通知・`session_shutdown` のクローズ・`.` と `..` とデコード境界の拒否と URL・通知文の組合せ (`intentHtmlNoticeWithUrls`)。
- **対価**: 意図編集 HTML が待ち受けるアドレス (既定 `0.0.0.0`) ではレビュー全文も同じように読める。配信を絞る手段は待ち受けアドレスそのもの (`SPIRITS_INTENT_HTML_ADDRESS`) しか無く、ページごとの絞り込みはできない。`IntentHtmlServeRequest` にページ種別、既存サーバーに待ち受けを起こさない読み取り口が 1 本増える。opsx-intent の MODIFIED はブロック全体を置き換えるため、現行の Scenario 名 (`intent.html 以外のパスは 404`) はそのまま残す — 見出しを変えると validate が「現在の仕様に残っているシナリオが消える」で落ちる (実測)。
- **撤回条件**: レビュー本文を意図本文と違う条件で開く必要が出たとき (例えば意図はループバックだけ、レビューは他のインターフェースでも、というページ別の絞り込みが必要になる場合)、待ち受けそのものを分けるか (c) へ移す。許可名が 3 個目に増えたらページ種別→ファイル名の写像を `constants.ts` の集合ではなく登録形 (`registerPage(fileName)`) に変える。
- **足さない案で失う挙動**: (d) では SSH 先の実機をスマホブラウザで開く道が失われる。(b) は意図ページを書かない run がポートを開けることになる。(c) は待ち受け・URL・ポートの二重管理と 2 ポートの空きという配布前提を増やす。

### Decision 3: run 終了の判定と最終回答の取得は intent と同じ 2 境界 + `agent_end` (A-2)

- **選択肢**: (a) `agent_end` で最終 assistant メッセージのテキストを capture し、`agent_before_settle` で outcome を記録、`agent_settled` で中断でなければ書く (採用、intent の `html.ts` と同じ型)。(b) `agent_end` だけで書く。(c) `agent_settled` のときにセッションの最新 assistant メッセージを読む。
- **理由**: `agent_end` は run がまだ続くことがある場所 (retry・compaction・queued input) で、単独では「中断でもエラーでもなく自動後続もない」を言えない (b の欠陥)。`agent_settled` は messages を運ばない。(c) のセッション履歴読み出しは (c) のセッション履歴読み出しは `ctx.sessionManager.getBranch()` という公開 seam が実際にあるので不可能ではないが、review と verify の両方に新しい取り口を増やす側で、同じ責務を共用する Decision 7 より大きい継ぎ目になる。採用策は既にある `agent_end` + settle 2 境界 + runId で鍵を打つ一時的な capture。
- **対価**: run 単位の一時スロット (capture したテキストと change 名) を 1 つ持つ。スロットは `agent_settled` で成果に関わらず使い捨て、run をまたいで保持しない。step gate を通った入力だけが埋めるので、レビュー以外の run が同じ step 名なしに最後の回答を差し替える道はない。
- **撤回条件**: settle 境界が統合されて outcome と確定が 1 イベントで来るホスト版では、before_settle の記録を削除できる (hosts 側の変更は docs/spirits-host-upgrade.md に従う)。
- **足さない案で失う挙動**: (b) は中断 run にレビュー HTML を書く。(c) は公開済みの `ctx.sessionManager` を読むが、settle 後の履歴から「どの run の最後の回答か」を確かめる規則まで新しく持つことになる。

### Decision 4: 対象 change は step gate 付きの小さな入力観測で決める (A-3)

- **選択肢**: (a) `input` を購読し、stepStartedByInput で開いた入力を `parseCommandInput` の第 1 引数から取り、runId を鍵に保持する (採用。`harness/intent/target.ts` と同じ型)。CLI は書き込み時に毎回解決して跨がない。(b) intent 追跡器 (`IntentTargetTracker`) をレビューにも使う。(c) 引数が無いとき `openspec list --json` で単一 change を選ぶ。
- **理由**: (b) の tracker の gate は `STEP_NAME_OPSX_PROPOSE` で、観測対象も `intent.md` のパスでありレビューでは意味がない。(c) はレビュー skill 自身の挙動 (会話から特定・1 件なら自動) に任せるため、HTML が別の候補則を持つと review.html とレビュー本文が別 change について語ることになりうる。採用策は「第 1 引数に書いた名前」だけを見、CLI が答えなければ書かず 1 回通知する (spec のとおり)。第 1 引数の後ろにほかの引数が続く入力 (`--store <id>` など) も対象を決めない — 引数が 1 つだけの入力だけを認める境界で、store を指名したレビューを既定ルートの同名 change に落とさない。
- **対価**: input の購読が 1 本増える (`extension-degradation.test.ts` の購読数更新)。解決は既定ルートだけで、引数が 2 つ以上ある入力はページを作らない — store を指名したレビューは対象未解決の通知だけを受け、HTML を失う (store の完全対応は次の候補 X-1)。
- **撤回条件**: レビューの step が `continuing` になったとき、または同じ入力観測を必要とする 2 番目のページが出たら、`harness/` 内の共有の入力追跡に寄せる。store 指定のレビューも対象にするときは、skill の収集した store id を受け取る入口を追加する (今のところ意図しない)。

### Decision 5: Q-n・R-n の取り出しは生成側 (TS)、ブラウザ側は固定データの描画と `paste.js` の組み立てだけ (A-6, A-7, A-8)

- **選択肢**: (a) `review/html.ts` がレビュー結果 Markdown から「利用者の判断事項」の Q ブロックと機械的 R-n 抽出を生成時に行い、埋め込み JSON は構造化済みの questions・mechanicalRs とラベルやコマンド word などの製品語だけを運び、レビュー全文と `intent.md` の本文はエスケープ済みの `<pre>` に書く (同じ内容を JSON と `<pre>` の両方に入れる二重の埋め込みにしない)、ブラウザは radio 描画と `buildReviewText()` の呼び出しだけする (採用)。(b) Markdown 全体をブラウザへ入れ、Q 抽出もブラウザ側 JS が行う。(c) 生成側抽出 + ブラウザ組み立ての両方を 1 つの .js に置く。
- **理由**: 抽出規則 (見出し `### [Q-n] …` と行頭 `- 選択肢:` 以下の番号付き行 — SKILL.md の 1.3 で固定される形) は product 側 code として bun test で確かめる方が、HTML 内 JS より検査が安い。b は抽出バグがブラウザでしか見えなくなる。c は intent で d-verify2 W-3 が禁じた「製品文字列をブラウザ側ファイルに置く」形へ倒れる方向と同じ面を持つ。コマンド名・固定文・フェンス長は `constants.ts` から埋め込み data 経由で渡す (paste.js 自身は製品文字列を持たない、intent の paste.js と同じ規律)。
- **取り出し範囲**: Q は `## 利用者の判断事項` 節の `### [Q-n]`、R は `## 指摘` 節の `### [R-n]` だけから拾い、フェンスの中と他の節にある同形の見出しは読まない (スキルの delta が同じ規則を宣言する)。選択肢はその Q の `- 選択肢:` 欄の中の番号付き行だけで、他の欄 (判断材料など) の番号付き行は選択肢にしない。R は `- 判断:` の値が `機械的` と一致するものだけを機械的にする (部分一致にしない)。R では `- 判断:`、`- 対象:`、`- 修正の方向性:` を使い、Q では `- 推奨:` が無くても Q 自体を残す。フェンスは開始マーカーの種類 (`` ` `` と `~`) と長さを覚え、同じ種類で同じ長さ以上・行頭 3 つまでの空白と行末の空白を許す行で閉じる。
- **回答の採り方**: 選択肢のある Q は「自分の案」が選ばれているときだけその自由入力を使い、選び直したあとの前の案は落とす。判定は `paste.js` (純関数) 側で行い、HTML 側は radio の現在の値をそのまま渡す (同じ規則を描画と組み立ての 2 箇所に置かない)。
- **対価**: 抽出と SKILL.md 出力の対応が test fixture として要る (選択肢付き Q × 2、無し Q、`</script>`・バッククォート・改行入り)。SKILL.md の出力を書き換えると fixture が古くなる (レビュー本文側の変更は本変更のスコープ外、A-9 の 1 行分だけ)。
- **撤回条件**: 抽出を待たずにブラウザ側で完結する必要がある場合 (オフライン生成?) でも (b) へ移さない。移す判断が出るのは review.html を model に書かせる場合だけで、それは本 change の前提 (run が自分で書いた results) とは別の product になる。
- **足さない案で失う挙動**: (a) をやめると選択肢が取り出せず全 Q が「自分の案」自由入力だけになり、「選択肢を選ぶ」操作 (A-7) が成立しない。

### Decision 6: intent.md の未決事項の解消 (提案時に決めるべきだった 3 点)

- 配信要件の所属: サーバーの実装は `harness/intent/serve.ts` に置いたまま、挙動仕様は新 capability `opsx-review-html` (取得・レビュー側は起動しない) に置き、opsx-intent には矛盾する列挙 (他のファイル名は 404) の修正と、レビューページが意図ページと同じ規則で返ることを示す Scenario 1 件を置く。意図編集 HTML が起動主体のままなので、A-4「既存のサーバーが `review.html` にも答える」は「意図ページが既に開いた待ち受けが、同じ規則でもう 1 個のファイル名に答える」になる (intent.md は成果物に含れないので変更しない)。
- SKILL.md の選択肢の番号付き行の反映先: 「推奨と選択肢の形」(選択肢の形そのものを定める要件)。選択肢の中身・順序の規則が置かれている場所であり、「レビューレポートの出力」は節の一覧索引なので不適。(A-9)
- 抽出の実装場所: Decision 5 のとおり生成側。

### Decision 7: 同じ責務だけを `shared/` に寄せる (Q-3)

- **選択肢**: (a) 最終回答の抽出と、O_NOFOLLOW で通常ファイルを開く読み書きを `shared/` に置き、`verify/register.ts`・`harness/intent/serve.ts`・`harness/review/` の 3 箇所が同じ部品を使う (採用)。(b) review 側に写す。(c) 何も共用せず、レビュー側だけ既存の seam を読む。
- **理由**: ARCH-DUP は基数 0 の ratchet なので、serve.ts と 10 行以上同一の本体を書くと新規の群として検査が落ちる (b)。`shared/` は `registry:layer-members` に既にあり、harness・verify 両方から見える唯一の置き場。verify が自分の最後の assistant メッセージを読む手順とレビューが必要とするものは同じ責務で、Decision 3 の (c) と違って公開 seam を新たに増やさない。
- **対価**: `verify/register.ts` と `harness/intent/serve.ts` を触るので、検証と配信の既存テストの回帰確認が要る。共用部品の API が両方の呼び出し形を満たすかの確認も 1 件。読み取りは「開けない・通常ファイルでない・読めない」をまとめて undefined で返すので、レビュー側は `intent.md` を読めない失敗も欠位と同じ「intent.md なし」として扱う (区別する戻り値は増やさない)。
- **撤回条件**: 共用部品が 2 箇所以上の別要求で枝分かれしたら (片方だけのオプションが積もり始めたら)、その箇所は自分の呼び出し側に引き戻してよい。ただし引き戻しは同じ検査を 2 本に増やすので、ARCH-DUP の基数の変更として扱う。
- **足さない案で失う挙動**: (c) は検証側の最終回答抽出と別の実装がレビューに増えることを受け入れ、10 行未満の小さな部品に絞る。代わりにレビュー側は読み書きのガードを自分で持つことになり、リンクを追わないという規則が 2 箇所に散る。

## Risks / Trade-offs

- [Risk] レビュー結果が spec が固定する形 (番号付き選択肢、`### [Q-n]`) からずれて抽出が空になる → Mitigation: 選択肢の無い Q は「自分の案」だけを出すことを spec で要求済み (Decision 5)、抽出失敗は Q の欠落ではなく降格、HTML 生成自体は常に走る。
- [Risk] `agent_end` の最後の assistant メッセージがレビュー本文と異なる run を映す (境界間の別 run) → Mitigation: capture は `agent_before_settle` が記録した runId と同じ run のものだけを使う。settle までに別 run が始まれば slot は上書きかクリア。
- [Risk] レビュー全文 (指摘・判断材料・変更の情報) が配信で広がる → Mitigation: 配信面は意図編集 HTML と同じで、待ち受けは意図ページを書いた run のときだけ起こる (レビューは起こさない)。意図本文も同じ change ディレクトリに有り同じ URL 規則で読まれるため、レビューだけが開くわけではない。狭めたいときは `SPIRITS_INTENT_HTML_ADDRESS` で待ち受け自体を絞る。
- [Risk] 書き込みと読み取りがリンクを追って外へ行く → Mitigation: 開きは `O_NOFOLLOW` + 通常ファイル判定を共用部品 (Decision 7) で行い、既存のシンボリックリンクなら書かない。`intent.md` がリンクなら「intent.md なし」扱い。
- [Risk] 書き込みの途中で失敗したときの既存 `review.html` の中身、その位置に通常ファイル以外が置かれている場合の結果、および `review.html` が別のファイルとハードリンクで実体を共有している場合にその共有先に及ぶ結果は保証しない (意図編集 HTML と同じ) → Mitigation: 保証しないことを spec に書いておき、一時ファイルを作って差し替える仕組みは入れない。第三の書き込み経路とそれに付随する rename・cleanup の分岐が増えるほうが高い。`intent.md` が読めない失敗も「なし」として表示する (区別するための分岐を増やさない)。
- [Trade-off] Q 回答の構造は review.html 完結 (保存なし・ページ reload で失う) → 依頼のやらないこと (localStorage 禁止) と同じ判断。長い判断は「自分の案」欄を下書き欄として使う。

## Migration Plan

1. `harness/review/` を追加し、entry に `optional("review html", …)` として登録する (失敗時の縮退は intent と同じ — その機能だけが消え run は変えない)。
2. SKILL.md の version 1.2 → 1.3。同梱ツリーの配布ファイルの内容が変わるので、バンドル側の digest 検査と manifest が追従する (既存の bundled-skills テストが追跡)。
3. ロールバックは (1) `SPIRITS_INTENT_HTML_ADDRESS` を到達不能なアドレスに変えて配信を止める (両方のページが同時に読めなくなる)、(2) entry の `optional("review html", …)` とその購読を外す、の順。意図ページ側 (`harness/intent/html.ts` の既存挙動、共有サーバーの待ち受けと拒否規則、`/spirits-intent-apply`) は変えない。
4. 共用部品 (Decision 7) を引入したことで `verify/register.ts` と `harness/intent/serve.ts` が変わるため、レビュー機能を切っても両ファイルは新しい。戻すなら共用部品ごと revert すること (片方だけ消すと ARCH-DUP の基数がずれる)。
