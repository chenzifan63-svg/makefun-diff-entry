# makefun-diff-entry

[![make.fun · Diff Speed](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![Rank](https://make.fun/badge/diff-speed-01-run-20261126/chenzifan63-svg/makefun-diff-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard)
[![Reward](https://make.fun/badge/diff-speed-01-run-20261126/chenzifan63-svg/makefun-diff-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

Dependency-free text diff designed to match the make.fun reference output byte for byte. Verified against the official practice cases and independent edge cases.

## Run

Use Node.js 22.18 or newer and the official kit's practice dataset. The entry reads cases.json from the input directory and writes answers.json to the output directory.

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

MIT licensed.

## How the solver stays exact

The difficult case is ambiguous repeated lines: an arbitrary longest common subsequence can produce the right edit distance but the wrong patch. The solver first handles the common ends exactly as the reference does. In the middle it considers lines that occur only once in each side. A fingerprint-based table locates possible matches; only exact string equality accepts a candidate. A longest increasing subsequence of their positions forms a candidate chain, **not** a set of presumed matches.

To certify an anchor, consider its nearest matched chain anchors on either side, allowing virtual file boundaries. If a shortest path skipped every one of the `r` chain anchors between those bounds, it would need at least `2r` edits: each omitted unique line must be deleted and reinserted. Conversely, a concrete path through the chain costs no more than the sum of the intervening gap costs. Each gap cost is obtained by matching its easy edges and deleting/inserting all remaining lines. If this upper bound is strictly smaller than `2r` for every interval that straddles an anchor, no shortest path can omit that anchor. Prefix minima and suffix maxima test all intervals without enumerating them.

Only certified anchors become cuts. All shortest scripts must visit each such match, at the fixed minimum edit depth of its prefix. On each intervening region the solver uses the original furthest-reaching Myers frontier and the same deletion-first tie rule. It trims a common prefix inside those regions, not a common suffix, so it does not independently force a different alignment of duplicated trailing lines. If it finds no useful unique matches, it runs exact Myers without cuts.

The solver keeps no state between cases. Inputs, outputs and practice-specific tables are not embedded. Validation includes the official process-driver practice grade and deterministic regrade, independently seeded generator inputs, exhaustive short pairs, and randomized tests covering duplicates, moves, hash collisions, CRLF, and missing terminal newlines. Local timings include their particular Node runtime and hardware and are not leaderboard predictions.

The per-case working representation interns lines into integer tokens using exact equality. The hash table falls back to an exact string map if it encounters a large collision cluster, and matching consecutive lines can reuse the tokens from the other side. Frontier rows share one flat scratch array within a case. A feasible edit bound from the candidate chain also drops diagonals that cannot reach the destination with their remaining edits. This removes only impossible frontier states; reaching the goal still takes the same furthest-reaching, deletion-first path. An edit stores its old cursor and direction; its new cursor follows from the cumulative insertion/deletion counts.

All token tables, scratch space and edits belong to the individual case, including the reusable scratch array. No case data is cached across cases.
