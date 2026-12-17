# Design

## Context

See proposal.md - Why. 既存の足場:

- ステップの間だけ `before_agent_start` の `event.systemPromptOptions.sections` に節を足す形は 2 か所にある。`harness/intent/prompt.ts` (opsx-propose のステップ名でゲート) と `verify/prompt.ts` (検証ステップの系列でゲート)。失敗の型の供給はこの形に沿い、3 つ目の同じ形のハンドラは新規ディレクトリを作らず既存の `src/harness/openspec/` に置く。
- レポート保存は `verify/save.ts` の `createReportSaver` と、tool 経由 (`saveThroughTool`) と自動保存 (`writeRunReport` → `writeDeepReport`) の 2 経路。両方の成功 (change を拒否されて fallback の directory が受けた場合を含む) は run が終わるとき既知なので、記録は保存の瞬間ではなく run の完了境界で、その成功分を 1 度ずつ反映する。
- 保管ファイルの行とレポートの「### 失敗の型」節の読み取りは、CRLF とフェンスに対応済みの `shared/markdown-sections.ts` を使う。
- `/spirits-apply` の塊 briefing は `commands/apply-prompt.ts` が固定分 (Project context → intent → proposal → design → specs) を組み立てる。失敗の型はプロジェクト由来のファイルなので、依頼どおり config.yaml context と同じ扱いで固定分に足す。
- 層: `harness`・`commands`・`verify` は兄弟 (`docs/architecture/convention-registry.md` / registry:layers)。3 兄弟が読む保管の読み書きと選択は `shared/` に置き、接続は `index.ts` の wiring が行う (intent prompt と markdown-sections の先例)。

## Goals / Non-Goals

**Goals:**
- 保管 1 ファイルの形式・更新・選択を 1 モジュールに集約し、4 つの利用点 (propose / review / apply step / deep names) と 2 つの記録点 (tool save / auto-save) から重複なく使わせる。
- 既存の保存・要点表示・nudge・判定の経路を 1 行も変えない (記録は成功保存のうしろに足すだけ)。

**Non-Goals:**
- notes.md / spirits_memory への統合、型の自動統合・削除、config.yaml rules への昇格 (依頼のやらないこと)。
- run 終端要点 (`verify/digest.ts`) への節追加。
- `--store` 指定検証・通常モード・既定 verify の記録対象化。

## Decisions

### Decision 1: 保管は ` | ` 区切り 5 項目の素の行、表でも frontmatter でもない
形式 `<名前> | <工程> | <避け方> | <change 名一覧> | <日付>`。依頼の既定 3 行がこの形そのもの。Markdown 表にするとヘッダ行と整列が加わり、「更新する行以外は変えない」書き換えが壊れやすい。frontmatter は 1 文件 1 形式で向かない。読み取りは 5 項目に割れない行をただ捨てる (決定 8 参照)。代替: Markdown 表 — 人間編集では親切だが、行の置換が表全体整形になり他行不変の規則と揉める。却下。継ぎ目を足さない案がこの素行そのもの。撤回条件: 形式を変えたくなるときは既存保管の移行を伴う別の変更が要り、この change ではやらないこと。

### Decision 2: 同一行の名前照合は trimmed 完全一致、日付は毎回更新
同じ名前行があれば避け方と工程は据え置き、change 集合に無い change 名を足し、最後に出た日はその保存の日付へ更新 (同じ change の 2 回目でも日付だけ進む。回数は change 名の数なので増えない)。正規化 (全角/半角・かな表記ゆれ) はしない — 一致規則が曖昧になると「新しい名前」の水増しが止まらず、名前選びはレポート側 (既存名をそのまま使う) に任せるほうが安い。代替: Unicode 正規化込み照合 — 誤マージの検査が新規則になり利益に対して重い。却下。

### Decision 3: 供給モジュールは `shared/failure-patterns.ts`、ステップ節の登録は既存 `harness/openspec/`
行の解析 (保管 5 項目とレポート 4 項目)・選択 (工程フィルタ → 日付新しい順 10 → 回数 (change 名数) 多い順最大 5)・マージは harness / commands / verify の 3 兄弟が読むので shared。節を組み立てる `before_agent_start` handler は新規ディレクトリを作らず既存の `src/harness/openspec/` に置き、ステップ名でゲートする (opsx-propose と sprt-opsx-review-change は intent の単一ステップゲートの形に沿う)。opsx-apply は briefing の無い run だけ独立節を受け、`/spirits-apply` の塊 (既存 `briefing()` のある run) は固定分だけに入れる。同じ run への供給は各入口 1 回で、二重にしない。sprt-opsx-verify-deep は名前一覧だけを渡す (工程・件数で絞らない)。`commands/apply-prompt.ts` は shared の選択関数を直接呼び、配線が渡すのは解決済みのプロジェクトルート (決め打ちの walk-up でなく既存の OpenSpec CLI 解決の root) だけ。10/5 選定を共有するのは 3 工程の独立節 (opsx-propose、sprt-opsx-review-change、briefing のない opsx-apply) と `/spirits-apply` の塊の固定分であり、深い検証の名前一覧はそれを通さない (読める行の全件)。代替: verify 配下に置く — commands と harness が verify を import することになり layers 規則に反する。却下。継ぎ目を足さない案: 解析・選択・マージを呼び出し側ごとに持つ (3 箇所に同一規則が重複)。対価: 共有モジュール 1 で利用点 (propose / review / apply step / deep names / apply 固定分 / 記録マージ) を揃える。撤回条件: 利用点が 2 を下回ったら解析・選択を呼び出し側へ移す。

### Decision 4: 記録は保存時に保持し、run の完了境界で 1 度ずつ反映する
保存の瞬間には何も書かず、成功した保存 (tool save の `onSaved`、自動保存 `writeDeepReport` の `written`。change が拒否して fallback が受けた分を含む) の本文を run ごとに保持する (`pendingRecords`)。run の完了境界 (`agent_settled` で中断なし・outcome settled) が揃った時点で、対象が pinned、`pin.storeId() === undefined`、`- モード:` が再検証を確認し、保持した各本文の実節 (フェンス外の `### 失敗の型` の行だけ。同名見出しと行の引用は読まない) から保管へ 1 度ずつ反映する。保存直後に中断した run と error の run は保持を捨てて記録しない。レポート保存自体のタイミング (agent_end の書き込み) と既存の autoSaved / modelSaved / pendingDisplay の意味は変えない。代替: 保存の成功地点で直接書く — 保存後に取り消された run が保管へ残り、正常終了の確認が保存経路ごとに散る。却下。

### Decision 5: 読み取りは対象 run 毎の非同期 read、キャッシュしない
step の `before_agent_start` ごとに `readRegularTextFile` で読む (`harness/intent/prompt.ts` がスキルファイルを毎回読むのと同じ)。run の単位の読み直しなので、ある run の記録は次の対象 run から効く。これが段差の実態で、同じ run 中に効かせる仕組みは足さない。代替: セッション開始時の 1 回読み — `/reload` まで編集も記録も一切効かず、段差がセッション全体に広がる。却下。

### Decision 6: 保管の更新は read → merge → `writeRegularFile` の全文書き換え、不在だけを新規作成扱い
`shared/regular-file.ts` の既存 API を使う。記録時は不在 (ENOENT) だけを新規作成扱いとし、既にあるのに開けない場所 (リンク・通常ファイル以外) では一切書かず失敗を伝える — 利用者の書いた保管を消す経路を作らない。開けることができた原本に対してだけ、対象行を変えた内容を完全に組み立ててから writeRegularFile で置き換える (「更新する行以外は変えない」)。書き込み途中の失敗への仕組みは足さない (通常の使い方で起きない構成)。保管の位置は既存の OpenSpec CLI 解決が示すプロジェクトルートの `openspec/` 直下で、レポートが fallback に保存されても同じ解決済みルートを使い、その外へ出る経路は開かない。同一ファイルへの並行マージ (2 セッションが同じ瞬間に別の change を保存) は last-write-wins で 1 つの型反映が失われる。単一ユーザのセッション数では起きる頻度が低く、ロックファイルは新しい層と仕組みを増やす依頼のやらないことに触れる。知らせは既存の tell の形 (interactive: `ctx.ui.notify`、非対話: stderr) を使う。代替: `appendRegularFileLine` だけの追記 — 既にある行の日付更新ができず選択順が狂う。却下。

### Decision 7: 定数
`constants.ts` (プロジェクト全体) に置く: 保管ファイル名 `FAIL_PATTERNS_FILE_NAME = "failure-patterns.md"`、レポートの節見出し `### 失敗の型`、ステップ節のセクション名 `spirits_failure_patterns` とその見出し、塊の固定分のための英語のブロック見出し `Failure patterns` と英語の注意文 3 文 (既存要件「指示文と出力の言語」が塊の説明分を英語と決めている)。shared/failure-patterns.ts の file-local: 項目区切り `" | "`、保管 5 項目・レポート 4 項目、日付 10 と回数 5 の上限 — 解析と選択の共有モジュールだけが使い、他のレイヤはそれを読まない。塊のブロックでは product が付ける見出しと注意文だけ英語で、保管された型名と避け方は原文のまま並べる。項目区切りは名前自体に `|` を含めない制約としてドキュメント化する (含む行は読めるが名前一致に使わない)。

### Decision 8: 壊れた行は読み捨て、ファイルごと止まらない
Decision 1 と同じ規則の裏面。人間がヘッダ・説明・メモを書ける余地を残す (seed ファイルも先頭に `# 失敗の型` 見出しを 1 行持つ)。代替: 壊れ検出で記録を停止 — 1 行の typo が以後の全記録を止め、知らせずに効かなくなるので悪い。却下。

## Risks / Trade-offs

- [同じ型の名前が表記ゆれで分裂し行数だけ増える] → 供給節が既存名を一覧として毎 run 見せており、SKILL.md 側は「既にある型名をそのまま使う」を要求 (spec sprt-opsx-verify-deep)。統合は手編集に任せる (自動統合はやらないこと)。
- [全文書き換えの同時マージで 1 反映が失われる] → Decision 6。起きても次の再検証記録と同じ change 名なら復活でき、レポート本体が正の証として残る。
- [節がレポートのどこに出るか (フェンス内引用 vs 実節) の取り違え] → `shared/markdown-sections.ts` の fence-aware 走査で `### 失敗の型` の body を取り、引用された見出しは content になる (template 引用の先例)。
- [supply 節が長くてプロンプトを太らせる] → 10 件窓 × 最大 5 件の名前+1 文だけ。深い検証は名前のみ。
- [auto-save の本文には「### 失敗の型」が無い run (通常モード・節なし)] → 何もしない。記録ゲートは spec 側で明文化済み。

## Open Questions

- (なし — intent.md の未決事項 3 件は Decision 1/2/8 で決めた。)
