# Design

## Context

2 箇所の run 終端表示が対象である。

- 検証: `verify/transcript.ts` が `agent_before_settle` で保存受受 (`register.ts` の `pendingDisplay`、最後に保存成功したパス) を取り、読み戻した全文を `spirits_verify_report_transcript` entry に載せる。renderer は `expanded` を無視して常に全文を描く (`intent.md` 表示と同じ)。保存受受は run 識別子ではなく境界の消費で run 単位になる (2026-12-12 show-verify-report-at-run-end、design Decision 3・5)。
- レビュー: `harness/review/html.ts` の `registerReviewHtml` が `input` → `agent_end` → `agent_before_settle` → `agent_settled` の 4 境界で正常終了 run の最終回答 (slot) をTrackingし、change 名が決まれば `review.html` を書き、決まらなければ通知だけ出す。Q・機械的 R の読み取り (`parseReviewQuestions` / `blocks`) はここに既にある。

ホストの既製事実 (固定 Pi 1.10.0 の dist で確認): カスタム entry を載せる `CustomEntryComponent` は `setExpanded(expanded)` で rebuild し、renderer は `EntryRenderOptions = { expanded, keyText, keyHint }` を受ける。`toggleToolOutputExpansion` (Ctrl+O) は chatContainer の子であるカスタム entry にも同じ展開状態を渡す (`dist/modes/interactive/components/custom-entry.js`、`interactive-mode.js` の `setToolsExpanded`)。したがって展開操作による切り替えは新しい仕組みなしに効く。

同じ dist から読み取れる 2 つの限界が、表示規則の条件を決める。

- `addCustomEntryToChat` は生成した component に `setExpanded(this.toolOutputExpanded)` を呼ぶ。つまり**ブロックが作られる時点で既に展開操作が効いていれば、そのブロックは最初から全文で描かれる**。折り畳み時の要点は「追加時に折り畳み状態だったブロック」に限り効く。
- 再開時の描画は `renderInitialMessages` → `buildContextEntries()` の対象から作られる (`interactive-mode.js`)。`buildContextEntries` は最新の compaction より前の保持対象外の entry を含めないので、**圧縮で描画対象から落ちた entry は resume / `/reload` で復活しない**。

## Goals / Non-Goals

Goals: 深い検証のブロックは折り畳み時に要点・展開時に全文、既定の検証のブロックは今の全文表示のまま。レビューは正常終了 run の最終回答の後ろに要点 entry を 1 回。要点は本文からの機械的抜き出しで、節Structureの走査と固定順のみ。

Non-Goals: 保存規則・連番・督促・自動保存・中断/失敗 run の表示の変化 (verification-report-saving の他要件は不変)。review.html・intent.md・RPC/JSON/print の出力の変更。スキルの出力項目・書式・判定規則の変更 (sprt-opsx-verify-deep の表示所在の説明文のみ)。新しい層・設定・コマンド・外部依存。折り畳みの新規機構 (host の展開操作そのものを使う)。

## Decisions

### Decision 1: フェンス対応の節走査とレビュー報告の読み取りは `shared/markdown-sections.ts` へ寄せる

レビュー `harness/review/html.ts` の `contentLines` / `closesFence` / `FENCE_START` / `FENCE_END` (引用の中の `###` を無視する走査) に加えて、`sectionLines` / `blocks` / `fields` / `optionTexts` と、それを使う `parseReviewQuestions` / `parseMechanicalFindings` を `shared/markdown-sections.ts` へ移し、html.ts は import に切り替える (挙動不変・既存テストの import 元のみ更新)。検証の要点 (`verify/digest.ts`) も同じ読み方を使う。

**元の文字列を切れる形にする**: 現状の `contentLines` はフェンスの内容ごと捨てるため、節の範囲が分からない。shared の走査は**見出しの位置 (号) をフェンスの外側だけで検出し、本文は元の改行付きのまま返す** (既存の Q・R 解析は従来どおり引用の中の `###` を無視する)。これで `### 修正指示` の下の `~~~text` ブロック (実測 `d-verify1.md:147` 以降、2296 文字) を**原文から切り出して**要点の末尾へ移せる。フェンスの内容ごと捨てる読み方をそのまま使うと、貼り付け用の修正指示が丸ごと消える。

**双方向 import を作らない**: 移設するのは循環回避が本体の理由である。`parseReviewQuestions` を `html.ts` に残したまま `digest.ts` が呼ぶと、`registerReviewHtml` (html.ts) が要点生成を呼ぶ辺と組になって同一層内のファイル循環 (`ARCH-CYCLE`) になる。前例は `shared/intent-document.ts` で、`harness/intent` と `commands/intent-apply` の両読者に同じ shape を渡している (レビュー html 変更の design Decision 11)。

代替: verify 側に走査を書き直す (ARCH-DUP の基準値を動かし、フェンスの閉じ規則 = CRLF 処理を含む真理源が 2 つになるため採らない)。html.ts に置いたまま `digest.ts` が import する (`ARCH-CYCLE`)。検証とレビューは兄弟層であり互いに import しない (正本の層表) ので、shared 経由でしか会わない。

対価: 上記の真理源 2 つ (走査と `- key:` / 選択肢の読み) を 1 つに減らす。解消する既存箇所は `harness/review/html.ts` の該当 helper と、それを写す計画になる `verify/digest.ts` の走査である。

撤回条件: shared の利用者が増えすぎた (3 つ目以降) ・レビュー報告と検証レポートで読み方が分かれて片側が折れる場合は、使っている側に引き取って shared を戻す。

### Decision 2: 検証 entry は 1 型のまま data に要点を添える

`VerifyReportTranscriptData` に `digest?: string` を足す。renderer は `digest` が在って `expanded` で無いとき要点を、それ以外は全文を描く (現状の既定 series と、`digest` を持たない旧セッション記録は自動的に全文)。

代替: 要点を別 entry 型にする。旧記録の描画が型名で分かれ、resume のたびにどちらの renderer か決める照合が増える。1 型 1 renderer で data の有無が series 差を持つ。

対価: 新しい entry 型とその renderer を増やさずに済む (`registerVerifyReportTranscript` の登録 1 本、`renderVerifyReportTranscript` 1 本のまま)。

撤回条件: `digest` 無しの旧セッション記録を描く必要が失われたら (全セッションが新しい版以降)、series で型を分けることを検討する。

### Decision 3: 保存受受は系列を持って渡る

`takeSavedPath(): string | undefined` を `takeSavedSlot(): { path: string; deep: boolean } | undefined` に変え、`register.ts` は window の `series === VERIFY_REPORT_AUTO_SAVE_PREFIX` (d-verify) を添えて渡す。

代替: 受受は path のまま返し、`verify<N>.md` / `d-verify<N>.md` のファイル名prefixを見る。保存系列は saveWindow の唯一の真実であり、名前文字列の再解釈は別の真理源を作る (tmp 名・fallback 名で形が変わる)。

対価: 表示側が file 名から系列を推す分岐が増えない。

撤回条件: 保存の series が表示側で不要になる (既定 series も常に要点を描く) なら `{ path }` に戻す。

### Decision 4: 検証の要点は保存時ではなく表示時に作る

`agent_before_settle` で読み戻した本文から `verify/digest.ts` (新ファイル、`spirits:verify` 層内) が作り、entry の data に全文と要点の両方を載せる。

代替: 保存時に作る。保存から表示のあいだに file が変わらない保証はなく (spec は読み戻しを要求する)、表示が自分の入力を自分で読む方が順序が 1 つ少ない。

対価: 保存経路 (`register.ts` の save tool) は要点を知らずに済み、run 境界の 1 回の読み戻しから両方の描画材料を作る。

撤回条件: 保存本文をメモリから描く形 (読み戻しをやめる) になったら、その本文から要点を作る。

### Decision 5: 要点は Markdown の合成文であり、見出し・順序・省略規則は固定順の抽出のみ

深い検証 (`verify/digest.ts`)。SKILL の出力書式に沿って、Decision 1 の shared 走査 (見出しはフェンスの外側だけで検出し、本文は元の文字列として切る) で次の節を探す: `### 判定` / `### 指摘` (下位の `#### CRITICAL` `#### WARNING` `#### SPEC` `#### SUGGESTION`) / `### 判定に数えない指摘` / `### 未検証の項目` / `### 次の手順` / `### 修正指示`。構成順は spec 同一: 判定 → 「判断: 利用者の判断が要る」SPEC (entry の見出しと、その本文に書かれた問い・選択肢の行をそのまま。レビュー用の `- 選択肢:` 番号形式は要求しない) → CRITICAL・SPEC・WARNING・未検証の 1 件 1 行 (ID と見出し文。`**[C-1] …**` の括弧内 ID と、続く要約。取れなければ ID のみ) → SUGGESTION と判定に数えない指摘は件数 (`- SUGGESTION: N 件`) → 次の手順 (本文をそのまま) → 修正指示の全文 (`### 修正指示` の元のフェンスを含む本文)。判定または `### 指摘` が見付からなければ要点を作らず entry は `digest` 無し (= 今の全文表示)。

レビュー (`harness/review/digest.ts`)。`## 総評` の本文 → `parseReviewQuestions` の Q (問いと全選択肢をそのまま) → `## 指摘` の全 R を 1 件 1 行 (ID・title の `|` の前の重大度・`- 問題:` の値。「問題」が無ければ **ID のみ**)。総評または指摘の節が無ければ entry を追加しない。

d-verify1 の追改で決まった 2 点。検証の entry 区切りは **先頭の ID 行だけ** (`  - 場所:` や Markdown リンクは上の entry の内容であり、それ自体を entry にしない)。`判断:` の照合は Markdown 強調を除いた値で行うので `判断: **利用者の判断が要る**` も同じ entry と分かる。要約は entry 自身の太字の閉じ（ID の後ろで最初に見付かる `**`）で切り、見出し内のコード span の `*` では打ち切らない (C-1・C-2)。行の末尾まで探すと、同じ行の後半に別の強調対を持つ entry で entry の本文が要約へ入り込む。その水増しは 2500 文字予算を超えて WARNING の個別行を統合行へ潰すので、閉じは先頭から探す (d-verify2 C-1)。レビューでは統合対象を「問題」の有無で見ず、major と minor が読み取れる entry をすべて 1 本の統合行へ入れる。ID のみの行は統合しない要点の形である (S-1)。

代替: 各 layer の既存ファイルの中で直接組み合わせる (Decision 1 の循環と、run 境界の処理と抽出規則が同一ファイルに混ざる)。モデルに要約を書かせる (intent「やらないこと」)。

対価: 抽出規則を 1 ファイルに置き、spec の順序どおりの case を 1 箇所でテストできる。

撤回条件: 片側の要点生成が別の表示 (例: ツール結果行) に移るなら、その layer に引き取る。

### Decision 6: 2500 は要点本文の文字数 (`String.length`)、統合は 1 段階

予算 `DIGEST_CHAR_BUDGET = 2500` (constants.ts)。**測るのは digest が返す合成文 1 つ**で、ブロックの見出しと保存先パスの行は数えない (見出しには絶対パスと change 名が入るため、測る文字列に含めると予算がファイルの場所依存になる)。深い検証は `### 修正指示` の本文も数えない。超過時に統合するのは規定済みの 1 種だけ: 検証は WARNING の 1 件 1 行を `- WARNING: N 件 (W-1, W-2, …)` の 1 行へ、レビューは Major と Minor を同一形式の **1 行**へ。統合後も超えれば切らずに出す (追加の段階なし = 挙動が 2 段に分かれるテストを足さない)。判断が要る SPEC・Blocker・判定・未検証・総評・Q はどの段階でも省かない。

境界は 3 本で測る: 2500 以下 (統合なし) / 超過 → 統合で収まる / 統合後も超過 → 切らずに出す。

### Decision 7: レビュー要点は review.html の境界を共用し、別 entry 型で登録する

`registerReviewHtml` の slot 追跡 (input/agent_end/before_settle/settled) を拡張し、`agent_settled` の正常分支で (a) `changeName` の有無と無関係に `review.answer` から要点を作り `spirits_review_digest_transcript` を appendEntry、(b) その後に既存の HTML 経路 (通知含む) を進める。要点は別 renderer・別型。同一 listener を共有する理由: slot と「正常終了 run」の判定が review.html と完全に同じで、二重の数えは run あたり 1 本の規則を壊す。別の `registerReviewDigest` に切り出す代替は subscription 8 本と同じ状態の二重管理になるため採らない。

**entry 層の登録を増やさない**: proposal が挙げていた `src/index.ts` の `optional("レビュー要点")` は作らない。既存の `optional("review html")` の中に収め、追加の registration boundary を増やさない (規則 4)。要点生成の失敗 (節找不到含む) は entry を増えないだけで、HTML 経路も run も変えない。要点の `appendEntry` は HTML 書き込みとは**別の try で包む** (throw しても `writeReviewPage` が進む)。renderer の登録そのものが throw したときは既存 layer と同じ扱いで `review html` が退化する。

撤回条件: slot の条件が review.html と食い違う (例: 正常終了の判定が別になる) なら共有をやめ、専用の listener を決める判断を新しく design に書く。

### Decision 8: 描画は現状の `Box` + `Text(見出し + 保存先)` + `Markdown` の形を保ち、展開時の本文も制御文字を無害化

深い検証の見出し行は折り畳み時に `検証レポート <path>（展開操作で全文）`、展開時は現在の `検証レポート <path>` と同じで、両者は同一の無害化済み path を使う (d-verify1 C-3)。レビュー要点は `レビュー要点 <change 名 or 無し>` で、展開操作では変わらない (最終回答が既に画面にあるので 2 度目の全文は出さない; review digest の renderer は `expanded` を無視する = intent.md 表示と同じ既定)。要点の 1 件 1 行はテーブル本文を写さず ID と要約の行だけ。深い検証の「次の手順」は見出し下の本文をそのまま (d-verify1 で約 6 行)。

**無害化は両方の本文と外部由来の見出し値にかける**: 展開時の全文は現状どおり `escapeTerminalControlChars(content, { keepNewlines: true })`、折り畳み時の要点本文も同じ処理を通す。レビュー要点は `## 総評` の本文と R の要約が外部由来の Markdown であり、見出しの change 名は解決前の入力文字列、深い検証の見出しの path は CLI の答えである。いずれも定数 (見頭の文言) を除いて `escapeTerminalControlChars` を通してから描く。折り畳みの要点本文だけ、その前に CRLF を LF へ揃える: 修正指示のフェンスを貼り付け材料として保つ約束は、各行末に可視の `\x0d` を出してよい意味ではない (d-verify1 C-4)。entry data と保存ファイルは無変更なので、展開時の全文描画は今までどおりである。

### Decision 9: sprt-opsx-verify-deep SKILL.md の表示所在の文を実態へ改め、frontmatter version を上げる

「TUI では run の終端に保存先ファイルの全文が別ブロックとして出る」を深い検証の実態 (要点が出て、展開操作で全文) に合わせる。指示 (保存先行・再出力禁止) は不変。レビュー SKILL.md は表示を述べていないので触らない。frontmatter の版は 1.15 → 1.16 (表示所在) → 1.17 (判定と指摘の節が無ければ要点を作らず全文のまま、の一句) と上げる。

## Risks / Trade-offs

- [要点抜き出しがレポートの書式逸脱に脆い] → 節不在時の劣化は仕様済み (検証は全文、レビューはなし)。1 件の解釈失敗は ID のみ行で沈黙しない。
- [深い検証の展開操作はツール出力全体の展開と連動する (host 既定)] → blocks 内の他 entry も展開され、長い d-verify の full 表示が画面に戻る。対価として受け入れる (意図的な expand であり、仕様「全文は今までどおり残す」の形)。
- [レビュー要点が HTML と同じ slot を読むため、HTML 層が未登録の run では要点も無い] → spec opsx-review-html の対象 run 定義と同じ集合であり、追加の不整合なし。
- [d-verify1 型の長い要約では 2500 が危うい] → 統合段階で収まることを fixture テストで測り、収まらない形は「切らずに出す」で仕様が保証する。
- [見出しを数えないため、要点本文が 2500 でも画面の行数はそれを越える] → 受け入れる。絶対パスと change 名で予算が動くのを避け、測る単位を digest 本体に固定する。

## Migration Plan

設定も持久データも無い。セッション記録の旧 `spirits_verify_report_transcript` entry (digest 無し) は全文のまま描かれ、新しい入りを同じ型が両方描く。レビュー要点は新 entry 型なので旧セッションに存在しない。**規約正本 (`registry:layer-members`) と baselines の変更は無い**: 新規ファイルは `packages/spirits/src/verify/`・`packages/spirits/src/shared/`・`packages/spirits/src/harness/review/` の既存登録prefixに収まり、循環 0・重複基数 0 もそのまま通る。ロールバックは登録戻しのみ。
