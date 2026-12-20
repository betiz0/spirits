## Verification Report: reinforce-output-language

### Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 7/7 tasks, 4 reqs (3 MODIFIED + 1 ADDED), 0 removals/renames |
| Correctness  | 4/4 reqs covered, all scenarios covered |
| Coherence    | Followed (D1-D7), 2 suggestions |

### Completeness

- **Task Completion**: `taskTrackingConfigured` is true; `progress` is 7/7 complete, `remaining` 0. No incomplete checkboxes. All seven task descriptions are present and evaluable.
- **Spec Coverage**: delta specs are readable at `openspec/changes/reinforce-output-language/specs/output-language/spec.md`. Four requirements are checked: three MODIFIED (`出力言語の設定は全体の設定ファイルだけから読む`, `出力言語の節を足す条件`, `出力言語の節の中身`) and one ADDED (`出力言語の再掲をリクエストの末尾に足す`). No REMOVED or RENAMED entries. All four have implementation evidence (see Correctness). No CRITICAL issue.

### Correctness

**Requirement Implementation Mapping** (all four found):

- `resolveOutputLanguage` accepts any non-empty trimmed string and drops non-strings and empty values — `packages/spirits/src/config.ts:684`. The `LOCALE_TAG_PATTERN` gate was removed from acceptance and kept only for name resolution, matching design D1.
- `resolveOutputLanguageName` normalizes a locale-shaped value through `Intl.Locale`, names it with `Intl.DisplayNames` in English and in the language itself, collapses equal names, and falls back to the written value on exception / missing English name / non-locale shape — `packages/spirits/src/config.ts:699`. Matches design D2.
- The section is added whenever `outputLanguage !== undefined`, English included, and the key `spirits_output_language` is unchanged — `packages/spirits/src/harness/install.ts:174`. `isEnglishLanguage` and `BASE_LANGUAGE_ENGLISH` are gone. Matches design D3.
- The five section lines match design D3 exactly, including the `Output language: <name>` first line — `packages/spirits/src/harness/install.ts:74`.
- The reminder is registered only when a language resolved and appends to the last message's body regardless of kind, joining a string with `\n\n` and appending a text part to an array, returning `undefined` when there is no body — `packages/spirits/src/harness/install.ts:89`, `:101`, `:184`. Matches design D4.
- Doc comments in `config.ts` and `constants.ts` and the `output.language` row in `packages/spirits/README.md:291` describe the new behavior; the README row matches `resolveOutputLanguage` and the section/reminder behavior.

**Scenario Coverage**:

- `有効な値が読まれる` — `packages/spirits/test/config.test.ts` (`resolveOutputLanguage` `ja_JP`).
- `不正な値は未設定として扱う` — `packages/spirits/test/config.test.ts` (numbers, booleans, arrays, empty, whitespace).
- `プロジェクトの設定ファイルは候補にしない` — `packages/spirits/test/extension-degradation.test.ts` (`output.language in the project settings file adds no section`).
- `変更は /reload で反映する` — `packages/spirits/test/extension-degradation.test.ts` (`an output.language written after the load lands on the next load`).
- `ロケール形式に合わない文字列も値として読まれる` — `packages/spirits/test/config.test.ts` (`Written Cantonese（書面粵語）`).
- `日本語の設定で節が 1 つ足される` / `未設定では足さない` / `英語のロケールでは足さない` / `基底言語だけの en でも足さない` — `packages/spirits/test/harness-install.test.ts` (resolved-language section, unset, `en_US`, `en`).
- `3 点だけを述べる` — the five-line equality assertion in `packages/spirits/test/harness-install.test.ts` pins the section to exactly the five lines.
- `見出しの言語を変えさせない` — the section text carries the heading rule; asserted by the same five-line equality.
- `英語の値は 1 つの言語名になる` (`en_GB` → `British English`) / `ロケール形式でない値はそのまま言語名になる` / `英語名が取れないタグは値のままになる` (`ryu_JP`) — `packages/spirits/test/harness-install.test.ts` and `packages/spirits/test/config.test.ts`.
- ADDED scenarios: `設定されているとき末尾に再掲が足される` (string body), `末尾がシステムメッセージの中継パッチでも再掲が足される`, `未設定では再掲を足さない` — `packages/spirits/test/harness-install.test.ts`; `再掲はセッションに残らない` and `境界より前の会話を戻さない` — `packages/spirits/test/extension-degradation.test.ts` (real `SessionManager` file session, `/spirits-clear` boundary, session file checked for `Reminder:`).

No scenario appears uncovered.

### Coherence

- **Design Adherence**: D1 (accept any non-empty string), D2 (`Intl` naming, no table), D3 (five-line section, English no longer excluded, key unchanged), D4 (`context_with_system`, last-message body, request-only), D6 (test placement), and D7 (README only, skills and types untouched) are all followed. D5 (keep current scenario names in MODIFIED blocks) is followed and is the reason two scenario names read opposite to their bodies; the design records this as a trade-off.
- **Code Pattern Consistency**: new code is file-local, uses the existing JSDoc style and tabs, and adds no new layer, dependency, or ambient type. `AgentMessage` comes from `packages/spirits/src/types/host.ts:104`, derived from the host's published `ContextEvent`. No significant deviation.

### Issues by Priority

#### CRITICAL

None.

#### WARNING

None.

#### SUGGESTION

1. **Spec scenario names contradict their bodies in the MODIFIED blocks** — `openspec/changes/reinforce-output-language/specs/output-language/spec.md` keeps `英語のロケールでは足さない` and `基底言語だけの en でも足さない` while their `THEN` now says the section appears. This is forced by `openspec validate --strict` and recorded in design D5, so it is intentional. Recommendation: keep the design D5 note and add a one-line comment in the delta spec so a future reader does not "fix" the body back to the old behavior.
2. **No test for the no-body last message** — design D4 states that a request whose last message has no body returns `undefined`, and `appendToLastMessage` (`packages/spirits/src/harness/install.ts:101`) implements it, but no test exercises a last message without a body (for example a custom message). Recommendation: add a case in `packages/spirits/test/harness-install.test.ts` that a body-less last message leaves the request unchanged.

### Final Assessment

No critical issues or warnings. 2 suggestion(s) to consider. Ready for archive (with noted improvements).

Verification evidence: `bash scripts/test-clean-env.sh check test` passed (`ok - all suites passed with no spirits or pi variables in the environment`, 2537 pass / 0 fail), `openspec validate reinforce-output-language --strict` returned `Change 'reinforce-output-language' is valid`, and the three touched test files pass on their own (`test/config.test.ts` + `test/harness-install.test.ts` 56 pass, `test/extension-degradation.test.ts` 35 pass).
