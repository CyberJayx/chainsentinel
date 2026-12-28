/**
 * ChainSentinel engine — pure, dependency-free blockchain financial-crime
 * analytics heuristics. Runs unchanged in the browser (ES module) and Node.
 *
 * Defensive analytics only. All bundled labels and transactions are SAMPLE /
 * synthetic data for demonstration. Nothing here connects to a live chain,
 * and a score is an investigative lead, never proof of wrongdoing.
 */

export const SAMPLE_DISCLAIMER =
  "SAMPLE / synthetic data only. Labels such as mixer, darknet-market-style " +
  "and sanctioned-style are illustrative sample labels, not real-world " +
  "attributions. Scores are heuristic leads for human review, not proof.";

export const HIGH_RISK_LABELS = ["mixer", "darknet-market-style", "sanctioned-style"];

const LABEL_WEIGHTS = {
  mixer: 30,
  "sanctioned-style": 30,
  "darknet-market-style": 28,
};

/** Exposure fraction by hop distance (index = hops). Beyond the table: 0. */
const HOP_FRACTIONS = [1, 0.8, 0.533, 0.3, 0.133];

export function normalizeAddress(address) {
  return typeof address === "string" ? address.trim() : "";
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function parseTime(tx) {
  const t = Date.parse(tx.timestamp);
  return Number.isNaN(t) ? null : t;
}

/**
 * Validate and normalise an imported dataset.
 * Accepts an object or a JSON string shaped as:
 *   { transactions: [{id?, from, to, amount, asset?, fee?, timestamp}],
 *     labels?: [{address, label, source?}] }
 * Throws Error with a human-readable message on invalid input.
 */
export function parseDataset(input) {
  let data = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch {
      throw new Error("Import is not valid JSON.");
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Dataset must be a JSON object with a transactions array.");
  }
  if (!Array.isArray(data.transactions) || data.transactions.length === 0) {
    throw new Error("Dataset must contain a non-empty transactions array.");
  }
  const transactions = data.transactions.map((tx, i) => {
    if (!tx || typeof tx !== "object") {
      throw new Error(`Transaction ${i} is not an object.`);
    }
    const from = normalizeAddress(tx.from);
    const to = normalizeAddress(tx.to);
    if (!from || !to) {
      throw new Error(`Transaction ${i} needs non-empty "from" and "to" addresses.`);
    }
    if (!isFiniteNumber(tx.amount) || tx.amount < 0) {
      throw new Error(`Transaction ${i} needs a non-negative numeric amount.`);
    }
    const fee = tx.fee === undefined ? 0 : tx.fee;
    if (!isFiniteNumber(fee) || fee < 0) {
      throw new Error(`Transaction ${i} has an invalid fee.`);
    }
    if (typeof tx.timestamp !== "string" || Number.isNaN(Date.parse(tx.timestamp))) {
      throw new Error(`Transaction ${i} needs a valid ISO timestamp.`);
    }
    return {
      id: typeof tx.id === "string" && tx.id ? tx.id : `tx-${i + 1}`,
      from,
      to,
      amount: tx.amount,
      asset: typeof tx.asset === "string" && tx.asset ? tx.asset : "SAMPLE-USD",
      fee,
      timestamp: tx.timestamp,
    };
  });
  const labels = [];
  if (data.labels !== undefined) {
    if (!Array.isArray(data.labels)) {
      throw new Error("labels, when present, must be an array.");
    }
    data.labels.forEach((entry, i) => {
      if (!entry || typeof entry !== "object") {
        throw new Error(`Label ${i} is not an object.`);
      }
      const address = normalizeAddress(entry.address);
      const label = typeof entry.label === "string" ? entry.label.trim() : "";
      if (!address || !label) {
        throw new Error(`Label ${i} needs an address and a label.`);
      }
      labels.push({
        address,
        label,
        source:
          typeof entry.source === "string" && entry.source
            ? entry.source
            : "Imported label (unverified)",
      });
    });
  }
  return { transactions, labels };
}

/** Build lookup structures over a transaction list. Input is not mutated. */
export function buildIndex(transactions) {
  const txs = [...transactions].sort(
    (a, b) => (parseTime(a) ?? 0) - (parseTime(b) ?? 0) || a.id.localeCompare(b.id),
  );
  const addresses = new Set();
  const outgoing = new Map();
  const incoming = new Map();
  const undirected = new Map();
  const push = (map, key, value) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  };
  for (const tx of txs) {
    addresses.add(tx.from);
    addresses.add(tx.to);
    push(outgoing, tx.from, tx);
    push(incoming, tx.to, tx);
    push(undirected, tx.from, tx.to);
    push(undirected, tx.to, tx.from);
  }
  return { txs, addresses, outgoing, incoming, undirected };
}

export function labelMap(labels = []) {
  const map = new Map();
  for (const entry of labels) map.set(normalizeAddress(entry.address), entry);
  return map;
}

/**
 * Breadth-first proximity from an address to the nearest address carrying
 * one of `labelTypes`. Traversal is undirected: exposure flows both to
 * senders and receivers of a labelled counterparty. Returns the shortest
 * path so the evidence can be shown to an analyst.
 */
export function proximityToLabel(address, transactions, labels, options = {}) {
  const { labelTypes = HIGH_RISK_LABELS, maxHops = 4, maxPoints = 30 } = options;
  const start = normalizeAddress(address);
  const labelsByAddress = labelMap(labels);
  const { undirected } = buildIndex(transactions);

  const matches = (addr) => {
    const entry = labelsByAddress.get(addr);
    return entry && labelTypes.includes(entry.label) ? entry : null;
  };
  const direct = matches(start);
  if (direct) {
    return { found: true, hops: 0, path: [start], label: direct, decayedPoints: pointsForHops(0, direct.label, maxPoints) };
  }
  const visited = new Map([[start, [start]]]);
  let frontier = [start];
  for (let hop = 1; hop <= maxHops; hop += 1) {
    const next = [];
    for (const current of frontier) {
      const neighbours = [...new Set(undirected.get(current) || [])].sort();
      for (const neighbour of neighbours) {
        if (visited.has(neighbour)) continue;
        const path = [...visited.get(current), neighbour];
        const entry = matches(neighbour);
        if (entry) {
          return {
            found: true,
            hops: hop,
            path,
            label: entry,
            decayedPoints: pointsForHops(hop, entry.label, maxPoints),
          };
        }
        visited.set(neighbour, path);
        next.push(neighbour);
      }
    }
    frontier = next;
    if (frontier.length === 0) break;
  }
  return { found: false, hops: null, path: [], label: null, decayedPoints: 0 };
}

/** Hop-decayed exposure points for a label type. Exported for tests/UI. */
export function pointsForHops(hops, label, maxPoints = 30) {
  if (!Number.isInteger(hops) || hops < 0 || hops >= HOP_FRACTIONS.length) return 0;
  const weight = LABEL_WEIGHTS[label] ?? 30;
  return Math.round(HOP_FRACTIONS[hops] * maxPoints * (weight / 30));
}

/** Distinct-counterparty fan-in / fan-out profile for one address. */
export function fanInOut(address, transactions) {
  const addr = normalizeAddress(address);
  const { incoming, outgoing } = buildIndex(transactions);
  const ins = incoming.get(addr) || [];
  const outs = outgoing.get(addr) || [];
  const senders = new Set(ins.map((tx) => tx.from));
  const receivers = new Set(outs.map((tx) => tx.to));
  const volumeIn = ins.reduce((sum, tx) => sum + tx.amount, 0);
  const volumeOut = outs.reduce((sum, tx) => sum + tx.amount, 0);
  const ratio =
    senders.size === 0 && receivers.size === 0
      ? 0
      : receivers.size / Math.max(1, senders.size);
  let pattern = "balanced";
  if (receivers.size >= 5 && ratio >= 3) pattern = "fan-out";
  else if (senders.size >= 5 && senders.size / Math.max(1, receivers.size) >= 3) pattern = "fan-in";
  return {
    address: addr,
    inboundCount: ins.length,
    outboundCount: outs.length,
    distinctSenders: senders.size,
    distinctReceivers: receivers.size,
    volumeIn: round2(volumeIn),
    volumeOut: round2(volumeOut),
    fanOutRatio: round2(ratio),
    pattern,
  };
}

/**
 * Peel-chain detection. A peel chain moves value hop to hop where each step
 * forwards most (70%–99.9%) of the previous amount to a fresh address,
 * peeling off a small remainder — a classic layering pattern. We follow the
 * dominant outgoing edge from each start and report chains of >= minEdges.
 */
export function detectPeelChains(transactions, options = {}) {
  const { minEdges = 4, minForwardRatio = 0.7, maxForwardRatio = 0.999 } = options;
  const { txs, outgoing, addresses } = buildIndex(transactions);
  const chains = [];
  const seenSignatures = new Set();

  for (const start of [...addresses].sort()) {
    const chainTxs = [];
    const visited = new Set([start]);
    let current = start;
    let previousAmount = null;
    for (;;) {
      const candidates = (outgoing.get(current) || [])
        .filter((tx) => !visited.has(tx.to))
        .sort((a, b) => b.amount - a.amount);
      if (candidates.length === 0) break;
      const next = candidates[0];
      if (previousAmount !== null) {
        const ratio = next.amount / previousAmount;
        if (ratio < minForwardRatio || ratio > maxForwardRatio) break;
      }
      chainTxs.push(next);
      visited.add(next.to);
      previousAmount = next.amount;
      current = next.to;
      if (chainTxs.length > 50) break;
    }
    if (chainTxs.length >= minEdges) {
      const signature = chainTxs.map((tx) => tx.id).join(">");
      // A suffix of an already-reported longer chain is not a new finding.
      const isSuffix = chains.some((chain) =>
        chain.txIds.join(">").endsWith(signature),
      );
      if (!seenSignatures.has(signature) && !isSuffix) {
        seenSignatures.add(signature);
        chains.push({
          addresses: [chainTxs[0].from, ...chainTxs.map((tx) => tx.to)],
          txIds: chainTxs.map((tx) => tx.id),
          amounts: chainTxs.map((tx) => tx.amount),
          edges: chainTxs.length,
          startAmount: chainTxs[0].amount,
          endAmount: chainTxs[chainTxs.length - 1].amount,
          totalPeeled: round2(chainTxs[0].amount - chainTxs[chainTxs.length - 1].amount),
        });
      }
    }
  }
  void txs;
  return chains.sort((a, b) => b.edges - a.edges || a.addresses[0].localeCompare(b.addresses[0]));
}

export function peelChainFor(address, transactions, options = {}) {
  const addr = normalizeAddress(address);
  return (
    detectPeelChains(transactions, options).find((chain) =>
      chain.addresses.includes(addr),
    ) || null
  );
}

/** Longest inactivity gap followed by renewed activity. */
export function dormantThenActive(address, transactions, options = {}) {
  const { thresholdDays = 90 } = options;
  const addr = normalizeAddress(address);
  const { incoming, outgoing } = buildIndex(transactions);
  const activity = [...(incoming.get(addr) || []), ...(outgoing.get(addr) || [])]
    .map((tx) => ({ tx, time: parseTime(tx) }))
    .filter((entry) => entry.time !== null)
    .sort((a, b) => a.time - b.time);
  let longest = null;
  for (let i = 1; i < activity.length; i += 1) {
    const gapDays = (activity[i].time - activity[i - 1].time) / 86_400_000;
    if (!longest || gapDays > longest.gapDays) {
      longest = {
        gapDays: round2(gapDays),
        dormantFrom: activity[i - 1].tx.timestamp,
        reactivatedAt: activity[i].tx.timestamp,
        reactivationTxId: activity[i].tx.id,
      };
    }
  }
  return {
    address: addr,
    activityCount: activity.length,
    longestGap: longest,
    flagged: Boolean(longest && longest.gapDays >= thresholdDays),
    thresholdDays,
  };
}

/**
 * Rapid pass-through: value arrives and a similar amount (>=80%) leaves
 * within `windowHours`. Suggests a transit/mule wallet rather than an
 * end user. Returns the strongest (fastest) match.
 */
export function rapidPassThrough(address, transactions, options = {}) {
  const { windowHours = 24, minForwardRatio = 0.8 } = options;
  const addr = normalizeAddress(address);
  const { incoming, outgoing } = buildIndex(transactions);
  let best = null;
  for (const inbound of incoming.get(addr) || []) {
    const inTime = parseTime(inbound);
    if (inTime === null || inbound.amount <= 0) continue;
    for (const outbound of outgoing.get(addr) || []) {
      const outTime = parseTime(outbound);
      if (outTime === null) continue;
      const hours = (outTime - inTime) / 3_600_000;
      if (hours < 0 || hours > windowHours) continue;
      const ratio = outbound.amount / inbound.amount;
      if (ratio < minForwardRatio || ratio > 1.05) continue;
      if (!best || hours < best.hours) {
        best = {
          inboundTxId: inbound.id,
          outboundTxId: outbound.id,
          amountIn: inbound.amount,
          amountOut: outbound.amount,
          forwardedRatio: round2(ratio),
          hours: round2(hours),
        };
      }
    }
  }
  return { address: addr, flagged: Boolean(best), match: best, windowHours };
}

/**
 * Stablecoin flow tracing: follow value forward from a start address,
 * hop by hop, recording amount and fee at each step. Branching produces
 * multiple paths; cycles are cut per path; results are capped for review.
 */
export function traceFlow(startAddress, transactions, options = {}) {
  const { maxHops = 4, asset = null, minAmount = 0, maxPaths = 25 } = options;
  const start = normalizeAddress(startAddress);
  const { outgoing } = buildIndex(transactions);
  const paths = [];

  const walk = (current, visited, steps) => {
    if (paths.length >= maxPaths) return;
    if (steps.length > 0) {
      paths.push({
        addresses: [start, ...steps.map((step) => step.to)],
        steps: [...steps],
        hops: steps.length,
        startAmount: steps[0].amount,
        endAmount: steps[steps.length - 1].amount,
        totalFees: round2(steps.reduce((sum, step) => sum + (step.fee || 0), 0)),
      });
    }
    if (steps.length >= maxHops) return;
    const nextTxs = (outgoing.get(current) || [])
      .filter((tx) => !visited.has(tx.to))
      .filter((tx) => asset === null || tx.asset === asset)
      .filter((tx) => tx.amount >= minAmount)
      .sort((a, b) => b.amount - a.amount);
    for (const tx of nextTxs) {
      visited.add(tx.to);
      steps.push({
        txId: tx.id,
        from: tx.from,
        to: tx.to,
        amount: tx.amount,
        fee: tx.fee || 0,
        asset: tx.asset,
        timestamp: tx.timestamp,
        netAfterFee: round2(tx.amount - (tx.fee || 0)),
      });
      walk(tx.to, visited, steps);
      steps.pop();
      visited.delete(tx.to);
      if (paths.length >= maxPaths) return;
    }
  };
  walk(start, new Set([start]), []);
  // Longest, then largest paths first — the most review-worthy trails.
  return paths.sort((a, b) => b.hops - a.hops || b.endAmount - a.endAmount);
}

/** Neighbourhood of an address for graph rendering: nodes with hop depth. */
export function neighbourhood(address, transactions, labels = [], options = {}) {
  const { depth = 2 } = options;
  const start = normalizeAddress(address);
  const { txs, undirected } = buildIndex(transactions);
  const labelsByAddress = labelMap(labels);
  const hopOf = new Map([[start, 0]]);
  let frontier = [start];
  for (let hop = 1; hop <= depth; hop += 1) {
    const next = [];
    for (const current of frontier) {
      for (const neighbour of [...new Set(undirected.get(current) || [])].sort()) {
        if (!hopOf.has(neighbour)) {
          hopOf.set(neighbour, hop);
          next.push(neighbour);
        }
      }
    }
    frontier = next;
  }
  const nodes = [...hopOf.entries()]
    .map(([addr, hop]) => ({
      address: addr,
      hop,
      label: labelsByAddress.get(addr)?.label || null,
      isCenter: addr === start,
    }))
    .sort((a, b) => a.hop - b.hop || a.address.localeCompare(b.address));
  const edges = txs
    .filter((tx) => hopOf.has(tx.from) && hopOf.has(tx.to))
    .map((tx) => ({
      txId: tx.id,
      from: tx.from,
      to: tx.to,
      amount: tx.amount,
      asset: tx.asset,
      fee: tx.fee || 0,
      timestamp: tx.timestamp,
    }));
  return { center: start, depth, nodes, edges };
}

/**
 * Structuring / smurfing detection (supporting analytics, not scored).
 * FATF virtual-asset red flags include many small transfers apparently
 * structured to stay under a reporting threshold. We flag an address with
 * at least `minCount` outbound transfers in a rolling window, each in
 * [threshold*bandLow, threshold) for one asset, whose total crosses the
 * threshold. A pattern is a reason to look closer, never proof: payroll,
 * DCA and treasury batching can look similar, so this stays out of the
 * 0-100 score until an analyst sets a threshold for their jurisdiction.
 */
export function detectStructuring(transactions, options = {}) {
  const { threshold = 10000, bandLow = 0.8, minCount = 3, windowHours = 24 } = options;
  if (!(threshold > 0) || !(bandLow > 0 && bandLow < 1) || minCount < 2) {
    throw new Error("detectStructuring needs threshold > 0, 0 < bandLow < 1, minCount >= 2.");
  }
  const { txs, outgoing } = buildIndex(transactions);
  const findings = [];
  for (const [address, outs] of [...outgoing.entries()].sort()) {
    const byAsset = new Map();
    for (const tx of outs) {
      if (tx.amount >= threshold * bandLow && tx.amount < threshold) {
        if (!byAsset.has(tx.asset)) byAsset.set(tx.asset, []);
        byAsset.get(tx.asset).push(tx);
      }
    }
    for (const [asset, candidates] of [...byAsset.entries()].sort()) {
      for (let i = 0; i < candidates.length; i += 1) {
        const start = parseTime(candidates[i]);
        const windowTxs = candidates.filter((tx) => {
          const t = parseTime(tx);
          return t !== null && start !== null && t >= start && t - start <= windowHours * 3600000;
        });
        const total = windowTxs.reduce((s, tx) => s + tx.amount, 0);
        if (windowTxs.length >= minCount && total >= threshold) {
          findings.push({
            address, asset, threshold, count: windowTxs.length,
            total: round2(total), windowHours,
            txIds: windowTxs.map((tx) => tx.id),
            amounts: windowTxs.map((tx) => tx.amount),
            evidence: `${windowTxs.length} outbound ${asset} transfers just below ${threshold} ` +
              `within ${windowHours}h totalling ${round2(total)} (tx ${windowTxs.map((t)=>t.id).join(", ")}). ` +
              `Structuring-shaped; verify a legitimate explanation before escalating.`,
          });
          break;
        }
      }
    }
  }
  return findings;
}

export function structuringFor(address, transactions, options = {}) {
  const addr = normalizeAddress(address);
  return detectStructuring(transactions, options).filter((f) => f.address === addr);
}

export function riskBand(score) {
  if (score >= 70) return "critical";
  if (score >= 45) return "high";
  if (score >= 20) return "medium";
  return "low";
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Score one address 0–100 from transparent, evidence-carrying factors.
 * Every factor reports its points, its cap, and the concrete evidence
 * (paths, tx ids, counts) behind it, so an analyst can disagree with it.
 */
export function scoreAddress(address, dataset) {
  const addr = normalizeAddress(address);
  const transactions = dataset.transactions || [];
  const labels = dataset.labels || [];
  const factors = [];

  const ownLabelEarly = labelMap(labels).get(addr) || null;
  factors.push({
    id: "direct-sample-label",
    title: "Direct high-risk sample label",
    points: ownLabelEarly && HIGH_RISK_LABELS.includes(ownLabelEarly.label) ? 35 : 0,
    maxPoints: 35,
    evidence:
      ownLabelEarly && HIGH_RISK_LABELS.includes(ownLabelEarly.label)
        ? `Address itself carries the sample label "${ownLabelEarly.label}" (${ownLabelEarly.source}).`
        : ownLabelEarly
          ? `Address carries the non-high-risk sample label "${ownLabelEarly.label}".`
          : "Address carries no label in the supplied label set.",
    details: ownLabelEarly,
  });

  const mixer = proximityToLabel(addr, transactions, labels, {
    labelTypes: ["mixer"],
    maxPoints: 20,
  });
  factors.push({
    id: "mixer-exposure",
    title: "Mixer / tumbler exposure (sample labels)",
    points: mixer.decayedPoints,
    maxPoints: 20,
    evidence: mixer.found
      ? `${mixer.hops} hop(s) from sample-labelled mixer ${mixer.label.address} via ${mixer.path.join(" → ")}`
      : "No sample-labelled mixer within 4 hops.",
    details: mixer,
  });

  const highRisk = proximityToLabel(addr, transactions, labels, {
    labelTypes: ["darknet-market-style", "sanctioned-style"],
    maxPoints: 15,
  });
  factors.push({
    id: "high-risk-counterparty",
    title: "High-risk counterparty proximity (sample labels)",
    points: highRisk.decayedPoints,
    maxPoints: 15,
    evidence: highRisk.found
      ? `${highRisk.hops} hop(s) from ${highRisk.label.label} sample address ${highRisk.label.address} via ${highRisk.path.join(" → ")}`
      : "No darknet-market-style or sanctioned-style sample address within 4 hops.",
    details: highRisk,
  });

  const peel = peelChainFor(addr, transactions);
  const peelPoints = peel ? Math.min(12, 5 + peel.edges) : 0;
  factors.push({
    id: "peel-chain",
    title: "Peel-chain participation",
    points: peelPoints,
    maxPoints: 12,
    evidence: peel
      ? `On a ${peel.edges}-edge peel chain ${peel.addresses.join(" → ")} (${peel.startAmount} → ${peel.endAmount}, ${peel.totalPeeled} peeled).`
      : "Not part of a detected peel chain (≥4 forwarding hops).",
    details: peel,
  });

  const fan = fanInOut(addr, transactions);
  let fanPoints = 0;
  if (fan.pattern === "fan-out" || fan.pattern === "fan-in") fanPoints = 7;
  else if (fan.distinctReceivers >= 4 || fan.distinctSenders >= 4) fanPoints = 3;
  factors.push({
    id: "fan-pattern",
    title: "Fan-in / fan-out pattern",
    points: fanPoints,
    maxPoints: 7,
    evidence: `${fan.distinctSenders} distinct sender(s), ${fan.distinctReceivers} distinct receiver(s), fan-out ratio ${fan.fanOutRatio}, pattern: ${fan.pattern}.`,
    details: fan,
  });

  const dormant = dormantThenActive(addr, transactions);
  let dormantPoints = 0;
  if (dormant.longestGap && dormant.longestGap.gapDays >= 180) dormantPoints = 6;
  else if (dormant.flagged) dormantPoints = 4;
  factors.push({
    id: "dormant-then-active",
    title: "Dormant-then-active behaviour",
    points: dormantPoints,
    maxPoints: 6,
    evidence: dormant.longestGap
      ? `Longest inactivity gap ${dormant.longestGap.gapDays} day(s), reactivated ${dormant.longestGap.reactivatedAt} (tx ${dormant.longestGap.reactivationTxId}).`
      : "Fewer than two recorded activities; no gap measurable.",
    details: dormant,
  });

  const passThrough = rapidPassThrough(addr, transactions);
  factors.push({
    id: "rapid-pass-through",
    title: "Rapid pass-through (transit wallet)",
    points: passThrough.flagged ? 5 : 0,
    maxPoints: 5,
    evidence: passThrough.flagged
      ? `Received ${passThrough.match.amountIn} (tx ${passThrough.match.inboundTxId}) and forwarded ${passThrough.match.amountOut} (tx ${passThrough.match.outboundTxId}) within ${passThrough.match.hours}h.`
      : "No inbound amount forwarded at ≥80% within 24h.",
    details: passThrough,
  });

  const score = Math.min(
    100,
    factors.reduce((sum, factor) => sum + factor.points, 0),
  );
  const ownLabel = labelMap(labels).get(addr) || null;
  return {
    address: addr,
    score,
    band: riskBand(score),
    ownLabel,
    factors,
    metrics: {
      inboundCount: fan.inboundCount,
      outboundCount: fan.outboundCount,
      distinctSenders: fan.distinctSenders,
      distinctReceivers: fan.distinctReceivers,
      volumeIn: fan.volumeIn,
      volumeOut: fan.volumeOut,
    },
    disclaimer: SAMPLE_DISCLAIMER,
  };
}

/** Full exportable screening report for one address. */
export function generateReport(address, dataset, options = {}) {
  const { depth = 2, traceHops = 4, generatedAt = null } = options;
  const scored = scoreAddress(address, dataset);
  return {
    tool: "ChainSentinel (Aegis Finance Suite)",
    reportType: "address-screening",
    generatedAt: generatedAt || new Date().toISOString(),
    address: scored.address,
    score: scored.score,
    band: scored.band,
    ownLabel: scored.ownLabel,
    metrics: scored.metrics,
    factors: scored.factors.map(({ id, title, points, maxPoints, evidence }) => ({
      id,
      title,
      points,
      maxPoints,
      evidence,
    })),
    structuring: structuringFor(scored.address, dataset.transactions),
    neighbourhood: neighbourhood(scored.address, dataset.transactions, dataset.labels, { depth }),
    flowTrace: traceFlow(scored.address, dataset.transactions, { maxHops: traceHops }).slice(0, 10),
    datasetSummary: summarizeDataset(dataset),
    disclaimer: SAMPLE_DISCLAIMER,
    analystNote:
      "Heuristic screening lead only. Verify against authoritative sources " +
      "and full transaction history before any compliance decision.",
  };
}

export function summarizeDataset(dataset) {
  const transactions = dataset.transactions || [];
  const { addresses } = buildIndex(transactions);
  const assets = [...new Set(transactions.map((tx) => tx.asset))].sort();
  const times = transactions.map(parseTime).filter((t) => t !== null);
  return {
    transactionCount: transactions.length,
    addressCount: addresses.size,
    labelCount: (dataset.labels || []).length,
    assets,
    earliest: times.length ? new Date(Math.min(...times)).toISOString() : null,
    latest: times.length ? new Date(Math.max(...times)).toISOString() : null,
  };
}
