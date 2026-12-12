## 検証レポート: add-intent-edit-html

### サマリー

| 観点 | 状態 |
|------|------|
| 完全性 | 22/22 タスク完了 (`remaining=0`)、14 要件 (ADDED 13 / MODIFIED 1) すべてに実装の証拠あり |
| 正確性 | 14/14 要件をコードへ対応付け、38 シナリオのうち 36 を bun test で直接固定、2 はレビュー側の既存挙動経由の間接カバー |
| 一貫性 | 設計 12 Decision すべてに準拠、層規約・縮退・配布物の約束も維持。成果物側の記述と実装のズレ 3 件を警告として指摘 |

重大 0 件 / 警告 4 件 / 提案 4 件。スキップしたチェックはなし (タスク完了・仕様範囲・要件実装マッピング・シナリオの対象範囲・設計の遵守・コードパターンの一貫性の 6 チェックすべてを実行)。

### 再計測した証拠 (この検証で実際に実行)

- `bash scripts/test-clean-env.sh check test` → `check` 報告 0 件、`test` **1990 pass / 0 fail** (8933 expect、140 files、118.71s)、summary 行 `ok - all suites passed with no spirits or pi variables in the environment`。tasks 10.4 / 10.5 の記録と完全一致。
- `openspec validate add-intent-edit-html --strict` → exit 0 (`変更 'add-intent-edit-html' は有効です`)。
- `openspec/changes/add-intent-edit-html/` に `intent.html` は残っておらず、`design.md / intent.md / proposal.md / specs/ / tasks.md` のみ (tasks 10.3 の後始末どおり)。
- `bun run check` が `biome check --error-on-warnings` を含むため、exit 0 は警告 0 件を意味する。`paste.js` が biome / tsc の走査対象外であることも `biome.json` の `files.includes` (`scripts/**` のみ) で確認 (design の記述どおり)。

### 完全性

**タスクの完了**: `taskTrackingConfigured=true`、`progress = 22/22`、`unavailableTrackingFiles` なし。重大なタスク未完了はなし。

**仕様範囲** (差分は `specs/opsx-intent/spec.md` の 1 ファイル、REMOVED 0 / RENAMED 0):

| 要件 | 差分 | 実装の証拠 |
|------|------|-----------|
| 意図の改訂 | MODIFIED | `src/harness/bundled-skills/sprt-opsx-intent/SKILL.md:20` (直接編集＋HTML 経由の改訂、改訂後のレビュー/深い検証)、`version 1.0 → 1.1` |
| 意図編集 HTML の作成 | ADDED | `src/harness/intent/html.ts:338-406` (`registerIntentHtml` / `writeIntentHtml`、`agent_before_settle` 記録 + `agent_settled` 確定後の 1 回書き込み) |
| 意図編集 HTML の対象の一致 | ADDED | `html.ts:392-397` (`basename === intent.md`、`resolveChangeRoot` の `changeRoot` を `path.resolve` 一致で照合) |
| 意図編集 HTML の best-effort | ADDED | `html.ts:365-370` (try/catch で通知も例外も出さない)、`src/index.ts` の `optional("intent html", …)`、縮退の階層は追跡器共有 (`html.ts` は購読を持たない) |
| 意図編集 HTML の単一ファイル化 | ADDED | `html.ts:190-247` (インライン `<style>` 1 個、外部参照 0)、`test/harness-intent-html.test.ts:118`(外部参照を数える対象をテスト名に書いた検査) |
| 意図編集 HTML の編集欄 | ADDED | `html.ts:176-183`(4 の `<textarea data-heading>`)、`html.ts:236-239`(`pre#request` は表示のみ + 「追加の依頼」欄) |
| 意図編集 HTML の行数の警告 | ADDED | `src/harness/intent/paste.js:63-73` + `html.ts:271-279`(入力中に更新、超過は `warn` クラスだけ) |
| 意図編集 HTML の改版標識 | ADDED | `html.ts:107-109`(`sha256Of`)、`html.ts:152-164`(埋め込みデータ) |
| 貼り付け用の文の組み立て | ADDED | `paste.js:148-172`(`unchanged` 判定、見出しはテンプレート側、末尾改行なしでも居着かない `sectionText` `paste.js:103-106`) |
| 貼り付け用の文の形 | ADDED | `paste.js:170`(`/${cmd} <change>` / `sha256: ` / 内容より長いフェンス `fenceFor` `paste.js:86-95`) |
| 貼り付け用の文の受け渡し | ADDED | `html.ts:282-294`(コピー、失敗時 `output.select()`)、`html.ts:296-311`(build/copy ボタン)。保存 API は不使用 |
| `/spirits-intent-apply` の受け取り | ADDED | `src/commands/register.ts:539-541`、`src/commands/intent-apply.ts:109-143`(1 行目 `<change>` の形のまま解析) |
| `/spirits-intent-apply` の改訂の判定 | ADDED | `intent-apply.ts:213-249`(改版標識 → 見出し順序 → 原文不変 `appendedFenceOnly:145-164`、正規化なし) |
| `/spirits-intent-apply` の成功時の挙動 | ADDED | `intent-apply.ts:251-262`(`intent.md` → HTML 再生成 → 通知、`intent-saved-page-stale` を分離)、`register.ts:555-560`(`setEditorText` のみで送信しない) |

### 正確性

**要件実装マッピング**: 14/14(上表)。実装が要件の意図と食い違う箇所は、後述 W3 の 1 件だけ。

**シナリオの対象範囲** (38 シナリオ):

- 直接テスト済み 36 件。代表例:
  - 発火条件 5 件 (`test/harness-intent-html.test.ts:511-668`): 正常完了で 1 件の書き込み+1 件の通知 / settle 前だけでは書かない / `aborted`・`error` 記録 / settled `aborted:true` / settle 境界そのものが来ない (Escape)。
  - 対象の一致 3 件 (`同:596-642`): archive 配下 (CLI 解決失敗)、CLI が解決できるが違う場所 (R-13)、`rpc`/`print`/`json`。
  - best-effort 3 件 (`同:644-687` + `test/extension-degradation.test.ts:296-336`): 読めない/書けない、意図表示の購読が無い run、HTML 層の購読拒否で他層が生きる。
  - ページの中身・編集欄・行数・改版標識・外部参照 0・`</script>` 耐性・フェンスの中の `## Anchor` (`同:96-232`)、`runPage` のスタブ DOM で欄の初期値・行数表示・超過でも組み立てられる・コピー/全選択・「変更はありません」(`同:234-401`)。
  - 貼り付けの形と apply の全失敗経路 (`test/harness-intent-paste.test.ts`、`test/commands-intent-apply.test.ts`): host の分割規則で切った実ペイロード、フェンス 3/5 連、タブ→空白の置換だけ、原文の行削除、フェンス 2 個の追記、見出し欠落・順序違い、古い改版標識、`renderHtml` 失敗時の別通知。
- 間接カバー 2 件: MODIFIED「意図の改訂」の `利用者の編集が次の照合に反映される` / `HTML 経由の改訂が次の照合に反映される`。書き込み側 (`intent.md` が新しい全文になる) は `test/commands-intent-apply.test.ts:294-326` で固定済みだが、「照合」側はレビュー/深い検証の既存挙動で、この変更はそこを変えていない (Non-Goals)。追加の実装は不要、ただし archive 前に 1 度だけ実 change で確かめる価値はある。

### 一貫性

**設計の遵守**: Decision 1〜12 すべてに実装が従っていることをコードで確認した。

- D1 2 境界の取り交集 (`html.ts:349-372`: `before_settle` は記録のみ、`settled` で消費して書く)。
- D2 観測の購読は既存 1 本のまま共有 (`transcript.ts` が `noteInput` / `observe` を呼び、`html.ts` は購読を持たない。`index.ts` が追跡器を 1 個作る)。
- D3 確定ごとに CLI を聞き、答えを保持しない (`target.ts:158-180` に memo も cache も無い。`html.ts:392-397` の照合)。
- D4/D5 script 要素 2 個 + `\u003c` エスケープ、`paste.js` の text import (src) / module import (test) の分離と `paste.d.ts` の二重宣言。
- D6/D8 見出し走査のフェンス規則を生成側と apply 側で共有 (apply は注入された `readIntentSections` を使う。`intent-apply.ts:225-249`)、正規化なしのバイト一致。
- D7/D11 注入は entry (`index.ts`) のみ。`commands` → `harness` / `verify` の import は 0 (層テスト `architecture-conventions.test.ts` が pass、新規 5 ファイルは `registry:layer-members` のディレクトリプレフィックスで解決)。
- D9 自前の 1 回書き込み (`html.ts:402-405`)、D12 `intent.md` を戻さない区別通知 (`intent-apply.ts:252-262`)。
- 配布物: `test/managed-pi-build-inputs.test.ts:84-105` がバンドル文字列に `fenceFor` の本文演算と組み立て行が入ること、`with { type: "text" }` が消えることを検査 (呼び出し行ではなく本体)。

**コードパターンの一貫性**: 新規ファイルは既存の命名・コメント密度・縮退の型 (`kind` / `reason` の union、失敗は通知 1 件で run を失敗させない) に沿っている。定数は `constants.ts` に集約 (`INTENT_*` 群が 1 箇所に並ぶ)し、`paste.js` の既定値が定数とズレないことを `test/harness-intent-paste.test.ts:157-170` が固定。逸脱は検出せず。

### 警告 (修正すること)

1. **design.md の注入一覧が実装と食い違う** — design Decision 7 / 11 と継ぎ目 8 は `resolveChangeRoot` と `renderIntentHtml` の 2 個の注入と書いているが、実装は 3 個 (`src/commands/register.ts:158-160` に `readIntentSections` が増えている)。tasks の Workflow follow-up 2 には記録があるが design.md が未更新で、層境界の判断記録 (なぜ注入するか) を読む場所に実態が反映されていない。
   推奨: `design.md` の Decision 7 / 11 と「継ぎ目と撤回条件」8 を、注入 3 本 (`resolveChangeRoot` / `readIntentSections` / `renderIntentHtml`) に更新する。
2. **design.md の購読順が実装と違う** — 継ぎ目 4 は `agent_settled` を `routing → commands → verify → intent html` と書いているが、実際の登録順は `routing → intent html → commands → verify` (`src/index.ts` で intent html の `optional` が `registerManagedCommands` より前)。tasks 6.2 も同じ順を書いたまま follow-up 3 で「両立しない」と記録が残っている。件数 (before_settle 3 / settled 4) は一致しており挙動への影響はないが、成果物同士が矛盾したまま残る。
   推奨: design.md 継ぎ目 4 と tasks 6.2 の順を実測 (`routing → intent html → commands → verify`) に書き直す。
3. **行数の数え方が本仕様の数え方と厳密には一致しない** — `paste.js:68` は trim して `#` で始まる行を一律「見出し行」として除外するが、渡すのは 4 項目の**本文** (節の見出し行は既に含まれない) なので、本文やコードフェンスの中の `#` で始まる行 (シェルのコメント、`# h1` を引用した行) まで数え落ちる。spec 意図編集 HTML の行数の警告 は「数え方は意図の行数上限と同じ数え方」を MUST にしており、レビュー側 (スキル本文の数え方) と HTML 表示が 60 行境界で食い違う可能性がある。
   推奨: 除外を「テンプレート見出し 5 行そのもの」に絞るか (`INTENT_SECTION_HEADINGS` との一致で判定)、`paste.js:60-62` のコメントと `test/harness-intent-paste.test.ts:139-145` に「本文の `#` 行も数えない」という解釈を明文化してレビュー側と同じ主張に揃える。
4. **実機 follow-up が 4 件未実施** — tasks の末尾に残る (a) 生成した `intent.html` をブラウザで開いて console error が出ず inline module の `export` が受け入れられる、(b) `file://` で 4 欄に現在の内容が出て原文が編集でき、60 行超で警告だけ出て文が作れる、(c) TUI への複数行ペーストでハンドラに全文が届く、(d) スマートフォン幅で読め、クリップボード不可時に全選択される。自動検査はスタブ DOM (`test/harness-intent-html.test.ts:234-310`) までで、spec の「スマートフォン幅の画面でも読めるレイアウト」「host がコマンド名を取り除いてハンドラに渡す」の実機側は未確認のまま (design Risks に計測手順は記録済み)。
   推奨: archive 前に `scripts/tmux-verify.sh run --session <name> -- <binary>` で 1 propose を通し、生成された `intent.html` を開いて (a)(b)、貼付で (c)(d) を 1 回ずつ確認し、結果を tasks の follow-up 行に記録する。

### 提案 (修正すると良い)

1. **未使用の注入口が残っている** — `ManagedCommandsDeps.sha256Of` (`src/commands/register.ts:161`) は宣言だけでどこからも読まれず、`applyIntentRevision` の `sha256Of?` (`src/commands/intent-apply.ts:197`) も呼び出し側 (register.ts:546-551、テスト) のいずれも渡していない。コメント (`register.ts:537`) の「four readers」も実質 3 本。
   推奨: 両 `sha256Of` を削除して `intent-apply.ts` 内の `createHash` に寄せるか、`index.ts` から `harness/intent/html.ts` の `sha256Of` を渡して実装 1 本に揃える。コメントの「four」も実数に直す。
2. **`INTENT_APPLY_UNAVAILABLE_REASON` の分岐にテストが無い** — `register.ts:542-544`(deps 未注入時の縮退) は実行経路として存在するが検査されていない。
   推奨: `deps` なしで `registerManagedCommands` を呼んで `/spirits-intent-apply` を実行し、通知 1 件・fs 不変を見るケースを `test/commands-intent-apply.test.ts` に追加する。
3. **本仕様の 5 項目の列挙順と新要件の順序が読み違える** — `openspec/specs/opsx-intent/spec.md:45`(意図ファイルの内容) は「依頼の原文、Anchor、やること・やらないこと、完了条件、未決事項」と原文を最初に列挙するのに対し、この変更の ADDED「改訂の判定」は Anchor → … → 依頼の原文 の順を MUST にしている。実装 (`constants.ts` の `INTENT_SECTION_HEADINGS`) と同梱スキル (`SKILL.md:27-33`「原文は…最後に置く」)、実際の `intent.md` は後者と一致するので動作は正しいが、archive 後に本仕様が 2 とおりの順序を主張したまま残る。
   推奨: archive / sync-specs のとき、意図ファイルの内容の列挙を順序の主張でないことが分かる書き方にするか、新要件と同じ順に揃える。
4. **変更一式が untracked** — `git status` で `openspec/changes/add-intent-edit-html/` と新規 5 ソース + 新規 3 テスト、変更 14 ファイルが未コミット。
   推奨: archive 前にこのセッションの変更だけを明示パスで staging してコミットする (`git add packages/spirits/src/harness/intent/target.ts …` の形、`git add -A` は使わない)。

### 最終評価

重大な問題はありません。考慮すべき警告は 4 つあります。アーカイブの準備ができました (改善点が指摘されています)。スキップしたチェックはなく、検討すべき提案は 4 件です。

うち W4 (実機 follow-up 4 件) だけが自動検査で代替できない残り証拠で、spec の「スマートフォン幅で読める」「host がコマンド名を取り除いた形が届く」の実機側を一度も測っていないまま archive することになります。W1・W2 は成果物の記述を実装に寄せるだけの更新、W3 は数え方の解釈を 1 箇所で明確にする修正です。