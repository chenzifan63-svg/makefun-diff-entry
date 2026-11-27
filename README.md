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
