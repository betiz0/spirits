# 失敗の型

CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | add-intent-edit-html, add-review-html, show-report-digest-at-run-end | 2026-12-17
画面に出す外部由来の文字列 | propose, review, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display, add-openspec-bootstrap, show-report-digest-at-run-end | 2026-12-17
ファイルの実体の確認 | propose, review, apply | 利用者のファイルを読み書きする処理は、リンクと通常ファイル以外を区別し、既存の内容を壊さない。shared/regular-file.ts を使う | add-project-role-settings, add-intent-edit-html, serve-intent-html, add-review-html, add-openspec-bootstrap, add-spirits-apply | 2026-12-15
