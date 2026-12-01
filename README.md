# token-radar-01 — v6 (revision r6)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/astralprogram12/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/astralprogram12/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Bounty: "Build the best token launch radar", https://make.fun/bounty/token-radar-01
Prize: $1,325 total (1st $1,000; 2nd–5th $50; 6th–10th $25). Deadline: Mon 2026-12-14 17:00 WIB.

## What v6 is

- Board: **172 rows** — every own-launch pre-token protocol in the sealed
  snapshot, ranked by implied token value. Rank 1 Steakhouse Financial
  ($122,125,653) to rank 172 Swan DAO ($770,591). All 40 watchlist
  protocols covered. The snapshot's 758 protocols partition exactly once:
  172 on the board + 416 live-token set aside + 170 pre-token products
  set aside (wrapped / staked / bridged products, versioned pools,
  exchange products, native chain layers, live-token sub-products,
  verified non-launches).
- Model `radar-7`: a standardised Ridge-Huber log-log regression fitted
  live from the snapshot's own live-token protocols — features log TVL
  and log1p(age), standardised (mean/SD fitted on the training fold
  only) before the Ridge fit (ridge 20) — plus a hierarchical Empirical
  Bayes category effect (exact category shrinks toward its super-sector
  with k=16, super-sector toward the global mean with k=2, both levels
  clamped to ±0.70 in log space). The 7-day change is not a feature: it
  was dropped on CV evidence as noise for a token's eventual multiple.
  Chain count is not a feature either: it penalised multi-chain
  leaders. Primary-chain tier effects were tested the same way and hurt
  held-out CV, so no tier factor is applied — the fitted model records
  `tier_effects: {}`, every row carries `tier_factor: 1`, and the
  dashboard formula shows "+ category effect" only. No fitted constant,
  category multiple or CV number is hardcoded; the fit and the CV run on
  every run.
- Super-sectors (8): Lending & Credit, Derivatives & Prediction, Spot
  DEXs, Yield & Vaults, Staking & Restaking, Bridging, Stablecoins &
  RWA, Infrastructure & Other. Derivatives & Prediction and Spot DEXs
  are separate super-sectors on purpose: high-multiple derivatives /
  options / prediction markets (super-sector effect +0.70, capped) and
  lower-multiple spot DEXs (+0.26) are different economics. The spot-DEX
  test matches dex, dexs and dexes — DefiLlama spells the category
  'Dexs', which the radar-6 word-boundary test missed, ejecting every
  spot DEX into Infrastructure & Other. 'Indexes' does not match (the
  word boundary fails inside 'indexes').
- Cohort tokenised share: an empirical age-cohort signal fitted from the
  snapshot's own `listed_at` dates — the share of protocols in each age
  band that already trade, smoothed toward the global rate with a
  10-protocol prior. Only protocols that could launch a token are
  counted (474 of the snapshot's 758): the 170 pre-token set-aside
  products that are not their own launch, plus live CEX / Bridge /
  Liquid Staking / Wrapped rows, are excluded from the cohort
  calculation. A row with no listed
  date gets the global rate; a confirmed non-launch gets 0%.

  | Age cohort | Protocols | Already trade | Cohort tokenised share |
  |---|---|---|---|
  | under 90 days | 40 | 14 | 41% |
  | 90–180 days | 26 | 6 | 34% |
  | 180–365 days | 52 | 24 | 49% |
  | 1–2 years | 128 | 60 | 48% |
  | over 2 years | 160 | 135 | 83% |
  | age unknown | 68 | 63 | 64% (global; 93% raw) |

  The over-2-years rate is a historical share, not a forecast: most
  eligible protocols that old already trade, so a still-tokenless one is
  a holdout with higher never-token risk than a 6–18-month-old target.
  The Method tab caption says so, and the detail view of an over-2-years
  row carries a holdout note with the same warning. Each row shows its
  cohort tokenised share and cohort, and an "Est. Drop ($100)" column:
  the illustrative airdrop on a $100 position if 5%–10% of the implied
  value goes to the community. The low end is rounded to cents first
  and the high end is exactly twice it, so every displayed pair is
  literally 2× ($0.22–$0.44, never $0.22–$0.43). A "Strong launches
  only" filter hides the 24 Watch rows in one click (148 Strong, 24
  Watch). Risk Curators and Onchain Capital Allocators (49 rows) carry a
  Curator Caution tag explaining that their TVL is other protocols'
  assets counted again, which is why $2.76B vaults carry thin
  0.03x–0.04x multiples.
- Confirmed non-launches (7 rows: Bittensor dTAO, USDD, Hive Protocol,
  Plume Vaults, Lightning Network, Noble, Mezo Earn) carry 0% cohort
  tokenised share, cohort "Non-launch", a "—" in the Est. Drop column, and honest
  verify/monitor-only farm steps with a $0 expected airdrop — board,
  detail view and Step 7 all agree. Mezo Earn is on the watchlist, so it
  stays as a Watch row; the six newly verified live-token sub-products
  (Apex Omni / APEX, Plasma One and Plasma Saving Vaults / XPL,
  Flux Finance / ONDO, Boros / PENDLE, Bitlayer YBTC Family / BTR)
  are excluded from the board, and chain-native sub-products are caught
  structurally (Plasma → XPL, Mezo → MEZO). Pool share is shown as
  basis points or "1 in N", never as a rounded 0.00%. Ethereum L1 rows
  use a $500 minimum and monthly cadence during low-gas windows, so gas
  never exceeds the position.
- Multi-product families: 15 rows carry a shared-family note (Figure
  Markets, Theo Network, Avant, Exponent, UltraYield, Loopscale,
  Felix) — one token would cover all rows in a family, so their implied
  values overlap. Families merge only on a shared chain or a shared
  category within 730 days of listing, so unrelated same-first-word
  protocols (Katana DEX on Ronin, 2021, vs Katana Pre-Launch on
  Ethereum, 2025) no longer merge.
- Live comparable peers: the first two peer slots go to the closest
  same-super-sector live protocols, so Polymarket, Extended Perps and
  Figure Markets Exchange get genuine Derivatives & Prediction peers
  (Gains Network, Hegic, Veranta) and every Dexs row gets ≥2 Spot DEX
  peers (Serum, STON.fi, Osmosis DEX, …). Staking & Restaking rows get
  same-sector peers without leaking Chain protocols into other rows'
  peers.
- Farm plans: 7 concrete, costed, timed steps per protocol, derived from
  category / chain / TVL / age / 7-day change — chain-aware (lowest-fee
  liquid chain, native asset matched to the chain), with a dilution /
  ROI note and risk warnings. No step ends "..."; longest step 308
  characters; no "a + capital" / "an + consonant" article errors in the
  board.
- Dashboard: static, no network. Sortable/filterable board with
  Implied/TVL, Est. Drop ($100) and Signal columns and watchlist "WL"
  badges, per-protocol detail view in two columns (value + base-anchored
  waterfall + live comparable peers with a Category column on the left,
  the full 7-step farm plan on the right), Live-token tab, Set-aside tab
  (with reasons), Method tab with a live-vs-pre-token log-log scatter
  (axes, ticks, labels, legend, fitted line), a super-sector effects
  bar chart (8 bars: Spot DEXs and Derivatives & Prediction cleanly
  separated), the age-cohort tokenised-share table and the held-out CV
  table. The page recomputes each row's implied value and checks it
  against board.json (172/172 match). Screenshots: 1-board shows 13
  complete rows with breathing room below the last row; 3-filtered
  (Category: Derivatives) shows all 11 rows complete; 4-method is
  captured at 1440×1300 so the full cohort table and final paragraph
  fit with breathing room below.

## How the model was fitted (held-out, not asserted)

Fit set: the 107 live-token protocols with a recorded market cap whose
FDV/TVL ratio lies in [0.005, 5] (26 live candidates trimmed out).
Three cross-validation views of the same fit set, same split discipline
throughout:

| model | CV MAE_log | CV RMSE_log | Spearman | R2_log | Value Spearman | Value R2_log |
|---|---|---|---|---|---|---|
| starter (house, evaluated) | 1.408 | 1.673 | 0.053 | -0.001 | 0.569 | 0.245 |
| **radar-7 (this model, held out, seed 7)** | **1.259** | **1.523** | **0.398** | **0.171** | **0.605** | **0.374** |
| **radar-7 (10-seed repeated 5-fold, mean)** | **1.271** | **1.542** | **0.370** | **0.151** | **0.588** | **0.359** |
| **radar-7 (leave-one-out CV)** | **1.248** | **1.522** | **0.395** | **0.172** | **0.604** | **0.375** |

Multiple level is log(mcap/TVL); value level is log(mcap) =
log(TVL) + log multiple. The starter is evaluated on the same fit set
with the same metrics, so every cell is an honest head-to-head. The
three radar-7 rows agree with each other (MAE 1.248–1.271), so no
single seed-7 split is trusted on its own. CV performance is reported
as measured; no target band is claimed.

Why radar-7 splits Trading into Derivatives & Prediction and Spot
DEXs: the radar-6 word-boundary test missed DefiLlama's 'Dexs'
spelling, so every spot DEX landed in Infrastructure & Other and
Polymarket / Extended Perps had zero genuine peers. The split is the
correct domain structure, and it is kept for that reason — not for CV:
measured on the same fit set, one 'Trading' sector with the radar-6
typo scores MAE 1.257 / 1.255 / 1.233 (seed-7 / 10-seed / LOOCV), one
'Trading' sector with Dexs included scores 1.260 / 1.267 / 1.241, and
the radar-7 split scores 1.259 / 1.271 / 1.248. The radar-6 gain was
an artefact of the typo, not of the separation; the split costs
~0.01–0.02 MAE on the repeated views and buys correct peer assignment
for every Dexs and Derivatives row. Differences of ~0.01 MAE are
within CV noise on 107 rows, so no variant is chased further: ridge
20, k_cat 16 and k_sup 2 are unchanged from radar-6, and less
super-sector shrinkage is monotonically better on this split down to
k_sup 0, but chasing the extreme would be tuning to one seed-7 split,
so k_sup 2 keeps real shrinkage.

The P25–P75 valuation band on each row comes from the out-of-fold
post-EB residuals (-1.08 to +1.26 in log space), not from the in-sample
fit residuals, so it is wider — and more honest — than a fit-residual
band.

## What changed from v5

- P1, super-sectors & peers: 'Trading' is split into 'Derivatives &
  Prediction' and 'Spot DEXs' (the radar-6 regex missed 'Dexs');
  Polymarket, Extended Perps and Figure Markets Exchange now get
  genuine Derivatives & Prediction peers and every Dexs row gets ≥2
  Spot DEX peers; the peersFor same-sector override is restricted to
  Staking & Restaking, so no Chain protocol leaks into Dexs / CeDeFi
  peers.
- P2, families & leaks: shared families merge only on a shared chain
  or a shared category within 730 days, so Katana DEX and Katana
  Pre-Launch no longer merge; four verified non-launch / live-token
  products are excluded by exact slug (Sygnum FIUSD Liquidity Fund,
  Binaryx Platform, Anemoy Capital, Katana DEX) — 15 rows now carry a
  shared-family note.
- P3, wording & polish: the cohort column and detail card are labelled
  'Cohort tokenised share', not 'Launch odds' / 'Launch readiness',
  and the Method caption states the holdout reading explicitly; the
  Est. Drop low end is rounded to cents first and the high end is
  exactly twice it, so every displayed pair is literally 2×; stale
  radar-5 ablation numbers are replaced with the exact radar-7
  ablation above; `launchOddsCohorts` runs once per build; the
  screenshot script uses async spawn so one command captures all four
  shots end to end. All 4 screenshots were retaken in one pass from
  the exact final build and visually inspected.

## Verification (this revision, r6)

- Gate self-check: **7/7 PASS** — dashboard files (3 files, no
  http(s) address), board file (172 rows), sorted by value, coverage
  40/40, farm steps, screenshots (4 images), dossier matches (text
  < 65,536, 4 images). Extra v6 checks in the same gate: Est. Drop
  hi == 2× lo on every launch row (165 launch rows; the 7 confirmed
  non-launches carry no Est. Drop), zero farm steps ending "...",
  zero Chain-category peers on non-Staking rows, Dexs rows peered
  only with Spot DEXs, the four verified non-launches absent from the
  board, no Katana family merge.
- Two runs byte-identical:
  - board.json sha256 `7d4ec908b5fb7551b60d3e924076c1d7344a67c89c3f315efb9b7f9f4a25ec6b`
  - data.js sha256 `3ae690d4220566d55847f7a63676a234c5d35de18ee9b02d178969948f22704f`
  - dossier.json sha256 `4fdaa7d3fc98e400ee3c950f063a878bac2438eaca7113f8ef7ac4ef5577bfb9`
- Page recomputation: the page's own `impliedOf` matches board.json on
  **172/172** rows.
- Screenshots in `screenshots/` are byte-identical to the ones in the
  generated output (same sha256 per file).

## Files

- `main.ts` — entry point (reads the snapshot, writes the board,
  data, dashboard, screenshots and dossier into `out/`).
- `lib/model.ts` — model `radar-7`, board construction, farm steps.
- `vendor/makefun-board.ts` — kit file, unchanged.
- `dashboard/` — `index.html`, `app.css`, `app.js` (static, no network).
- `screenshots/` — `1-board.jpg`, `2-detail.jpg`, `3-filtered.jpg`,
  `4-method.jpg`.

Build: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
--input <path-to-snapshot.json>` from the repo root
(Node 22+; the VM runs Node v24.22.1). The build regenerates
`board.json`, `data.js`, `dashboard/` and `dossier.json` in `out/`;
`screenshots/` in the repo are the four captures of the exact final
build.

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
