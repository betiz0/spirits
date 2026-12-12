## 検証レポート: serve-intent-html

### サマリー
| 観点 | 状態 |
|---|---|
| 完全性 | 11/11 タスク完了。仕様の 1 MODIFIED + 9 ADDED 要件を確認 |
| 正確性 | 9/10 要件は明確に一致。36 シナリオを確認し、一部はテスト根拠が不足 |
| 一貫性 | 実装は設計の大半に沿い、アーキテクチャ検査に合格。待ち受けアドレスの仕様・設計に不一致あり |

### 重大
なし。タスクはすべて完了扱いです。

### 警告
1. **待ち受けアドレスの既定値の扱いが成果物間で不一致** (`openspec/changes/serve-intent-html/specs/opsx-intent/spec.md:104-120`, `design.md:52-57`, `tasks.md:6`, `packages/spirits/src/config.ts:141-149`)。仕様は「未設定または読めない値」ならアドレスとポートを既定値にすると読めます。一方、設計・タスク・実装は空でないアドレスを検証せず bind に渡す方針です。無効なアドレスは既定の `0.0.0.0` に戻らず、listen 失敗の通知になります。仕様を「ポートの読めない値」と明確化して設計に揃えるか、アドレスの検証と既定値へのフォールバックを実装してください。
2. **`intent.html` が存在しない場合の 404 に専用テストがない** (`spec.md:81-84`, `packages/spirits/src/harness/intent/serve.ts:210-220`, `packages/spirits/test/harness-intent-html-serve.test.ts:285-323`)。実装は `lstat` 失敗を 404 にしていますが、現在の拒否テストは未解決 change、別パス、ディレクトリ、symlink を扱い、change が解決できてファイルだけが無いケースを試していません。ファイルを作らない change を解決させて GET が 404 になるテストを追加してください。
3. **propose と実サーバーの結合、および bind 失敗時の書き込み維持を直接検査していない** (`spec.md:16-32`, `packages/spirits/src/harness/intent/html.ts:343-356`, `serve.ts:139-160`, `index.ts:264-304`)。propose テストは serving を stub 化し、bind 失敗テストはサーバー単体で実行しています (`harness-intent-html.test.ts:557-601`, `harness-intent-html-serve.test.ts:380-427`)。実サーバーを注入した propose がページを書いて配信を開始すること、および使用中ポートでもページと run が維持され URL を出さないことを結合テストしてください。

### 提案
なし。

### 未検証
- **シナリオ対象範囲**: 上記 2 件（ファイル欠落の 404、propose と実サーバー／bind 失敗の結合）は、実装上の経路はありますが直接的なテスト証拠がありません。
- **実機ネットワークの follow-up** (`tasks.md:29-32`): SSH 端末・VPN 接続の Android からの実ブラウザ接続と、コンテナのポート公開は実行していません。現テストは loopback 上でサーバーを動かし、URL 用 IP は注入値です。

### 検証した実装と証拠
- 読み取り専用 HTTP は GET/HEAD、クエリ、再読込、複数 change、パストラバーサル拒否、非通常ファイル拒否、POST/OPTIONS 拒否を実装しています (`serve.ts:187-230, 268-300`)。
- 起動は最初の TUI 書き込み後で、待ち受け失敗を一度通知し再試行せず、終了時に閉じて `unref` します (`serve.ts:92-160, 256-259`)。同じサーバーを propose と apply に注入しています (`index.ts:264-304`)。
- URL は待ち受けポートと非ループバック IPv4 を使い、成功通知にのみ追加します (`serve.ts:160-175`, `html.ts:343-354`, `commands/register.ts:556-568`, `shared/intent-html-serving.ts:48-50`)。README 4 言語と設計書にも説明があります。
- 対象テスト: **113 passed / 0 failed** (`harness-intent-html-serve`, `harness-intent-html`, `commands-intent-apply`, `config`, `architecture-conventions`)。
- `bun run check`: 成功。`openspec validate serve-intent-html --strict`: 有効。

### 最終評価
重大な問題はありません。警告は 3 件です。**待ち受けアドレスの契約、シナリオ対象範囲、および実機ネットワークの follow-up は未検証または不一致が残るため、アーカイブ準備完了とは判定しません。**