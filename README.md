[![make.fun · u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/AhmadTurki182/undervisited-radar-20261204-v2/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/leaderboard)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/AhmadTurki182/undervisited-radar-20261204-v2/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

# Undervisited Radar

A ranking program for make.fun's **Undervisited Radar: Rank the Next Roblox
Breakout** bounty. From one JSON snapshot of game records it writes a ranked
shortlist (at most 10 ids) of the games most likely to pass 100,000 total
visits within the following month. Only games under 25,000 visits may be
ranked.

## How it ranks

The hidden snapshots are simulated, so the ranking is fitted to the kit's
practice snapshots rather than to real-world Roblox instinct:

- **Forward projection.** Each game is projected 30 days ahead at the daily
  growth its last 7 days show, but only a share of that growth is assumed to
  last. The lasting share rises with the favorites-to-visits ratio and the
  average session length — the simulation's noisy signals of staying power.
  In the practice set, games with favorites at 6% or more of visits and
  sessions of 15 minutes or more kept about 42% of their growth, against
  about 16% for low-favorites, short-session games. Projected total as a
  share of 100,000 is the game's coverage; games at 0.6 or better are
  ranked, strongest first.
- **Spike removal.** A day over 3x the previous cleaned day is replaced by
  that day, so one viral day cannot lift the recent level or bend the growth
  fit. In the practice set, breakouts never jumped more than about 2.4x in
  a single day, while one in eight non-breakouts did — the single-spike game
  is the trap this bounty warns about.
- **New games cut down.** Launches with 3 or fewer days of history and young
  games with 4–5 days have their coverage cut to 0.25 and 0.35. Most of them
  fizzle, so they are treated as long shots and must earn their place at a
  discount.
- **Dead weeks.** When almost no game is growing (fewer than 4.1% of eligible
  games grow 10% or more per day) and the established games' daily visits
  are sliding, the week is one where nothing breaks out and the answer is an
  empty list — worth 1 there, while any pick scores 0.

## Run it

The grader runs `node /bot/main.ts` with no arguments. The program reads the
input directory named by `MAKEFUN_INPUT_DIR` (`/input` in the container) and
writes `<id>.out` files to the directory named by `MAKEFUN_OUTPUT_DIR`
(`/output` in the container), each as `{"ranked": [...]}`. For local testing,
`INPUT_DIR` and `OUTPUT_DIR` are aliases for the same two directories. It is
deterministic, uses no network, and runs in milliseconds on a snapshot of a
few hundred games. To reproduce the scores, put one `.in` file in a
directory, run `INPUT_DIR=<dir> OUTPUT_DIR=<out> node main.ts`, then score
`<out>/<id>.out` with the kit's checker:
`node examples/reference/checker/pack/main.ts <input> <reference> <answer>`.

## Local scores

`makefun grade-local` on the kit's 13 public examples (driver: process,
commit `9b196ef`): **84 of 100 points, 11 of 13 cases passed**.

- ex1: 4 of 4
- p01, p03, p05–p12: 8 of 8 each
- p02: 0 of 8; p04: 0 of 8 (the two near-miss cases — both below the 0.4 bar)

A second revision lowered the pick bar from 0.6 to 0.5 to catch the p02/p04
near-misses; it scored 76 (p01 and p03 fell to 0 while p04 rose to 8), so it
was reverted to 0.6 and the final commit re-graded at 84.
