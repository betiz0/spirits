# Tasks

## 1. 測定基点

待つグループ: なし

- [ ] 1.1 既存のセッションログを読み取り専用で集計し、apply 前の `tsrepl_cell` の総セル数、`outcome` 別件数、`error` 率のベースラインを一時JSONに保存する。トップレベルの `customType === "tsrepl_cell"` と `data.outcome` だけを読み、ログ本文や個人情報は記録しない。検証: 一時ディレクトリに `write` で作ったスクリプトを `bun /tmp/spirits-cell-error-rate.ts` で2回実行し、同じ集計が再現することを確認する

## 2. 安全なヒント生成の基盤

待つグループ: なし

- [ ] 2.1 `packages/spirits/src/repl/hints.ts` に、3分類の anchored パース、単純なドットパスの制限、有効な識別子と一意の最良候補による近い名前の選定、候補数3件・ヒント240文字・候補名80文字の file-local 上限を実装する。複雑な式、別の例外種別、メタデータ不一致はヒントを返さない。検証: `cd packages/spirits && bun test test/hints.test.ts` で、3分類・誤ヒント抑止・無効な識別子と曖昧な候補の omit・上限のケースが通る
- [ ] 2.2 `packages/spirits/src/repl/context.ts` に、子の中で永続 `globalThis` の自己プロパティ名と現在のコンテキストに公開されている登録済みホスト関数名を提供する検査口を追加する。未公開関数と無効な識別子は候補から除外する。`types.isProxy` を先に確認し、accessor は descriptor でスキップし、値や getter / Proxy の評価結果を返さない。検証: `cd packages/spirits && bun test test/context.test.ts test/hints.test.ts` で、永続変数・公開中ホスト関数・未公開関数の除外・trap カウンタ付きの副作用の抑止が通る

## 3. エラー整形と子プロセス統合

待つグループ: 2

- [ ] 3.1 `packages/spirits/src/repl/format.ts` を、既存の `suggestFix` と `MISSING_GLOBALS` を維持しつつ拡張する。確信できる場合だけ名前・型・キー名を `提案:` に入れ、対象分類で確信できない場合は従来の汎用提案も含めて `提案:` を omit する。元のメッセージ・行番号・抜粋と `console` / 未提供グローバル専用提案は維持する。検証: `cd packages/spirits && bun test test/format.test.ts` で、3分類、誤ったヒントと曖昧な候補の抑止、長さ・候補数、既存の専用提案が通る
- [ ] 3.2 `packages/spirits/src/repl/cell.ts` を、失敗時だけ子のメタデータ検査結果を `formatRuntimeError` へ渡す形に接続する。成功時の検査、親との IPC、ログ形式、コンテキスト維持は変えない。検証: `cd packages/spirits && bun test test/cell.test.ts` で、永続変数からの候補、値の漏えい防止、getter / Proxy の副作用の抑止、エラー後のコンテキスト維持が通る
- [ ] 3.3 `packages/spirits/test/rlm-cell.test.ts` に、root と `rlm` の子の両方で同じ安全なヒント規則と専用提案の優先順位を固定するケースを加える。検証: `cd packages/spirits && bun test test/rlm-cell.test.ts` が通る
- [ ] 3.4 `docs/spirits-m1-repl.md` の §6 を、3分類のヒント、公開中のホスト関数と一意の最良候補の条件、240文字・3件・80文字の上限、確信不能時の **BREAKING** な omit、値・getter / Proxy を出さない制約、`tsrepl_cell` の形式不変に合わせて更新する。検証: `git diff --check -- docs/spirits-m1-repl.md` と `rg -n "240|80|3件|getter|Proxy|omit|tsrepl_cell|一意|公開中" docs/spirits-m1-repl.md` が通る

## 4. 統合検証とログ比較

待つグループ: 1, 2, 3

- [ ] 4.1 リポジトリのルートで `bun run check` と `bun run test:all` を全出力で実行し、型検査・アーキテクチャ検査・既存テストを含めて通す。検証: 2つのコマンドの終了コードが0である
- [ ] 4.2 `bash scripts/test-clean-env.sh check test` と `openspec validate improve-cell-error-hints --strict` を実行し、CIと同じ環境と delta spec の整合性を確認する。検証: 2つのコマンドの終了コードが0である
- [ ] 4.3 1.1 と同じ一時スクリプトを変更後のログにも適用し、同じセッション集合・期間で総セル数、`outcome` 別件数、`error` 率を比較する。実ログが無い場合は合成メタデータだけでスクリプトを検証し、実ログ比較は Workflow follow-up に未確認として残す。検証: `bun /tmp/spirits-cell-error-rate.ts` の before / after JSON、または未確認の注記が残る

## Workflow follow-up

- 変更後の実セッションログが apply 時点に無い場合、同じクエリと期間で after を取り、エラー率の変化を未確認のまま記録する。ログ本文や個人情報を成果物に転記しない。
