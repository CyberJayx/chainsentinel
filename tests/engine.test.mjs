import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  SAMPLE_DISCLAIMER,
  detectPeelChains,
  dormantThenActive,
  fanInOut,
  generateReport,
  neighbourhood,
  parseDataset,
  peelChainFor,
  pointsForHops,
  proximityToLabel,
  rapidPassThrough,
  riskBand,
  scoreAddress,
  summarizeDataset,
  traceFlow,
  detectStructuring,
  structuringFor,
} from "../src/engine.js";
import { SAMPLE_DATASET } from "../src/sample-data.js";

const txs = SAMPLE_DATASET.transactions;
const labels = SAMPLE_DATASET.labels;

test("sample dataset is explicitly synthetic and labelled as such", () => {
  assert.match(SAMPLE_DISCLAIMER, /SAMPLE \/ synthetic/);
  for (const label of labels) assert.match(label.source, /SAMPLE/);
  for (const tx of txs) assert.equal(tx.asset, "USDC-sample");
});

test("samples/sample-chain.json matches the embedded sample dataset", () => {
  const fromFile = JSON.parse(
    readFileSync(new URL("../samples/sample-chain.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(fromFile, SAMPLE_DATASET);
});

test("parseDataset accepts a valid import and fills defaults", () => {
  const parsed = parseDataset(
    JSON.stringify({
      transactions: [
        { from: "a", to: "b", amount: 10, timestamp: "2026-01-01T00:00:00Z" },
      ],
    }),
  );
  assert.equal(parsed.transactions[0].id, "tx-1");
  assert.equal(parsed.transactions[0].fee, 0);
  assert.equal(parsed.transactions[0].asset, "SAMPLE-USD");
  assert.deepEqual(parsed.labels, []);
});

test("parseDataset rejects malformed imports with readable errors", () => {
  assert.throws(() => parseDataset("not json"), /not valid JSON/);
  assert.throws(() => parseDataset({ transactions: [] }), /non-empty/);
  assert.throws(
    () => parseDataset({ transactions: [{ from: "a", amount: 1, timestamp: "2026-01-01T00:00:00Z" }] }),
    /"from" and "to"/,
  );
  assert.throws(
    () => parseDataset({ transactions: [{ from: "a", to: "b", amount: -1, timestamp: "2026-01-01T00:00:00Z" }] }),
    /non-negative/,
  );
  assert.throws(
    () => parseDataset({ transactions: [{ from: "a", to: "b", amount: 1, timestamp: "soon" }] }),
    /ISO timestamp/,
  );
});

test("hop-decay points fall with distance and stop after 4 hops", () => {
  assert.equal(pointsForHops(0, "mixer", 20), 20);
  assert.equal(pointsForHops(1, "mixer", 20), 16);
  assert.equal(pointsForHops(2, "mixer", 20), 11);
  assert.equal(pointsForHops(4, "mixer", 20), 3);
  assert.equal(pointsForHops(5, "mixer", 20), 0);
  assert.ok(pointsForHops(1, "darknet-market-style", 15) < pointsForHops(1, "sanctioned-style", 15));
});

test("mixer proximity: risky wallet is 1 hop, clean wallet is out of range", () => {
  const risky = proximityToLabel("cs_wallet_risky_01", txs, labels, {
    labelTypes: ["mixer"],
    maxPoints: 20,
  });
  assert.equal(risky.found, true);
  assert.equal(risky.hops, 1);
  assert.deepEqual(risky.path, ["cs_wallet_risky_01", "cs_mixer_sample_01"]);
  assert.equal(risky.decayedPoints, 16);

  const clean = proximityToLabel("cs_wallet_clean_01", txs, labels, {
    labelTypes: ["mixer"],
    maxPoints: 20,
  });
  assert.equal(clean.found, false);
  assert.equal(clean.decayedPoints, 0);
});

test("high-risk counterparty proximity finds the 2-hop sanctioned-style path", () => {
  const result = proximityToLabel("cs_wallet_risky_01", txs, labels, {
    labelTypes: ["darknet-market-style", "sanctioned-style"],
    maxPoints: 15,
  });
  assert.equal(result.found, true);
  assert.equal(result.hops, 2);
  assert.equal(result.label.label, "sanctioned-style");
  assert.deepEqual(result.path, [
    "cs_wallet_risky_01",
    "cs_fan_sample_01",
    "cs_sanctioned_sample_01",
  ]);
});

test("fan-in/fan-out flags the risky wallet fan-out, not the clean wallet", () => {
  const risky = fanInOut("cs_wallet_risky_01", txs);
  assert.equal(risky.pattern, "fan-out");
  assert.equal(risky.distinctSenders, 2);
  assert.equal(risky.distinctReceivers, 8);
  assert.equal(risky.fanOutRatio, 4);

  const clean = fanInOut("cs_wallet_clean_01", txs);
  assert.equal(clean.pattern, "balanced");
  assert.equal(clean.distinctSenders, 1);
  assert.equal(clean.distinctReceivers, 2);
});

test("peel-chain detection finds the 6-edge sample chain exactly once", () => {
  const chains = detectPeelChains(txs);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].edges, 6);
  assert.deepEqual(chains[0].amounts, [10000, 9800, 9550, 9300, 9050, 8800]);
  assert.equal(chains[0].totalPeeled, 1200);
  assert.ok(peelChainFor("cs_wallet_risky_01", txs));
  assert.equal(peelChainFor("cs_wallet_clean_01", txs), null);
});

test("dormant-then-active flags the ~223-day gap, not monthly activity", () => {
  const risky = dormantThenActive("cs_wallet_risky_01", txs);
  assert.equal(risky.flagged, true);
  assert.ok(risky.longestGap.gapDays > 180);
  assert.equal(risky.longestGap.reactivationTxId, "sample-tx-009");

  const clean = dormantThenActive("cs_wallet_clean_01", txs);
  assert.equal(clean.flagged, false);
});

test("rapid pass-through catches the 2.5h mixer-to-peel forward", () => {
  const risky = rapidPassThrough("cs_wallet_risky_01", txs);
  assert.equal(risky.flagged, true);
  assert.equal(risky.match.inboundTxId, "sample-tx-009");
  assert.equal(risky.match.outboundTxId, "sample-tx-010");
  assert.equal(risky.match.hours, 2.5);
  assert.equal(rapidPassThrough("cs_wallet_clean_01", txs).flagged, false);
});

test("flow trace follows value with amounts and fees, longest trail first", () => {
  const paths = traceFlow("cs_wallet_risky_01", txs, { maxHops: 4 });
  assert.ok(paths.length > 1);
  const longest = paths[0];
  assert.equal(longest.hops, 4);
  assert.deepEqual(longest.addresses, [
    "cs_wallet_risky_01",
    "cs_peel_sample_01",
    "cs_peel_sample_02",
    "cs_peel_sample_03",
    "cs_peel_sample_04",
  ]);
  assert.equal(longest.startAmount, 9800);
  assert.equal(longest.endAmount, 9050);
  assert.equal(longest.totalFees, 13);
  assert.equal(longest.steps[0].netAfterFee, 9796);
});

test("flow trace respects asset filter, hop cap and cycles", () => {
  assert.deepEqual(traceFlow("cs_wallet_risky_01", txs, { asset: "BTC-sample" }), []);
  const oneHop = traceFlow("cs_wallet_risky_01", txs, { maxHops: 1 });
  assert.ok(oneHop.every((path) => path.hops === 1));
  const cyclic = [
    { id: "c1", from: "a", to: "b", amount: 10, asset: "X", fee: 0, timestamp: "2026-01-01T00:00:00Z" },
    { id: "c2", from: "b", to: "a", amount: 9, asset: "X", fee: 0, timestamp: "2026-01-01T01:00:00Z" },
  ];
  const paths = traceFlow("a", cyclic, { maxHops: 10 });
  assert.ok(paths.every((path) => path.hops <= 1));
});

test("neighbourhood returns hop-tagged nodes and only in-range edges", () => {
  const hood = neighbourhood("cs_wallet_risky_01", txs, labels, { depth: 1 });
  const centre = hood.nodes.find((node) => node.isCenter);
  assert.equal(centre.hop, 0);
  assert.ok(hood.nodes.every((node) => node.hop <= 1));
  const mixer = hood.nodes.find((node) => node.address === "cs_mixer_sample_01");
  assert.equal(mixer.label, "mixer");
  const nodeSet = new Set(hood.nodes.map((node) => node.address));
  assert.ok(hood.edges.every((edge) => nodeSet.has(edge.from) && nodeSet.has(edge.to)));
  // The sanctioned-style address is 2 hops away, so depth 1 must exclude it.
  assert.equal(nodeSet.has("cs_sanctioned_sample_01"), false);
});

test("risk bands map scores to analyst triage levels", () => {
  assert.equal(riskBand(0), "low");
  assert.equal(riskBand(19), "low");
  assert.equal(riskBand(20), "medium");
  assert.equal(riskBand(45), "high");
  assert.equal(riskBand(70), "critical");
  assert.equal(riskBand(100), "critical");
});

test("scoring: risky wallet is high, clean wallet is zero, mixer is critical", () => {
  const risky = scoreAddress("cs_wallet_risky_01", SAMPLE_DATASET);
  assert.equal(risky.score, 53);
  assert.equal(risky.band, "high");

  const clean = scoreAddress("cs_wallet_clean_01", SAMPLE_DATASET);
  assert.equal(clean.score, 0);
  assert.equal(clean.band, "low");

  const mixer = scoreAddress("cs_mixer_sample_01", SAMPLE_DATASET);
  assert.equal(mixer.score, 71);
  assert.equal(mixer.band, "critical");
});

test("every factor carries points, a cap and human-readable evidence", () => {
  const risky = scoreAddress("cs_wallet_risky_01", SAMPLE_DATASET);
  assert.equal(risky.factors.length, 7);
  const capTotal = risky.factors.reduce((sum, f) => sum + f.maxPoints, 0);
  assert.equal(capTotal, 100);
  for (const factor of risky.factors) {
    assert.ok(factor.points >= 0 && factor.points <= factor.maxPoints, factor.id);
    assert.ok(typeof factor.evidence === "string" && factor.evidence.length > 10, factor.id);
  }
  const mixerFactor = risky.factors.find((f) => f.id === "mixer-exposure");
  assert.match(mixerFactor.evidence, /1 hop\(s\) from sample-labelled mixer/);
});

test("unknown addresses score zero rather than crashing", () => {
  const result = scoreAddress("cs_nowhere_sample", SAMPLE_DATASET);
  assert.equal(result.score, 0);
  assert.equal(result.band, "low");
  assert.equal(result.metrics.inboundCount, 0);
});

test("screening report is exportable JSON with evidence and disclaimer", () => {
  const report = generateReport("cs_wallet_risky_01", SAMPLE_DATASET, {
    generatedAt: "2026-12-19T00:00:00.000Z",
  });
  const roundTripped = JSON.parse(JSON.stringify(report));
  assert.equal(roundTripped.score, 53);
  assert.equal(roundTripped.band, "high");
  assert.match(roundTripped.disclaimer, /SAMPLE/);
  assert.match(roundTripped.analystNote, /human|Verify/);
  assert.ok(roundTripped.flowTrace.length > 0);
  assert.ok(roundTripped.neighbourhood.nodes.length > 1);
  assert.equal(roundTripped.datasetSummary.transactionCount, 24);
});

test("dataset summary counts addresses, labels and time range", () => {
  const summary = summarizeDataset(SAMPLE_DATASET);
  assert.equal(summary.transactionCount, 24);
  assert.equal(summary.addressCount, 20);
  assert.equal(summary.labelCount, 5);
  assert.deepEqual(summary.assets, ["USDC-sample"]);
  assert.equal(summary.earliest, "2025-06-01T09:00:00.000Z");
  assert.equal(summary.latest, "2026-01-11T13:00:00.000Z");
});

test("engine does not mutate its input transactions", () => {
  const before = JSON.stringify(txs);
  scoreAddress("cs_wallet_risky_01", SAMPLE_DATASET);
  detectPeelChains(txs);
  traceFlow("cs_wallet_risky_01", txs);
  assert.equal(JSON.stringify(txs), before);
});

test("structuring flags just-below-threshold clusters, not normal payments", () => {
  const mk=(id,from,to,amount,h)=>({id,from,to,amount,asset:"USDC-sample",fee:0,timestamp:`2026-01-01T0${h}:00:00Z`});
  const txs=[mk("s1","a","b",9500,1),mk("s2","a","c",9200,2),mk("s3","a","d",8900,3),
             mk("n1","clean","x",1200,1),mk("n2","clean","y",1500,2),mk("n3","clean","z",1100,3),
             mk("o1","over","x",10500,1),mk("o2","over","y",10200,2),mk("o3","over","z",10100,3)];
  const findings=detectStructuring(txs,{threshold:10000});
  assert.equal(findings.length,1);
  assert.equal(findings[0].address,"a");
  assert.equal(findings[0].count,3);
  assert.ok(findings[0].total>=10000);
  assert.match(findings[0].evidence,/Structuring-shaped/);
  assert.equal(structuringFor("clean",txs).length,0);
});
test("structuring respects window and validates options", () => {
  const mk=(id,day)=>({id,from:"a",to:"b"+id,amount:9500,asset:"X",fee:0,timestamp:`2026-01-${day}T00:00:00Z`});
  assert.equal(detectStructuring([mk("1","01"),mk("2","03"),mk("3","05")]).length,0);
  assert.throws(()=>detectStructuring([],{threshold:0}),/threshold/);
});
test("screening report carries structuring findings (empty on sample)", () => {
  const report=generateReport("cs_wallet_risky_01",SAMPLE_DATASET);
  assert.deepEqual(report.structuring,[]);
});
