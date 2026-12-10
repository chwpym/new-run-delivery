---
name: encoding-integrity
description: Audit and conservatively repair UTF-8/text encoding corruption in source, config, logs, and persisted content without changing business logic or code syntax.
---

# Encoding Integrity

Use this skill when the user reports broken accents/symbols (mojibake like `?`, `Ã`, `�`), asks to audit encoding, or asks to verify text was not corrupted by tooling/agents.

## Non-negotiable rules

- **Preserve meaning and behavior.** Fix encoding/corruption only; do not refactor, redesign, or change business logic.
- **Never do global blind replacement of `?`.** A `?` may be valid syntax (`?:`, `?.`, `??`) or an intentional character.
- **Preserve JS/TS/JSX syntax/operators exactly:** `?`, `?.`, `??`, `:`, `||`, `&&`, `!`, `=>`, `<`, `>`, `{}`, `[]`, `()`, quotes, template literals.
- **Minimal diff.** Touch only files/lines with proven corruption or required encoding-safety config.
- **No destructive data actions.** No DB reset/delete/migration that discards data. Preserve backups/local data.
- **If original text cannot be recovered with confidence, do not guess.** Report it and ask for confirmation.

## Workflow

1. **Inspect before editing**
   - Run `git status` and `git diff` first; identify already-modified files and avoid reverting user work.
   - Search for corruption signals: replacement char (`U+FFFD`/`�`), suspicious `?` inside words, `Ã§Ã£Ã¡Ã©Ã³` sequences, broken PT-BR words (`n?o`, `configura??o`).
   - Distinguish real mojibake from valid operators by context (token/type position, surrounding code).
   - Inspect recent history when needed: `git log --oneline -n 10`, `git blame` on affected lines.

2. **Find root cause (report it)**
   - Check file encoding/BOM consistency (`.ts/.tsx/.js/.json/.md/.css/.html` should be UTF-8; avoid mixed BOM).
   - Check HTML `<meta charset="utf-8">` / Next.js layout/head.
   - Check API/response/content-type where text is emitted.
   - Check DB/storage read-write paths (JSON serialization, localStorage/IndexedDB, import/export).
   - Check log generation/export and UI render paths for corrupted literals.
   - Check editor/formatter/tooling configs (`.editorconfig`, VS Code settings, Prettier/ESLint) only if they plausibly cause corruption.

3. **Repair conservatively**
   - Restore corrupted literals/messages/comments only when the intended text is obvious from context, nearby code, or git history.
   - Prefer fixing source literals over adding runtime band-aids.
   - If corruption is only in generated/runtime data (e.g. old logs/DB records), do not rewrite historical data silently; report and offer a safe path.
   - When a syntax token was damaged (`?:`, `??`, `?.`, `&&`, `||`), restore it by reading surrounding code and compiling/typechecking.

4. **Add/adjust integrity checks (when appropriate)**
   - Add a small automated test that round-trips critical strings through the same encode/decode/storage path used by the app.
   - Required sample characters: `á à â ã é ê í ó ô õ ú ç Á Ã Ç`
   - Include real UI/log phrases affected by the bug (e.g. "não", "configuração", "próxima", "última", "automática").
   - If no test harness exists, provide a minimal script/check and document how to run it.

5. **Validate**
   - Run the project's available checks: TypeScript typecheck, ESLint (if configured), tests, and build.
   - If a command cannot run, report exact reason/output.
   - Confirm no syntax/operators were changed accidentally (`git diff` review).

## Output/report format

- **Cause:** what corrupted the text (or "unknown; evidence: ...").
- **Files changed:** list with brief reason.
- **Text restored:** key strings fixed.
- **Operators/syntax checked:** confirm `? : ?? ?. || && =>` preserved where relevant.
- **Validation:** commands run + pass/fail.
- **Unresolved/risky:** any text not safely recoverable; ask before guessing.
