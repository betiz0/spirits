# Proposal

## Why

`memory/notes.md` は追記のみで、モデルに見えるのは抜粋の行数(既定 20)の末尾だけなので、その前の行は誰も見えないまま溜まる。重複した行と、新しい行に置き換わった古い行が整理候補に挙がるのは 200 行を超えてからで、それまでは抜粋の価値だけが下がり続ける (intent A1)。

## What Changes

- **BREAKING** `note()` が書く行に名前を付ける。形は `- <ISO 8601> [<名前>] <text>` で、名前はセッションの作業ディレクトリの最後の要素。行の読み出しは先頭の `[名前] ` を常に名前と解釈するため、旧形式の行で本文が `[名前] ` で始まるものは名前付き行として扱われる(利用者の決定 Q-1=3。旧行の誤認保護は保証しない) (intent A2)。
- **BREAKING** 起動条件を満たした `notes.md` を裏で自動整理し、ファイルを書き換える。既存 spec の「行数上限を超えたファイルを自動で削除・変更してはならない」を `notes.md` についてだけ改める (intent A6)。
- TUI セッションの開始(startup と new)で、(a) `notes.md` の行数が抜粋の行数の 2 倍を超える、(b) 前回の整理より後に追記された行が抜粋の行数以上ある、の両方を満たすとき整理を開始する。開始ハンドラはモード・reason・モデル・実行中の確認だけを同期で行い、ファイルの読み取り・原文保存・モデル呼び出し・書き換えはすべて裏で走る。セッションは整理を待たない (intent A3)。
- 整理を始めるときに元の全文を `memory/archive/notes-<時刻>.md` に保存し、その時刻(ミリ秒精度)を前回の整理の時刻とする。結果がどうでも、次の整理は条件を再び満たすまで行わない (intent A4)。
- モデルには番号付きの行を渡し、統合(同じ内容の複数行を 1 行にまとめる)と削除(新しい行に置き換わった古い行を消す)の 2 種類の操作だけを決まった形で答えさせる。ファイルは spirits が書き換え、モデルに全文を書き直させない (intent A5)。
- 操作の適用は spirits が固定の規則で行う。操作ごとの単独妥当性(番号の存在、規則適合、削除は置き換え行が対象より厳密に新しいこと)を先に確かめ、有効な操作だけを回答順に受け付け、受け済みの操作と行が重なる有効操作は捨てる。統合行は元の行のうち最も新しい行の位置と時刻に `(×n)` 付きで置く (intent A5)。
- 書き換えは同一ディレクトリの一時ファイルへ書いてから置換し、書き込みに失敗しても元の `notes.md` を変更しない。整理中の `note()` 追記と最終読み直しから置換までをプロセス内で直列化し、追記された行を消さない。読み直したファイルの先頭がスナップショットと一致しないときは何も書かない (intent A5)。
- 整理のモデルはセッションの選択を解決した物理モデルと思考レベルで呼ぶ(`spirits/auto` は rlm の子と同じ解決を使う)。モデルが決められないときはファイルを変えず、失敗を 1 行で知らせる (intent A3)。
- 結果と失敗は 1 行で知らせる。パスと理由など画面に出す外部由来の文字列は制御文字をエスケープして 1 行を保つ (intent A3、A5)。

## Capabilities

### New Capabilities

- 無し(既存 capability の変更のみ)。

### Modified Capabilities

- `continual-harness`: MODIFIED「note によるメモリ追記」(追記する行に名前を付ける)と「メモリの整理候補」(自動削除・変更の禁止を `notes.md` の整理についてだけ改める)。ADDED として `notes.md` の自動整理の要件群(起動条件と裏での実行、archive と前回の整理の時刻、モデルへの操作指示、操作の適用規則、結果と失敗の知らせ)を追加する。

## Impact

- 実装: `packages/spirits/src/harness/memory.ts`(`note` の行形式と追記の直列化)、`packages/spirits/src/harness/install.ts`(`session_start` 配線と子モデル解決関数の受け取り)、`packages/spirits/src/harness/paths.ts`(archive の置き場と名前の組み立て)、整理本体の新設モジュール `packages/spirits/src/harness/notes-compaction.ts`(harness 層)、`packages/spirits/src/shared/regular-file.ts`(一時ファイル+rename による原子的書き換え)、`packages/spirits/src/routing/child.ts`(解決関数のコンテキストを `session_start` で使える `ExtensionContext` の必要フィールドへ狭める。既存の rlm 経路は回帰テストで確認)、`packages/spirits/src/index.ts`(rlm と同じ子モデル解決関数の注入)、`packages/spirits/src/config.ts`(整理条件の閾値は既存の `previewLines` を流用)、`packages/spirits/src/constants.ts`(行形式・`(×n)` 印・archive 名・エスケープの固定値)。
- ホストの公開面への依存(使う exports): `@earendil-works/pi-coding-agent` の `session_start` イベント(`SessionStartEvent.reason`、`ExtensionContext.mode` / `model` / `thinkingLevel` / `cwd`)と `ui.notify`、整理の子セッションに `createAgentSession` / `SessionManager` / `DefaultResourceLoader`(`rlm/spawn.ts` と同じ公開面)、`notes.md` の追記と書き換えの直列化に公開 export `withFileMutationQueue`。routing の子モデル解決は harness が import せず、entry 層の注入で受ける(rlm と同じ形)。ホスト側の変更は不要で、ソース差分は 0 のまま。
- 固定値・配布物への影響: 固定値は `constants.ts` に集約し、新しい環境変数・設定項目は足さない。配布物(バイナリ・バンドル・install.sh)への影響は無し。
- 依存: 新しい依存は無し。
- 文書: `docs/spirits-m4-harness.md`、`docs/spirits-design.md`、README.md / README.ja.md / README.zh.md / README.de-CH.md。
