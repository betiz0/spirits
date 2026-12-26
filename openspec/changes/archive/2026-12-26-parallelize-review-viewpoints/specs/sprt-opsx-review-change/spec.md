# Spec Delta

## ADDED Requirements

### Requirement: Phase 1 の観点の並列分担
スキルは、tsrepl のツール説明に `parallel` の案内があるときだけ、Phase 1 の観点を「A・B」「C・D」「F」の 3 つの子に分け、親が準備を終えた後に 1 つのセルで `Promise.allSettled` を使い `rlm(prompt, { parallel: true, maxDepth: 1 })` で起動しなければならない。(SHALL) 案内が無い環境では 1 人で全観点を見る。(SHALL) Pre-collection、E、Intent の照合、Phase 2 は親が行い、Phase 2 は変えない。(MUST)

#### Scenario: parallel の案内がある環境での分担
- **WHEN** tsrepl のツール説明に `parallel` の案内があり、前回のレビュー結果が無い
- **THEN** Phase 1 は「A・B」「C・D」「F」の 3 子に分担され、Pre-collection、E、Intent の照合は親が行う

#### Scenario: parallel の案内が無い環境
- **WHEN** tsrepl のツール説明に `parallel` の案内が無い
- **THEN** 観点を分けず、今までどおり 1 人で全観点を見る

#### Scenario: Phase 2 は変えない
- **WHEN** 前回のレビュー結果があり Phase 2 でレビューする
- **THEN** 子は起動せず、Phase 2 の手順は変更せずに親が行う

### Requirement: 並列レビューの子への渡し方と返り値
スキルは、子へ SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た観点別情報だけを渡し、観点の本文を prompt に写してはならない。(MUST NOT) 子にファイルの作成・変更、テストの実行、担当外の観点の指摘を禁じ、観点ごとに場所・問題 1 文・根拠・確信の度合いを返させ、問題が無い観点は「問題なし」と返させなければならない。(SHALL) 重大度、指摘の ID、直し方は書かせない。(MUST NOT)

#### Scenario: 子へ渡す情報
- **WHEN** 親が 3 つの子を起動する
- **THEN** SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た観点別情報が渡され、観点の本文は prompt に含まれない

#### Scenario: 子への禁止
- **WHEN** 子が担当観点を読む
- **THEN** ファイルの作成・変更、テストの実行、担当外の観点の指摘を行わない

#### Scenario: 子の返り値
- **WHEN** 子が担当観点の読み取りを終える
- **THEN** 観点ごとに場所・問題 1 文・根拠・確信の度合いを返し、問題が無い観点は「問題なし」と返し、重大度・指摘の ID・直し方は含まない

### Requirement: 並列レビューの親の確認と失敗の扱い
スキルは、子の指摘の根拠を自分で開いて確かめてから採らなければならない。(MUST) 重複の整理、重大度、判定、レポートは親が行う。(MUST) 子が例外、打ち切り、途中結果で終わった観点は親が自分で見て、子を起動し直さない。(MUST NOT)

#### Scenario: 根拠の確認と判定
- **WHEN** 子から指摘が返る
- **THEN** 親は根拠の場所を自分で開いて確かめ、重複の整理、重大度、判定、レポートを親が行う

#### Scenario: 失敗した観点の扱い
- **WHEN** いずれかの子が例外、打ち切り、または途中結果で終わる
- **THEN** 親がその観点を自分で見て処理し、同じ観点の子を起動し直さない
