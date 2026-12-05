## Deep Verification Report: add-change-name-completion

- 検証対象: `5e5a5bf4731385930958a79dd76e4fb8fd12e277`（main の基点と HEAD は同一、未コミット変更あり）
- テスト: 隔離 HOME で `bash scripts/test-clean-env.sh check test`
- strict: `openspec validate add-change-name-completion --strict` 成功
- 規約正本: `docs/architecture/convention-registry.md`（基点と同一）
- モード: 通常。Phase C で `openspec/changes/add-change-name-completion/verify1.md` を照合

### 判定

**FAIL / BLOCKED / UNVERIFIED — アーカイブ不可。** CRITICAL 4 件、WARNING 3 件、SPEC 2 件、未検証 2 スイート。既存テストは全件成功したが、Pi 1.6.0 の実 `Editor` と `CombinedAutocompleteProvider` に実装を積む追加プローブで、次の 4 件を再現した。CLI の応答だけを差し替え、モデルには接続していない。

### 集計

| 観点 | 結果 |
|---|---|
| strict / 型・静的検査 | 成功 |
| テスト | Bun 1,702 成功 / 0 失敗（132 ファイル）、シェル 2 スイート未検証 |
| 規約検査 | 6 成功 / 0 失敗、重複 ratchet は 0 のまま |
| 要件 / シナリオ | 意図どおり 4/8 要件、記載の経路で一致 34/38 シナリオ、条件と結果をテストまたは既存の実機記録が実質的に確認 26/38 |
| spec 外の差分 | 紐づかない変更 0 件。下記の回帰は既存補完の維持・位置判定・鮮度の要件に紐づく |
| 継ぎ目 / 重複 | 4 件（Decision あり 3 / なし 1、対価が未実現 1）。知識の重複 2 件 |
| タスク | チェック済み 15/15。1.3・1.4・1.7 の受け入れ条件に反例、3.2 は起動経路が手順と異なる |

作業ツリーの指紋は開始時と判定前で `9e687074ce7272567c7be0195e698607287776d6b08b73ce76221c3597455007`。過去のテストログによる補完はしていない。シナリオのテスト集計は、候補 API の単独試験をキー操作全体の試験とは数えず、独立プローブは挙動確認にのみ数えた。

### 継ぎ目一覧

| # | 継ぎ目 | 種別・場所 | Decision / 規約 | 指摘 |
|---|---|---|---|---|
| N-1 | `entry` から `commands/change-completion.ts` への登録呼び出し | 境界・`packages/spirits/src/index.ts:27` | 1 / ARCH-SPIRITS-LAYER | なし |
| N-2 | `session_start` で Pi の既存 provider に積む | 拡張点・`packages/spirits/src/commands/change-completion.ts:112` | 7・9・10 / ARCH-PI-BOUNDARY | なし |
| N-3 | 補完から OpenSpec CLI を呼ぶ | 外部 CLI の既存依存に利用元追加・`packages/spirits/src/commands/change-completion.ts:213` | 2・5 / ARCH-SPIRITS-LAYER | W-3 |
| N-4 | `ChangeWord` を名前付き型として公開 | 抽象型・`packages/spirits/src/commands/change-completion.ts:63` | なし / 該当なし | S-1 |

### CRITICAL

- **C-1 同じ位置で `%` を打ち直しても古い候補が残る。** `packages/spirits/src/commands/change-completion.ts:142`。`%fix` を開いてから語を短くしても、保持語は最初の空文字のまま。全削除後もスロットが残る。実 Editor で `%fix` → 全削除 → CLI の応答を `fix-old` から `fix-new` に切り替え → 同じ列で `%` とすると、起動は 1 回のままで `fix-old` が出た。作成直後・アーカイブ直後の再オープンに反する。**修正先: 実装。** 保持語を更新し、マーカーを離脱・削除したことが分かる時点でその取得枠を捨てる。ホスト API で再入力を識別できない経路は、設計で識別方法を決める。対象外にするなら同じ位置の再取得保証を取り下げ、作成・アーカイブ後も古い候補が残ることを明記する。
- **C-2 右矢印で語の外へ出ても、一覧がファイル補完に入れ替わって Enter が送信されない。** `packages/spirits/src/commands/change-completion.ts:280`。`%fix ` の空白の手前で一覧を開き、Right → Enter と操作すると、base が空の接頭辞でファイル候補を返し、実測では `%fix .claude/` になった。送信は 0 回。**修正先: 実装。** 開いていた `%` 一覧の離脱を通常の新規補完と区別し、その回だけ一覧を閉じる。後続の独立した `@`・`/` 要求は委譲する。対象外にするなら、離脱後に別の一覧が残り Enter が挿入になる挙動を許可する仕様に変える。
- **C-3 同じ綴りの別の `%` 語を上書きする。** `packages/spirits/src/commands/change-completion.ts:304`。`%fix %fix` の最初の語で一覧を開き、End → Enter とすると、文字列だけが一致して `%fix fix-timeout` になった。Design Decision 6 は別の場所での確定を無変更とする。**修正先: 実装。** 候補を出したときの行・マーカー列を確定時に照合する。対象外にするなら、候補を出した位置と異なっても同じ綴りなら置換する仕様に変更する。
- **C-4 空白を含む引用付き `@` パスの途中で `%` 補完が割り込む。** `packages/spirits/src/commands/change-completion.ts:93`、`:280`。Pi は `@"my folder %fix` を一つの `@` パスとして扱うが、実 Editor に wrapper を積んで Tab を押すと `@"my folder fix-timeout` になった。単純な `@src/%notes` のテストでは通らない経路で、意図文書の「`@` のファイル補完は変更しない」に反する。**修正先: 実装。** Pi が扱う引用付き `@` 語を優先し、その中は委譲する。対象外にするなら、引用付き添付の一部が change 名に置き換わる回帰を明示的に許容する。

### WARNING

- **W-1 テストが受け入れ条件を十分に検証していない。** `packages/spirits/test/change-completion.test.ts:292,342,372,476,523,625,647,661`。空一覧・壊れた JSON の専用入力、制御文字名、アーカイブ後の再オープン、abort 後の遅い成功、購読失敗を entry point が隔離すること、表示中の Tab を追加する。修正時は C-1〜C-4 を実 Editor の入力経路で固定する。対象外にするなら該当経路に回帰検出がないまま残る。
- **W-2 実機記録が試行と手順を混同している。** `openspec/changes/add-change-name-completion/tmux-verify.log:5,43,50`、同 `tasks.md:23`。`%dark` の確定と `%` の 3 件表示を分け、左矢印確認を右矢印の証拠にしない。指定の launcher 経由で再確認するか、合意のうえ手順を固定 Pi＋新 bundle に合わせる。記録の保存が必要なら、現状 `.gitignore:4` で落ちる `.log` ではなく追跡できる成果物にする。対象外にするなら launcher 経由と右矢印の実機確認は完了と扱えない。
- **W-3 CLI 呼び出しの知識を二重に持つ。** `packages/spirits/src/commands/change-completion.ts:40`、`packages/spirits/src/verify/change-root.ts:60,164`。CLI 名と `list --json` の基本引数が重複しており、片側だけ更新すると一覧の取得条件が分かれる。共有するのはこの 2 値だけとし、実行方式・ストア引数・失敗処理は別のままにする。現 change の `verify` 無変更を優先して対象外とするなら、Decision 2 の独立した実行経路とともにこの重複が残る。Pi の語境界の写しは Decision 3 に明記済みなので追加指摘に数えない。

### SPEC

- **S-1 計画していない型の公開。** `packages/spirits/src/commands/change-completion.ts:63`。`ChangeWord` を名前で import する利用元はなく、Decision 1 はモジュールを計画してもこの型の公開は計画していない。最小修正は `export` を外す。残すなら design に利用元と公開の理由を追記する。対象外にするなら名前付きの公開型は作らず、内部型のままにする。
- **S-2 「0 件で閉じる」と「他の補完を止めない」の優先順位が不明。** `openspec/changes/add-change-name-completion/specs/change-name-completion/spec.md:12,15,43`、`packages/spirits/src/commands/change-completion.ts:286`。`@` なしの `%` 始まりファイル名を手動 Tab で補完する場合の扱いを明記する。維持するなら自然起動の一覧更新と手動 Tab のフォールバックを分ける。対象外にするなら `%` の位置では通常のファイル Tab が使えない場合を明記する。引用付き `@` はこの判断にかかわらず C-4 の対象。

### 判定に数えない指摘

なし。

### 未検証の項目

- **U-1 installer** (`scripts/install.test.sh:211`) と **U-2 tmux-verify シェル suite** (`scripts/tmux-verify.test.sh:225`) は Python 実行禁止のため未実行。一致する `suite-run.log` はない。Python を許可した環境で `bash scripts/test-clean-env.sh install tmux-verify` を実行し、同じ指紋と各スイートの結果を記録する。

### 意図からの照合

`intent.md` の 4 項目は空行・見出しを除いて 31 行（利用者追記も含めると 32 行、上限 60）。実装、登録、定数、テスト、文書の差分は Anchor・やること・完了条件に辿れる。新しい層・依存・ホスト改変・検証層改変はなく、既存テストや規約の弱体化もない。

### verify1 との突き合わせ

ログの混同と起動経路の差は W-2、制御文字と登録失敗の証拠不足は W-1 に採用。定数重複は W-3、通常ファイルの Tab 補完は S-2 とした。「準備完了」は採用しない。verify1 の確認は主に候補 API の単独呼び出しと代表例で、同じ列への再入力・別位置の同一語・Pi の別一覧への遷移・引用付きパスを通していない。

### 次の手順

S-1・S-2 の扱いを決め、C-1〜C-4 を apply で修正して再検証する。シェル 2 スイートの結果も揃える。この検証では既存ファイルを変更していない。