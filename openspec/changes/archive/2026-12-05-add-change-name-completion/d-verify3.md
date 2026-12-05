## Deep Verification Report: add-change-name-completion

- 検証対象: `5e5a5bf4731385930958a79dd76e4fb8fd12e277`..作業ツリー（未コミット変更: あり。実装・成果物すべて未コミット。`git status` の変更範囲: tracked 6 ファイル（+156/-0 行、削除なし）、未追跡 `packages/spirits/src/commands/change-completion.ts`、`packages/spirits/test/change-completion.test.ts`、`openspec/changes/add-change-name-completion/`）
- テストコマンド: `bash scripts/test-clean-env.sh check test`（CI 環境: `PI_*`/`SPIRITS_*` なし）
- strict 検証: `openspec validate add-change-name-completion --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし）
- verify1 レポート: 指定なし（Phase C 省略）
- モード: 再検証（前回レポート: `openspec/changes/add-change-name-completion/d-verify2.md`）。前回も未コミットのため差分基点は取れず、前回指摘の場所と tasks「5. d-verify2 対応」の対応箇所を再検証対象とし、それ以外は前回の結論を引き継いだ。総合判定は今回の集計で出し直している。

### 判定

**PASS WITH WARNINGS — アーカイブできる。** CRITICAL 0、SPEC 0、未検証 0、WARNING 1。d-verify2 の指摘 8 件（C-1〜C-4、W-1・W-2、S-1・S-2）はすべて解消している。WARNING 1 件は利用者文書 1 文の記述誤り（`docs/spirits-managed-pi.md:222`）で、コードの挙動ではない。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功（`openspec validate add-change-name-completion --strict`、exit 0） |
| テスト | 成功 1726 / 失敗 0（7524 expect、132 ファイル、117.17s）。`check` スイート（Biome、tsc、型検査）も成功 |
| 規約検査 | 成功（`test/architecture-conventions.test.ts` スイート内。実 repo の cycles・重複 ratchet 0 含む。検査・許可表の弱体化なし。正本は基点から未変更） |
| 未検証 | なし（判定対象内） |
| 要件 | 意図どおり 8 / 全 8 |
| シナリオ | 挙動を確認 47 / 全 47、テストが実質的 47 / 全 47（全シナリオに自動テスト。うち 30超に launcher 経由の実機記録あり） |
| spec 外の変更 | 挙動変化あり 0 件 / なし。差分は全部で +156/-0 行（削除なし）。すべて tasks・Decision に紐づく |
| 継ぎ目 | 追加 5 件（Decision あり 5 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 0 件（ratchet 0 を検査が確認） |
| タスク | 完了 34 / 全 34 |

指紋は開始時・判定直前とも `184f52f9c376884d121487afb8f95cbbeab65945ddca1b37130d889440bab0f1`（検証レポート系列と `suite-run.log` を除く）。過去ログでテスト結果を補っていない。

tasks 1.3・1.5・4.1 の記述（バースト 1 スロット、`pi.exec` に signal を渡さない）は現在の spec・実装と食い違うが、 tasks は追記形の作業ログで、5.1 が「取得の共有枠と再利用の条件をすべて削除する」と明示的に置き換えている。要件の正本は spec であり、指摘にはしない。

### 前回指摘との対応

| 前回 | 判定 | 根拠 |
|---|---|---|
| C-1（速い打ち直しで古い候補） | 解消 | 取得の共有枠・再利用なし。要求ごとに `pi.exec`（`change-completion.ts:362` → `:217`）。テスト「要求ごとに CLI を起動し直す」「語を短くしても取り直す」「速い打ち直しでも、その時点の取得した一覧が出る (d-verify2 C-1)」（実 Editor、CLI 応答を `fix-old`→`fix-new` に切替えて `fix-new` が出る、起動 5 回）。実機 §5.3。spec「候補は要求ごとに取得した一覧を使う」・intent の 2026-12-05 決定と一致 |
| C-2（Esc 後の最初の `/`・`@` が呑まれる） | 解消 | 閉じる条件を 3 つの AND に絞った（`change-completion.ts:352-356`: 直前の応答が `%` 一覧 × `force` でない × 区切りの直後）。`/`・`@` は区切りの直後でないため委譲される。テスト「Esc で閉じたあとの `/` と `@` は閉じに呑まれず Pi に渡る (d-verify2 C-2)」（実 `CombinedAutocompleteProvider`、`/` のコマンド一覧が開き、`@` の要求が base に届き、change 一覧の起動は 1 回のみ）。実機 §5.4 |
| C-3（古い `%` 候補で引用付き添付が書き換わる） | 解消 | 候補の出所を `WeakSet` で記録（`:329`）。wrapper の候補は base に渡さず、提示時の行・`%` の列・カーソル位置の `%` 語と prefix の全照合（`:377-397`）で置換。テスト「引用付き添付へ移動した後の確定は添付を書き換えない (d-verify2 C-3)」（実 Editor、`%fix@"my folder %fix` が不変、引用は CLI に届いていない）、「同じ綴りでも、一覧を出した `%` 語でない位置では確定しない」。実機 §5.5 |
| C-4（force 一覧の Right でファイル一覧に切り替わる） | 解消（受け入れた例外として） | 利用者の決定（2026-12-05、intent.md）どおり spec に例外として明記（要件「手動 Tab で開いた一覧だけは例外で…システムはこれを許容する (SHALL)」・Scenario「手動 Tab で開いた一覧は語の外へ出るとファイル一覧に切り替わることがある」）。README・`docs/spirits-managed-pi.md`・design Decision 9・Risks にも同じ記述。テスト「手動 Tab で開いた一覧は語の外へ出すと Pi のファイル一覧に切り替わる (d-verify2 C-4、受けえた例外)」（`% notes.ts` が挿入され送信 0 回）。実機 §5.6。d-verify2 が求めた「維持する契約を先に決め」は spec・文書・テストで充足 |
| W-1（登録失敗テストが購読失敗の隔離を直接検証していない） | 解消 | `test/extension-degradation.test.ts` に entry point 経由（`spiritsExtension`）で補完の `session_start` 購読だけを拒否する fake を追加。「a host that refuses the completion subscription loses only that layer」: 他の 6 購読は入り、劣化通知は補完層だけ 1 回、ハンドラエラー 0。加えて「a host that refuses an autocomplete provider loses the completion and keeps the session」（ハンドラ内失敗）。両方 pass |
| W-2（実機記録の Right が開いた一覧からの離脱を証明していない） | 解消 | `tui-verify.md` 2.4 の新 H1（空白先置き → Home → `%fix` で一覧を開く → Right → 閉じる → Enter 送信。前後の一覧状態を記録）と §5.7 の launcher 実機版。テスト「一覧を開いたまま Right で語の外へ出すと閉じ、Enter は 1 回送信される (d-verify2 W-2)」（Right の前 listOpen=true、後 false、submits=`["%fix"]`） |
| S-1（Tab 起動の一覧の扱いが spec と design で異なる） | 解消 | spec を「自然起動の一覧」「手動 Tab で開いた一覧」「一覧内の更新」「語の外への移動」の 4 分けに書き換え（tasks 5.5）。鮮度はすべての要求で取得時点の CLI 結果。design Decision 9（`:142-150`）と一致。force の每回再取得（editor.js:2057）とファイル一覧への切り替えは受け入れた例外として spec・README・利用文書に明記 |
| S-2（アーカイブ済みの「現れなければならない」矛盾） | 解消 | spec:180 が「作られた change は…現れなければならない。(SHALL) アーカイブされた change は…現れてはならない。(SHALL)」に修正。矛盾文の残存なし（grep で確認）。テスト「要求ごとに取得し直すので、アーカイブされた名前は並ばない」 |
| W-3（d-verify1 経由、CLI 基本引数の重複） | 解消を維持 | design Decision 2 の「受け入れた代償（再検証 W-3、利用者の決定 Q-5）」の記載はそのまま。`src/verify/change-root.ts` は差分に含まれない（未変更） |

### 継ぎ目一覧

| # | 継ぎ目と場所 | Decision / 規約 | 指摘 |
|---|---|---|---|
| N-1 | モジュール境界 `entry` → `commands/change-completion.ts`、`packages/spirits/src/index.ts:214` | 1 / ARCH-SPIRITS-LAYER | なし |
| N-2 | Pi の provider 登録の利用（`ctx.ui.addAutocompleteProvider`）、`packages/spirits/src/commands/change-completion.ts:161-171` | 7・9・10 / ARCH-PI-BOUNDARY | なし |
| N-3 | OpenSpec CLI の利用元追加（`pi.exec("openspec", ["list","--json"])`）、同 `:217` | 2・5 / ARCH-SPIRITS-LAYER | なし（W-3 の代償は design に記録済み） |
| N-4 | ホスト公開 API への依存（値 `fuzzyFilter` と型）、同 `:33-35` | 1・4・7 / ARCH-PI-BOUNDARY | なし |
| N-5 | 共有定数への追加、`packages/spirits/src/constants.ts:984-1046` | 1・3・5・8 / ARCH-SPIRITS-LAYER | なし |

`changeWordAt`（`:135`）はテストからのみ使う export。間接層ではなくモジュール内からも直接呼ぶため継ぎ目には数えない。`CHANGE_COMPLETION_AT_BREAK`（`:80`）と `ATTACHMENT_TOKEN_START`（`:96`）は同一の式（`${CHANGE_COMPLETION_WORD_BOUNDARY.source}$`）だが、どちらも `constants.ts` の単一の正本定数から生成されるため片方だけ直して食い違う経路はない。重複 0（ratchet 0）と整合。

### 補足検証（今回の重点指定）

- **要求ごとの取得と中断の連鎖**: wrapper は要求の `options.signal` を `pi.exec` に渡す（`:217`、`:362`）。ホスト 1.6.0 の `exec.js` は signal の abort で SIGTERM→SIGKILL を送り `killed: true` で解決する（`node_modules/@earendil-works/pi-coding-agent/dist/core/exec.js:36-57`）。editor は新しい要求のたびに前の要求を abort する（`pi-tui/dist/components/editor.js:1939` の `cancelAutocompleteRequest`）、provider の差し替え時も abort する（`:304`）。したがって中断された実行の子プロセスは残りません。wrapper は `killed` かつ signal 中断済み を中断（候補も通知もなし、`:224`）、`killed` で signal 未中断 をタイムアウト＝失敗（1 回だけ通知）として区別する。テスト「中断された取得は、後続の補完を待たせない」（次要求が `OPENSPEC_CLI_TIMEOUT_MS` 未満で応答）、「遅い取得の途中で次の要求を出すと、前の実行は止まり後の結果だけが出る」（実 Editor）が実 host の挙動を fake で再現して固定している。fake host の exec も abort を `killed` で解決させ、host と同じ形にしている。
- **通知の回数と cwd の closure**: `createChangeNameSource`（`:186`）は `session_start` ハンドラ内（`:163`）で作られ、通知カウンタ `noticed` と `ctx`（`cwd` の読み取り元）を closure に持つ。モジュール変数はない。テスト「通知は登録 1 回につき 1 回で、登録し直すと数え直す」「別のプロジェクトへ復帰したセッションは、前の候補も前のディレクトリも返さない」（exec の cwd が `/plan/one`→`/plan/two`）で固定。
- **一覧を閉じる 3 つの AND と WeakSet**: 実装は design Decision 9 の規範文（`:150`）と一致（上記 C-2）。Pi の `/`・`@` への影響: `@src/%notes`・閉じていない `@"`・`%` 語以外の位置は引数そのまま base へ（呼び出しレベル・実 Editor の両テスト）、`shouldTriggerFileCompletion` は base の判定を通す（実 base で `/spirits-role`→false、`変更 %fix`→true）、base の候補の確定は base へそのまま委譲。実機 §2.7・§2.8・§3.2・§5.4 でも `/`・`@` の従来動作を確認。
- **`CHANGE_COMPLETION_AT_BREAK`**: 固定値ではなく `CHANGE_COMPLETION_WORD_BOUNDARY`（`constants.ts:1005`、host の `autocompleteBoundaryRegex` の写し）の source に `$` を付けた派生正規表現で、`change-completion.ts` のローカル定数。host 自身の `tokenStartRegex`（`pi-tui/dist/autocomplete.js:8`）と同じ構成。写しの忠実さは code point 0x20〜0x9fff 全体で host との挙動差分 0・spec の 4 ケース（`100%`・`変更%` は印でなく、`変更 %`・`変更（%` は印）で確認した。proposal の「新しい固定値を足さない」と tasks 1.1（境界の正規表現は `constants.ts`）に整合。
- **実機での遅延（このリポジトリ自身の openspec、fixture ではなく）**: openspec 2.2.0、この repo（active 1 件 + archive 41 件）で `openspec list --json` を 5 回計測: 122 / 129 / 127 / 121 / 122 ms（中央値 ~124ms）。debounce 20ms と描画を含んでも end-to-end で ~0.15 秒オーダーで、`tui-verify.md` §5.2 の fixture 規模 192-199ms（change 4 件）と同じオーダー。design の「受け入れた代償: 1 文字打つごとに CLI が 1 回起動…約 0.2 秒（fixture 規模）」は成立する。archive が 41 件あっても計測値は active 1 件時とほぼ同じだった。
- **`tui-verify.md` の launcher 経由証拠の照合**: 各手順の起動コマンドは `scripts/test-clean-env.sh --`（`PI_*`/`SPIRITS_*` を除去）→ `scripts/tmux-verify.sh run` → 隔離 `HOME=/tmp/spirits-verify-completion` → `exec /tmp/spirits-verify-completion/.spirits/bin/spirits`（インストール済み launcher）。プロセスツリー記録は pane 先頭が launcher 本体、子プロセスが launcher の組み立てた `pi -e …/spirits-extension.js`（§1.1: 149726→149765、§5.1: 249394→249436）、子の `environ` は隔離 HOME 配下。本セッションで独立にハッシュを照合: インストール済み launcher `3558cf83…`＝記録値＝`dist/spirits-linux-x64`、インストール済み bundle `4a3e6cb8…`＝§5 の記録値。§5 の起動コマンドは `-u` の列挙が短いが、`PI_*`/`SPIRITS_*` の除去は `test-clean-env.sh` が担い（script:34）、API key 3 つは明示的に落としている。整合している。終了は `kill-session` のみ（§5.9・§7。準備中の誤 `kill-server` 1 回は記録済みで判定外）。旧 `tmux-verify.log`（`-e` 直接起動）は文書头と §1.2 の対応表どおり置き換え済みで、launcher 経路の証拠には使っていない。以上より記録は証拠として採用する。

### 指摘

#### CRITICAL

なし。

#### WARNING

- **[W-1] 利用者文書が中断の挙動を誤って書く（隣接する bullets との矛盾）**
  - 場所: `docs/spirits-managed-pi.md:222`
  - 根拠: 「補完を中断したときは待機だけを解く（CLI 自体は中断しない）」とあるが、実装は要求の signal を `pi.exec` に渡し（`packages/spirits/src/commands/change-completion.ts:217`）、ホスト 1.6.0 は abort でプロセスを終わらせる（`dist/core/exec.js:36-57`）。design Decision 5（`design.md:101`「signal を pi.exec に渡すので、ホスト自身がプロセスを終わらせ」）、spec「システムはその回の取得を中断し」、intent「補完を中断するとその回の取得も中断され」、そして同ファイルの直前の bullet（`:221`「補完を中断するとその回の取得も中断され」）のすべてと矛盾する。この文は 5.1 の実装変更（待機競走 → signal 渡し）より前の設計を記述したままの残存文である。
  - 修正先: 実装ではなく文書（コードは正しい）
  - 推奨: `:222` の最後の日を「補完を中断すると、その回の取得も中断される（signal は `pi.exec` まで届き、ホストが実行終わらせる）。中断された実行は失敗として扱わず通知しない」に書き換える（`:221` と同じ記述に揃える）。最小修正で挙動・スコープは変わらない。「対象外にする」（文書を直さない）を採ると、利用者文書が実装の中断semantics を誤り続ける。判定への影響: 換算しても WARNING 1 件のままで、アーカイブ可否は変わらない。
  - 判定上の置き場所: 再検証モードでは「前回以降に変えた箇所」の候補として数えた（このファイルの節は tasks 5.3 で d-verify2 以降に触れ、矛盾は今回の差分が追加した内容の内部にある）。もし「この文は前回レポート以前からあり、候補 Locality に上がらない」と判断する検証者いれば、「判定に数えない指摘」（再検証の対象外、参考 WARNING）に動かしてもよい。どちらでも総合判定はアーカイ可のまま。
  - 要確認: なし（コード・host・design・spec・intent の 5 経路で実装側の挙動が一致している）

#### SPEC

なし。

#### SUGGESTION

- **[G-1] design Decision 9 の (a)(b)(c) の字母が列挙順の条件と一意に对应しない**
  - 場所: `openspec/changes/add-change-name-completion/design.md:150`
  - 根拠: 規範文の 3 条件は「(i) 直前の応答が `%` 一覧」「(ii) `force` でない」「(iii) 区切りの直後」だが、理由の字母は「(b) なしでは Esc のあとの最初の `/`・`@` 入力が閉じに呑まれて…(d-verify2 C-2)」としており、C-2 を塞ぐのは条件 (iii)（`/` は区切りの直後でない）のはずで、字母と条件の対応が列挙順どりと読めない。(a) の「Tab で開いた一覧の絞り込みまで止まり」も、絞り込み要求は `%` 語内（word 定義済み）なので 3 条件のいずれの欠如でも止まらない。挙動には影響しない（規範文は一意で、実装とテストは C-2・C-4・W-2 の挙動を固定済み）。
  - 修正先: design（文書）
  - 推奨: 字母をやめて各条件の名称で書く（「『区切りの直後』がなければ…（C-2）」「『force でない』がなければ…（受け入れた例外）」「『直前の応答が `%` 一覧』がなければ…」）。最小修正で挙動・スコープは変わらない。「対象外にする」を採っても設計の誤読を招く余地だけが残る。判定には影響しない。

### 判定に数えない指摘

- **[X-1] U-1・U-2（`scripts/install.test.sh`・`scripts/tmux-verify.test.sh` の未実行）**（参考: 未検証 / 置き理由: 利用者の決定による対象外 — d-verify2 からの引き継ぎ）
  - 場所: `scripts/install.test.sh`、`scripts/tmux-verify.test.sh`
  - 理由: 利用者の決定で判定に数えない（tasks 4.10、`tui-verify.md` 第 6 節）。この change は `scripts/` を変更していない（`git diff --name-only -- scripts/`・`git status --short -- scripts/` とも空を本セッションで確認）。`python3` は実行しないリポジトリの決まりによりこのセッションでも実行していない。`scripts/tmux-verify.test.sh` はどの workflow からも実行されていないことは既存の欠落として `tui-verify.md` 第 6 節に記録済み。

上記以外: 範囲の基準から辿れない機能・保証を求める指摘と、まれな構成でのみ起きる指摘はなかった。

### 未検証の項目

判定対象内はなし。`bash scripts/test-clean-env.sh check test` と `openspec validate add-change-name-completion --strict` は本セッションで実行し、いずれも成功した。U-1・U-2 は上の X-1 のとおり利用者の決定で対象外（未検証ではない）。

### 意図からの照合

`intent.md` あり。差分の各変更を照合した:

- 辿れる: `%` 補完の本体・定数・登録・テスト・README/利用文書は Anchor 1〜4 と「やること」「完了条件」に、要求ごとの取得・保持しない方針は 2026-12-05 の利用者決定に、Tab 起動の一覧のファイル一覧切り替えは同じく受け入れた例外に、それぞれ辿れる。
- 「やらないこと」に反する変更: なし。新しい層は作っていない（`commands` 層 1 ファイル + `index.ts` の `optional` 1 行）。層表・規約正本・重複の基準値は未変更（検査が ratchet 0 を確認）。依存追加なし（package.json・bun.lock の差分なし）。TTL・更新間隔の新しい固定値なし（タイムアウトは既存の `OPENSPEC_CLI_TIMEOUT_MS` = 15s を再利用）。`--store`・アーカイブ済み候補なし。`verify` 層は未変更（`src/verify/change-root.ts` は差分に含まれない）。スキル・プロンプトテンプレートは未変更。
- 行数: 4 項目（Anchor・やること/やらないこと・完了条件・未決事項）の本文合計 31 行。利用者の追記・決定のセクションを含めても 33 行で、上限 60 行を下回る。
- spec 外の挙動変更は 0 件（上記 B-4 集計）。

### verify1 との突き合わせ

verify1 レポートのパスは指定されなかったため省略。

### 次の手順

PASS WITH WARNINGS: アーカイブに進めてよい。W-1 は `docs/spirits-managed-pi.md:222` の 1 文の修正で消える（apply 工程、またはアーカイブコミットに同梱可）。G-1 は design の理由記述の字母を条件名に置き換える任意の修正。どちらもアーカイブ可否は変えない。