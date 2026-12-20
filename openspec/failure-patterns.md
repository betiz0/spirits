# 失敗の型

CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | add-intent-edit-html, add-review-html, show-report-digest-at-run-end | 2026-12-17
画面に出す外部由来の文字列 | propose, review, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display, add-openspec-bootstrap, show-report-digest-at-run-end | 2026-12-17
ファイルの実体の確認 | propose, review, apply | 利用者のファイルを読み書きする処理は、リンクと通常ファイル以外を区別し、既存の内容を壊さない。shared/regular-file.ts を使う | add-project-role-settings, add-intent-edit-html, serve-intent-html, add-review-html, add-openspec-bootstrap, add-spirits-apply | 2026-12-15
静的観点の適用範囲の欠落 | review, apply | 審査手順の適用範囲を規定するときは外部指示を取得できる場合とできない場合の両方で観点一覧の末尾まで対象に含むことを照合する。 | add-output-language | 2026-12-18
外部 API の例外範囲 | review, apply | 正規化後の表示名取得も例外を投げるため、代替値を返す処理は変換の全段階を覆うことを確認する。 | reinforce-output-language | 2026-12-20
旧形式の判別と移行処理の接続漏れ | review, apply | 旧形式を読めることだけで完了とせず、移行を担う入口から起動して取得回数と保存状態の変化を確かめる。 | bundle-bun-in-managed-set | 2026-12-20
旧形式の移行と取得可能な起動条件 | review, apply | 旧形式の再導入を加える際は取得元を持たない起動方式でも導入済み一式を取得なしで起動できることを確かめる。 | bundle-bun-in-managed-set | 2026-12-20
