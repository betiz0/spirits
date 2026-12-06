# Intent

## Anchor

1. 依頼の原文「W-1, W-2について設計」は、リポジトリ直下の todo.md (tsrepl 子プロセス化の残タスク、contain-tsrepl-async-errors の深い検証由来) の同名項目を指す。対象は W-1 と W-2 のみ。
2. todo.md W-2: 後着の注記と `captures` に集約・上限がない (実装 + spec)。
3. todo.md W-1: 保留中の後着注記は子を失すと何も残らない (spec + design、実装変更なし)。

## やること・やらないこと

やること:

- W-2 (実装): `CaptureRecord` へ `count` を追加し、`#notices` を `(kind, phase, attributed)` で集約する。注記の文面は 1 表記 + 件数 (`uncaughtException(発生元: 以前のセル) x117`)。
- W-2 (spec): 要件「セル実行ログの子実行のフィールド」の `captures` 欄に `count` を足し、要件「後着の失敗の注記」へ「同じ種別と発生元の後着は 1 表記に集約して件数を示す」を 1 文追記する。
- W-1 (spec): 要件「後着の失敗の注記」へ 1 文追記する — 保留中の注記は子の記憶であり、子を失った (自発終了・`SIGKILL`・`close()`) ときは届けられない。失われた旨の記録も残さない。
- W-1 (design): 同じ事実と理由 (注記は子の中にしか無い) を design.md の後着の節へ 1 行置く。
- todo.md が挙げるテストケース 2 件 (「捕捉で error になった結果にも保留中の後着が 1 回だけ載る」「実行中に観測した未処理の拒否は `running` で記録され `globalThis` が保たれる」) を `count` 付きの期待値へ揃え、集約のケースを追加する。

やらないこと:

- G-1 (アーカイブ済み tasks.md が引用するテストケース名 5 件の訂正) と G-2 (`isPromiseLike` の判断記録を docs/spirits-m1-repl.md へ追記)。
- 既存の strict WARNING 11 件 (要件文 >500 字の分割) と tmux-verify の `timeout-stage1-notice` の不安定項目。
- 注記の配信規則そのもの (1 回だけ、次の結果へ、実行中のセルの成否を変えない) の変更。
- 子を失ったときの注記喪失の記録追加 (W-1 は spec のみ。todo.md は実装変更なしと明記)。
- `tsrepl_cell` に内容を含めること (既存の MUST は不変。集約が足すのは `count` だけ)。
- アーカイブ済みアーティファクトの書き換え。

## 完了条件

- `cd packages/spirits && bun test test/child-entry.test.ts test/format.test.ts test/tools.test.ts` が通る (todo.md W-2 の検証)。`count` へ揃えた 2 ケースと集約のケースを含む。
- `openspec validate bound-tsrepl-late-notices --strict` が成功する (todo.md W-1 の検証)。
- 観測: 同じ種別・同じ時点・同じ帰属の後着失敗が N (≥2) 件次の結果までに溜まったとき、注記は件数付きの 1 表記 1 行になり、載せたセルの `captures` 該当項目の `count` が N になる。
- `bun run check` と `cd packages/spirits && bun test` 全体が通る (リポジトリ規約)。

## 未決事項

なし (件数 1 のときの `x1` の表記、集約項目の並び順、捕捉セル自身の記録の `count` は設計判断として design.md に記録する)。

## 依頼の原文

探索モードの引数:

```
TODOで残ってる物探して
```

propose の引数:

```
W-1, W-2について設計
```

注: W-1 と W-2 はリポジトリ直下の todo.md の同名項目を指す。todo.md は .gitignore 済みのローカルファイルであり、版管理されていない。添付は無い。ワークフローの定型文 (探索・提案のプロンプト本文) は依頼の原文には含めない。