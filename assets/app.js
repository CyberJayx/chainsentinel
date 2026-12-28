/**
 * ChainSentinel UI. All dynamic text is inserted with textContent /
 * createTextNode — imported data is never interpreted as markup.
 */
import {
  generateReport,
  neighbourhood,
  parseDataset,
  scoreAddress,
  summarizeDataset,
  traceFlow,
} from "../src/engine.js";
import { SAMPLE_ADDRESSES, SAMPLE_DATASET } from "../src/sample-data.js";

const BAND_COLORS = {
  low: "#34d399",
  medium: "#fbbf24",
  high: "#fb923c",
  critical: "#f87171",
};
const SVG_NS = "http://www.w3.org/2000/svg";
const GAUGE_ARC = Math.PI * 85;

let dataset = structuredClone(SAMPLE_DATASET);
let currentAddress = "cs_wallet_risky_01";
let scoreCache = new Map();

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function fmtAmount(value) {
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function cachedScore(address) {
  if (!scoreCache.has(address)) scoreCache.set(address, scoreAddress(address, dataset));
  return scoreCache.get(address);
}

function setStatus(id, message, isError = false) {
  const node = $(id);
  node.textContent = message;
  node.classList.toggle("error", isError);
}

function refreshAddressList() {
  const list = $("sample-addresses");
  list.replaceChildren();
  const all = new Set(SAMPLE_ADDRESSES);
  for (const tx of dataset.transactions) {
    all.add(tx.from);
    all.add(tx.to);
  }
  for (const address of [...all].sort()) {
    const option = document.createElement("option");
    option.value = address;
    list.append(option);
  }
  const summary = summarizeDataset(dataset);
  $("dataset-summary").textContent =
    `Loaded dataset: ${summary.transactionCount} transactions · ` +
    `${summary.addressCount} addresses · ${summary.labelCount} labels · ` +
    `assets: ${summary.assets.join(", ") || "none"} · ` +
    `${summary.earliest ? summary.earliest.slice(0, 10) : "?"} → ` +
    `${summary.latest ? summary.latest.slice(0, 10) : "?"}.`;
}

function renderGauge(result) {
  const fill = $("gauge-fill");
  fill.setAttribute("stroke-dasharray", String(GAUGE_ARC));
  fill.setAttribute(
    "stroke-dashoffset",
    String(GAUGE_ARC * (1 - result.score / 100)),
  );
  fill.style.stroke = BAND_COLORS[result.band];
  $("gauge-score").textContent = String(result.score);
  $("gauge-band").textContent = `${result.band} risk`;
  $("gauge-desc").textContent =
    `Risk score ${result.score} out of 100, band ${result.band}, for ${result.address}.`;
  $("screened-address").textContent =
    result.address +
    (result.ownLabel ? `  ·  sample label: ${result.ownLabel.label}` : "");
}

function renderMetrics(result) {
  const metrics = $("metrics");
  metrics.replaceChildren();
  const rows = [
    ["Inbound tx", result.metrics.inboundCount],
    ["Outbound tx", result.metrics.outboundCount],
    ["Senders", result.metrics.distinctSenders],
    ["Receivers", result.metrics.distinctReceivers],
    ["Volume in", fmtAmount(result.metrics.volumeIn)],
    ["Volume out", fmtAmount(result.metrics.volumeOut)],
  ];
  for (const [term, value] of rows) {
    const wrap = el("div");
    wrap.append(el("dt", null, term), el("dd", null, String(value)));
    metrics.append(wrap);
  }
}

function renderFactors(result) {
  const list = $("factors");
  list.replaceChildren();
  for (const factor of result.factors) {
    const item = el("li", "factor");
    const head = el("div", "factor-head");
    head.append(
      el("span", "factor-title", factor.title),
      el("span", "factor-points", `${factor.points} / ${factor.maxPoints} pts`),
    );
    const bar = el("div", "factor-bar");
    bar.setAttribute("role", "img");
    bar.setAttribute(
      "aria-label",
      `${factor.title}: ${factor.points} of ${factor.maxPoints} points`,
    );
    const fill = el("span", factor.points >= factor.maxPoints * 0.6 && factor.points > 0 ? "hot" : null);
    fill.style.width = `${factor.maxPoints ? (factor.points / factor.maxPoints) * 100 : 0}%`;
    bar.append(fill);
    item.append(head, bar, el("p", "factor-evidence", factor.evidence));
    list.append(item);
  }
}

function shortAddress(address) {
  return address.length > 24 ? `${address.slice(0, 21)}…` : address;
}

function renderGraph(address, depth) {
  const graph = $("graph");
  graph.replaceChildren();
  const { nodes, edges } = neighbourhood(address, dataset.transactions, dataset.labels, { depth });
  const cx = 450;
  const cy = 280;
  const rxStep = depth === 3 ? 128 : 155;
  const ryStep = depth === 3 ? 80 : 108;

  const byHop = new Map();
  for (const node of nodes) {
    if (!byHop.has(node.hop)) byHop.set(node.hop, []);
    byHop.get(node.hop).push(node);
  }
  const positions = new Map();
  for (const [hop, ring] of byHop) {
    ring.forEach((node, i) => {
      if (hop === 0) {
        positions.set(node.address, { x: cx, y: cy });
      } else {
        const angle = (i / ring.length) * Math.PI * 2 - Math.PI / 2 + hop * 0.35;
        positions.set(node.address, {
          x: cx + Math.cos(angle) * rxStep * hop,
          y: cy + Math.sin(angle) * ryStep * hop,
        });
      }
    });
  }

  // Hop rings for orientation.
  for (let hop = 1; hop <= depth; hop += 1) {
    graph.append(
      svgEl("ellipse", {
        cx, cy, rx: rxStep * hop, ry: ryStep * hop,
        fill: "none", stroke: "#1b2947", "stroke-dasharray": "3 6",
      }),
    );
  }

  const defs = svgEl("defs");
  const marker = svgEl("marker", {
    id: "arrow", viewBox: "0 0 10 10", refX: 9, refY: 5,
    markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse",
  });
  marker.append(svgEl("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: "#4d74b8" }));
  defs.append(marker);
  graph.append(defs);

  for (const edge of edges) {
    const a = positions.get(edge.from);
    const b = positions.get(edge.to);
    if (!a || !b) continue;
    const line = svgEl("line", {
      x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      class: "edge", "marker-end": "url(#arrow)",
    });
    line.append(svgEl("title", {}, `${edge.from} → ${edge.to}: ${fmtAmount(edge.amount)} ${edge.asset} (${edge.txId})`));
    graph.append(line);
    if (edges.length <= 30) {
      graph.append(
        svgEl("text", {
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 4,
          class: "edge-label", "text-anchor": "middle",
        }, fmtAmount(edge.amount)),
      );
    }
  }

  for (const node of nodes) {
    const pos = positions.get(node.address);
    const scored = cachedScore(node.address);
    const group = svgEl("g", {
      class: "node",
      tabindex: 0,
      role: "button",
      "aria-label":
        `${node.address}${node.label ? `, sample label ${node.label}` : ""}, ` +
        `risk ${scored.score} (${scored.band}), ${node.hop} hop(s) from centre. ` +
        `Activate to re-centre.`,
    });
    group.append(svgEl("title", {}, `${node.address} — risk ${scored.score}/100 (${scored.band})`));
    if (node.label) {
      group.append(svgEl("circle", { cx: pos.x, cy: pos.y, r: node.isCenter ? 24 : 19, class: "ring" }));
    }
    group.append(
      svgEl("circle", {
        cx: pos.x, cy: pos.y, r: node.isCenter ? 19 : 14,
        class: "core", fill: BAND_COLORS[scored.band],
      }),
    );
    group.append(
      svgEl("text", { x: pos.x, y: pos.y + (node.isCenter ? 38 : 32), "text-anchor": "middle" },
        shortAddress(node.address)),
    );
    if (node.label) {
      group.append(
        svgEl("text", { x: pos.x, y: pos.y - (node.isCenter ? 32 : 26), "text-anchor": "middle", class: "node-label" },
          node.label),
      );
    }
    const recenter = () => {
      $("address-input").value = node.address;
      screen(node.address);
    };
    group.addEventListener("click", recenter);
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        recenter();
      }
    });
    graph.append(group);
  }
}

function renderTrace(address) {
  const container = $("trace");
  container.replaceChildren();
  const paths = traceFlow(address, dataset.transactions, { maxHops: 4 }).slice(0, 6);
  if (paths.length === 0) {
    container.append(el("p", "trace-empty", "No outgoing flow from this address in the loaded dataset."));
    return;
  }
  paths.forEach((path, index) => {
    const card = el("article", "trace-path");
    card.append(
      el("h3", null,
        `Trail ${index + 1}: ${path.hops} hop(s) · ${fmtAmount(path.startAmount)} → ` +
        `${fmtAmount(path.endAmount)} · total fees ${fmtAmount(path.totalFees)}`),
    );
    const list = el("ol");
    for (const step of path.steps) {
      const item = el("li");
      const from = el("span", "addr", step.from);
      const to = el("span", "addr", step.to);
      item.append(
        from,
        document.createTextNode(" → "),
        to,
        document.createTextNode(
          `: ${fmtAmount(step.amount)} ${step.asset}, fee ${fmtAmount(step.fee)}, ` +
          `net ${fmtAmount(step.netAfterFee)} (${step.txId}, ${step.timestamp.slice(0, 16).replace("T", " ")}Z)`,
        ),
      );
      list.append(item);
    }
    card.append(list);
    container.append(card);
  });
}

function screen(address) {
  const addr = (address || "").trim();
  if (!addr) {
    setStatus("status", "Enter an address to screen.", true);
    return;
  }
  currentAddress = addr;
  const depth = Number($("depth-select").value) || 2;
  const result = cachedScore(addr);
  renderGauge(result);
  renderMetrics(result);
  renderFactors(result);
  renderGraph(addr, depth);
  renderTrace(addr);
  const known = dataset.transactions.some((tx) => tx.from === addr || tx.to === addr);
  setStatus(
    "status",
    known
      ? `Screened ${addr}: ${result.score}/100 (${result.band} risk). Sample-data heuristic — human review required.`
      : `${addr} does not appear in the loaded dataset, so it scores ${result.score}/100 on available evidence. Import data containing it for a meaningful screen.`,
    !known,
  );
}

function applyDataset(next, message) {
  dataset = next;
  scoreCache = new Map();
  refreshAddressList();
  const firstKnown =
    dataset.transactions.some((tx) => tx.from === currentAddress || tx.to === currentAddress)
      ? currentAddress
      : dataset.transactions[0].from;
  $("address-input").value = firstKnown;
  screen(firstKnown);
  setStatus("import-status", message);
}

$("screen-form").addEventListener("submit", (event) => {
  event.preventDefault();
  screen($("address-input").value);
});
$("depth-select").addEventListener("change", () => screen(currentAddress));

$("export-btn").addEventListener("click", () => {
  const depth = Number($("depth-select").value) || 2;
  const report = generateReport(currentAddress, dataset, { depth });
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `chainsentinel-report-${currentAddress}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setStatus("status", `Exported screening report JSON for ${currentAddress} (${report.score}/100, ${report.band}).`);
});

$("import-btn").addEventListener("click", () => {
  try {
    const parsed = parseDataset($("import-text").value);
    applyDataset(parsed, `Imported ${parsed.transactions.length} transactions and ${parsed.labels.length} labels from pasted JSON.`);
  } catch (error) {
    setStatus("import-status", `Import failed: ${error.message}`, true);
  }
});

$("import-file").addEventListener("change", async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  try {
    const parsed = parseDataset(await file.text());
    applyDataset(parsed, `Imported ${parsed.transactions.length} transactions and ${parsed.labels.length} labels from ${file.name}.`);
  } catch (error) {
    setStatus("import-status", `Import failed: ${error.message}`, true);
  }
});

$("reset-btn").addEventListener("click", () => {
  currentAddress = "cs_wallet_risky_01";
  $("address-input").value = currentAddress;
  applyDataset(structuredClone(SAMPLE_DATASET), "Restored the synthetic sample dataset.");
});

refreshAddressList();
screen(currentAddress);
