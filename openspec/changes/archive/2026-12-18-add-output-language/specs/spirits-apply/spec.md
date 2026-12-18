# Spec Delta

## MODIFIED Requirements

### Requirement: 指示文と出力の言語
システムがモデルに渡す塊の指示文（同梱スキル `sprt-opsx-apply` の本文と、節の見出し・説明）は、OpenSpec の apply と同じく英語でなければならない。(SHALL) 最後のメッセージの見出しは `Decisions`・`Deviations from design`・`Interfaces for later chunks`・`Remaining issues` の 4 つで固定し、見出しの下の文は「出力言語の節があればその言語、無ければ change の文書の言語」で書かせなければならない。(SHALL)

#### Scenario: 日本語の change
- **GIVEN** 出力言語の節が無く、change の文書が日本語で書かれている
- **WHEN** 塊が終わる
- **THEN** 最後のメッセージは上の 4 つの見出しを持ち、その下の文は日本語で書かれる

#### Scenario: 出力言語の節がある change
- **GIVEN** 出力言語の節が `ja_JP` を指しており、change の文書が英語で書かれている
- **WHEN** 塊が終わる
- **THEN** 最後のメッセージは上の 4 つの見出しを持ち、その下の文は日本語で書かれる
