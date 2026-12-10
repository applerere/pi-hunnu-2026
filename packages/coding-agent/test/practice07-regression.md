# Practice 07: regression and baseline comparison

This suite implements the regression part of the acceptance conditions in
`docs/requirements.md` for the group's two features: `/tree` full-text search and
assistant text folding. Expected values are captured from the course baseline
`c3cc91632d0a1950fb122605b190233f2aa0006e` and stored in `practice07-baseline.json`.

The tests assert only behavior that must stay identical between the baseline and the
group version. The new behavior itself is covered by the feature PRs; this suite is
the comparison harness for practice 08.

## Run

From `packages/coding-agent`:

```bash
node ../../node_modules/vitest/dist/cli.js --run test/practice07-regression.test.ts
```

## Fixed tree

```
user-1 -> asst-1 -> model-1 -> user-2 -> asst-tool-only -> toolresult-1 -> user-3 -> asst-3
```

`asst-3` is the current leaf, `asst-1` is labeled `baseline-label`, and `asst-3` has a
long reply with `earlyword` inside the first 200 characters and `lateword` after them.
Counts use the `(selected/total)` footer of the tree list.

## Baseline comparison matrix

| Check | Baseline | Group version | Where |
| --- | --- | --- | --- |
| `/tree` default / no-tools / user-only / labeled-only / all node counts | 6 / 5 / 3 / 1 / 7 | must stay 6 / 5 / 3 / 1 / 7 | test file |
| Search within the first 200 characters | 1 hit | must stay 1 hit | test file |
| Search `lateword` after 200 characters | 0 hits | expected 1 hit plus snippet | practice 08, manual or feature test |
| Label search, rename old label no longer matches | works | must stay the same | test file |
| Enter jumps, Escape clears search then closes | works | must stay the same | test file |
| Bash execution preview under `Ctrl+O` | 20 lines | must stay 20 lines | test file |
| `read` error preview under `Ctrl+O` | 10 lines | must stay 10 lines | test file |
| `read` result collapsed | hidden | must stay hidden | test file |
| Fallback tool result preview | 10 lines | must stay 10 lines | test file |
| Assistant reply at exactly 20 lines | fully visible, no hint | must stay fully visible, no hint | test file |
| Assistant reply at 21 lines | fully visible | expected 20 lines plus hint | practice 08, manual or feature test |
| Streaming assistant reply | never folded | must stay unfolded | test file |
| Tool-call-only assistant message | no fold hint | must stay without hint | test file |

## Updating the baseline

Change `practice07-baseline.json` only when a behavior change is intentional and
reviewed. Regenerate the affected values by running the suite and comparing the
failure output with the old JSON. Do not overwrite the baseline to hide a regression.

## Notes

- `read` hides its result entirely while collapsed. The 10-line cap applies to error
  output, which is what the requirements call "read 10 lines".
- `Ctrl+O` inside `/tree` cycles filters; the 20-line bash preview is the
  `BashExecutionComponent` used for `!` commands in the main transcript.
