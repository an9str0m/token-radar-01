# Token Launch Radar — token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/an9str0m/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/an9str0m/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the make.fun competition
[token-radar-01](https://make.fun/bounty/token-radar-01)
("Build the best token launch radar").

`main.ts` (Node 22, standard library only) reads the sealed DefiLlama
snapshot at `/input/snapshot.json` and builds a radar of the protocols
that record no token: which of them a launch would be worth most, and
what a reader should do to farm each one.

The board ranks 198 of the snapshot's 342 tokenless records. It applies
the snapshot's own watchlist definition — no token recorded, and not a
wrapped, staked or bridged product of a token that trades, an exchange
product or a later version of one — and drops only that definition's
$50M TVL floor, because early is the point. All 40 watchlist protocols
are covered.

The implied value of each protocol is

    TVL × peer multiple × momentum × persistence

where the peer multiple is the median market-cap/TVL of the snapshot's
own priced tokened protocols in the same category (ratios winsorised at
3×, the category median blended toward the all-category median by peer
count), momentum leans on the seven-day TVL change (a 20% rise earns
5%, capped at ±10%), and persistence adds 2% per year tracked with no
token, capped at 10%. No protocol is named in the model: every figure
comes from the snapshot's ten fields, and the same input always gives
the same board.

The hand-in is a static dashboard (`dashboard/`, no network) with a
sortable, filterable board, a detail view per protocol showing the
record, the value's workings and a five-to-seven-step farm plan with
costs and times, plus `board.json` and the `dossier.json` the judge
reads, both written by the program on every run.

Run it with:

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
