# ChainSentinel — Blockchain Financial-Crime Analytics

**Aegis Finance Suite · by Cyberjay**

ChainSentinel screens blockchain addresses and traces value flow for
financial-crime patterns — mixer/tumbler exposure, peel chains, fan-in/fan-out
distribution, dormant-then-active wallets, rapid pass-through (transit)
behaviour, and proximity to high-risk counterparties. Every point of every
score carries inspectable evidence (paths, transaction ids, counts), so an
analyst can agree, disagree, and defend the decision.

> **Sample data only.** The bundled dataset is entirely synthetic: invented
> addresses (`cs_*_sample_*`), invented amounts, and illustrative SAMPLE
> labels (`mixer`, `darknet-market-style`, `sanctioned-style`, `exchange`,
> `merchant`). They do not identify any real person, service or address.
> ChainSentinel makes **no live chain connection** and claims no live data.
> A risk score is a heuristic lead for human review — never proof of
> wrongdoing. Defensive analytics only; there is no mixer, tumbler or
> evasion tooling here.

## The problem

Compliance and SOC teams at exchanges, fintechs and stablecoin issuers must
answer questions like:

- Did this deposit touch a mixer, and how many hops ago?
- Is this wallet layering funds through a peel chain toward an off-ramp?
- Did a long-dormant wallet suddenly wake up and fan funds out to fresh
  addresses?
- Where did this stablecoin value go, hop by hop, net of fees?

Commercial platforms answer these with proprietary scores. ChainSentinel is
a transparent, dependency-free reference implementation of the underlying
heuristics: small enough to read end-to-end, structured so a real
explorer/API feed can replace the sample dataset without touching the
scoring logic.

## Run it

Zero dependencies, no build step, no external assets/CDN.

```bash
# any static server, e.g.
python3 -m http.server 8000
# then open http://localhost:8000/

# tests (Node's built-in runner)
node --test tests/engine.test.mjs
```

Opening `index.html` directly from disk also works in browsers that allow
ES-module imports from `file://`; a local static server is the reliable path.

## Architecture

```
index.html            Screening UI shell (semantic, accessible)
assets/style.css      Dark fintech-SOC theme, responsive, no external assets
assets/app.js         UI logic: gauge, factor bars, SVG graph, trace, import/export
src/engine.js         Pure analytics engine — same code in browser and Node
src/sample-data.js    Embedded synthetic dataset (preloaded in the UI)
samples/sample-chain.json  Same dataset as importable JSON
tests/engine.test.mjs node:test suite over the engine (24 tests)
examples/demo.mjs      CLI demo: headline scores + structuring check
```

Design choices:

- **Pure engine, thin UI.** `src/engine.js` has no DOM, network or storage
  access. Every function takes transactions/labels in and returns plain
  JSON-serialisable evidence out. That is what makes it unit-testable in
  Node and reusable behind an API later.
- **Explainability over cleverness.** Seven capped factors sum to 100.
  Caps stop any single heuristic (including a direct label) from silently
  dominating, and each factor returns the concrete path/tx-ids behind its
  points.
- **Safe rendering.** The UI inserts all dynamic text via `textContent` /
  text nodes only, so imported JSON can never inject markup.
- **Accessible by construction.** Labelled controls, `aria-live` status,
  focusable SVG graph nodes (Tab + Enter re-centres), visible focus rings,
  reduced-motion support, colour never the only signal (scores and bands
  are always text).

## Demo walkthrough (real output)

The sample dataset: **24 transactions, 20 addresses, 5 sample labels**, one
sample asset (`USDC-sample`), 2025-06-01 → 2026-01-11. It contains a clean
salary-style flow (exchange → wallet → merchant), a mixer-funded wallet that
peel-chains toward an exchange, a transit wallet toward a
darknet-market-style sample address, and a fan-out that reaches a
sanctioned-style sample address in two hops.

Screening the headline addresses gives (actual engine output):

| Address | Score | Band | Why |
|---|---:|---|---|
| `cs_mixer_sample_01` | 71 | critical | Direct sample label + peel-chain origin |
| `cs_wallet_risky_01` | 53 | high | 1 hop from mixer, peel chain, fan-out, dormant-then-active |
| `cs_wallet_mule_01` | 27 | medium | Transit wallet toward darknet-market-style sample address |
| `cs_peel_sample_02` | 24 | medium | Mid peel-chain, rapid pass-through |
| `cs_exchange_sample_01` | 11 | low | Peel-chain endpoint — flagged for review, not condemned |
| `cs_wallet_clean_01` | 0 | low | Regular exchange salary flow, no risk factors |

Factor breakdown for `cs_wallet_risky_01` (53/100, high), verbatim evidence:

```
direct-sample-label       0/35  Address carries no label in the supplied label set.
mixer-exposure           16/20  1 hop(s) from sample-labelled mixer cs_mixer_sample_01
                                via cs_wallet_risky_01 → cs_mixer_sample_01
high-risk-counterparty    8/15  2 hop(s) from sanctioned-style sample address
                                cs_sanctioned_sample_01 via cs_wallet_risky_01 →
                                cs_fan_sample_01 → cs_sanctioned_sample_01
peel-chain               11/12  On a 6-edge peel chain cs_mixer_sample_01 →
                                cs_wallet_risky_01 → cs_peel_sample_01 → … →
                                cs_exchange_sample_01 (10000 → 8800, 1200 peeled).
fan-pattern               7/7   2 distinct sender(s), 8 distinct receiver(s),
                                fan-out ratio 4, pattern: fan-out.
dormant-then-active       6/6   Longest inactivity gap 223 day(s), reactivated
                                2026-01-10T09:00:00Z (tx sample-tx-009).
rapid-pass-through        5/5   Received 10000 (tx sample-tx-009) and forwarded
                                9800 (tx sample-tx-010) within 2.5h.
```

Metrics: 3 inbound / 8 outbound transactions, 2 distinct senders,
8 distinct receivers, volume in 14,050, volume out 12,910 (`USDC-sample`).

Longest stablecoin flow trail from the risky wallet (4 hops, fees tracked):

```
cs_wallet_risky_01 → cs_peel_sample_01 → cs_peel_sample_02 →
cs_peel_sample_03 → cs_peel_sample_04
9800 → 9050 USDC-sample, total fees 13
```

In the UI: screen `cs_wallet_risky_01`, read the gauge and factor bars,
explore the SVG graph (click any node to re-centre; depth 1–3 hops), follow
the flow-trace trails, then **Export report JSON** for an auditable
screening record (score, factors with evidence, neighbourhood, flow trace,
dataset summary, disclaimer). You can also import your own transaction set
(file or paste) in the format below, or restore the sample data.

### Import format

```json
{
  "transactions": [
    { "id": "t1", "from": "addr_a", "to": "addr_b", "amount": 100,
      "asset": "USDC-sample", "fee": 0.5, "timestamp": "2026-01-01T00:00:00Z" }
  ],
  "labels": [
    { "address": "addr_b", "label": "exchange", "source": "where this label came from" }
  ]
}
```

`id`, `asset` and `fee` are optional (defaults filled). Invalid imports are
rejected with a specific, human-readable error; nothing is uploaded — parsing
happens locally in the browser.

## Heuristic catalogue

| Factor | Cap | Method |
|---|---:|---|
| Direct high-risk sample label | 35 | Address itself carries a `mixer` / `darknet-market-style` / `sanctioned-style` label in the supplied label set. Strongest single signal, still capped. |
| Mixer / tumbler exposure | 20 | BFS proximity (undirected — exposure flows to senders and receivers) to the nearest sample-labelled mixer, decayed by hop: 1.0 / 0.8 / 0.533 / 0.3 / 0.133 at 0–4 hops. Shortest path returned as evidence. |
| High-risk counterparty proximity | 15 | Same hop-decayed BFS toward `darknet-market-style` / `sanctioned-style` sample labels, weighted by label severity (sanctioned-style > darknet-market-style). |
| Peel-chain participation | 12 | Follows dominant outgoing edges where each hop forwards 70–99.9% of the previous amount to a fresh address; chains of ≥4 edges are findings. Suffixes of a longer chain are de-duplicated. |
| Fan-in / fan-out pattern | 7 | Distinct-counterparty counts and ratios. Fan-out: ≥5 receivers at ≥3× sender count (distribution/laundering shape); fan-in is the mirror (aggregation/collection shape). Partial credit at ≥4 counterparties. |
| Dormant-then-active | 6 | Longest inactivity gap between recorded activities: ≥180 days full points, ≥90 days partial. Reactivation tx cited. |
| Rapid pass-through | 5 | Inbound amount forwarded at ≥80% within 24h — transit/mule wallet shape rather than end-user behaviour. Fastest match cited. |

Bands: **low** <20 · **medium** 20–44 · **high** 45–69 · **critical** ≥70.

Supporting analytics (not directly scored): structuring/smurfing detection
(`detectStructuring`: at least 3 outbound transfers in 24h, each 80-100% of a
configurable threshold, totalling over it; FATF virtual-asset red-flag shape,
kept out of the score because payroll/DCA can look similar and the threshold
is jurisdiction-specific), stablecoin flow tracing
(forward value-following with per-hop amount/fee/net, branching paths,
cycle-safe, asset-filterable) and hop-tagged neighbourhood extraction for
graph exploration.

## Framework mapping

| Framework | Mapping |
|---|---|
| FATF Virtual Assets Red Flag Indicators | Mixer/darknet exposure, rapid pass-through, structuring-shaped clusters, dormant-then-active |
| MITRE ATT&CK | T1565 Data Manipulation / layering context only; this is financial-crime analytics, not endpoint detection |
| NIST CSF 2.0 | DE.AE (adverse event analysis), RS.AN (incident analysis) for fintech SOC triage |

## Limitations (stated plainly)

- **Sample labels, sample data.** Real attribution (which addresses are
  actually mixers/sanctioned) is the hard, licensed, constantly-updated part
  of this industry. ChainSentinel demonstrates the analytics layer only.
- **Heuristics, not proof.** Peel chains and fan-outs also occur in
  legitimate treasury operations; the sample exchange scores 11 precisely
  because it is a peel-chain endpoint. Scores triage human review; they do
  not establish wrongdoing.
- **Single-asset, account-model simplification.** No UTXO coin selection, no
  change-address heuristics, no cross-chain bridges, no amount-weighted
  exposure (a 1-unit dust payment 1 hop from a mixer currently scores like a
  10,000-unit one — amount weighting is the first refinement, see roadmap).
- **No entity clustering.** Addresses are treated independently; real
  platforms cluster addresses into entities (common-input, deposit-address
  reuse) before scoring.
- **In-memory scale.** BFS/tracing over an imported set is fine for
  investigation-sized data (thousands of transactions), not chain-scale
  indexing.
- **Undirected proximity** is a deliberate, conservative choice for exposure,
  but it can overstate risk for pure receivers; a directed variant is a
  configuration away in `proximityToLabel`.

## Live explorer / API integration path

The engine boundary is the integration seam: it consumes
`{ transactions, labels }` and nothing else. To go live (not implemented,
not claimed):

1. **Ingestion adapter** — fetch address history from a chain explorer/indexer
   API (e.g. an Etherscan-family API, Blockscout, or a Stellar Horizon
   endpoint for the Shield side of the suite), normalise into the import
   format above, cache with rate-limit respect. Keys stay server-side; the
   static UI never holds secrets.
2. **Label provider** — replace the sample label set with a maintained
   source (sanctions lists, licensed attribution feeds) with per-label
   source/confidence carried through `labels[].source`, exactly as the
   sample labels do now.
3. **Server-side screening API** — wrap `scoreAddress` / `generateReport`
   in a small service so screening is logged, reproducible and auditable;
   the browser UI then renders the same report JSON it exports today.
4. **Monitoring** — re-screen watched addresses on new activity and alert on
   band changes, with the factor evidence attached to the alert.

## Relation to Shield

Shield (also in the Aegis Finance Suite) is a **pre-signing** safety checker
for Stellar wallets: it warns before you approve a dangerous transaction.
ChainSentinel is the **post-transaction** counterpart: screening addresses
and tracing where value went. Together they cover the two moments a fintech
SOC cares about — *before* funds move and *after* — with the same design
values: explainable checks, evidence attached, human decides.

## Roadmap

- Amount-weighted exposure (decay by value share, not just hops)
- Directed vs undirected proximity toggle; time-decayed exposure
- Entity clustering (deposit-address reuse, common counterparties)
- Bridge/cross-chain hop handling; UTXO-model adapter
- Watched-address monitoring with band-change alerts
- Analyst feedback loop: disposition outcomes tune factor weights

## Interview talking points

- Why capped, additive, evidence-carrying factors instead of a black-box
  model — auditability and analyst trust in a regulated workflow.
- Hop-decay design: why exposure is undirected, why it stops at 4 hops, and
  how amount-weighting would change the maths.
- Peel-chain detection as dominant-edge following, and its false-positive
  shape (treasury sweeps, exchange endpoints scoring 11 in the sample).
- The pure-engine/thin-UI split: one codebase, browser + Node tests, and a
  clean seam for a real explorer API without rewriting analytics.
- Safe handling of untrusted imports: strict validation with specific
  errors, `textContent`-only rendering, no uploads, no secrets in the client.
- Honest scoping: synthetic labels demonstrate method; real attribution is
  a data-licensing problem, and the README says so instead of implying
  coverage that does not exist.

## Tests

```bash
node --test tests/engine.test.mjs
# 24 tests: import validation, hop decay, proximity paths, fan patterns,
# peel chains, dormancy, pass-through, flow tracing (incl. cycles),
# neighbourhood, bands, headline scores, report export, immutability, structuring.
```

---

*ChainSentinel · Aegis Finance Suite · Cyberjay. Defensive analytics demo on
synthetic sample data.*
