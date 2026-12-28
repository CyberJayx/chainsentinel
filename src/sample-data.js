/**
 * SAMPLE / synthetic chain data for ChainSentinel demonstration only.
 * Every address, label and amount below is invented. "mixer",
 * "darknet-market-style" and "sanctioned-style" are illustrative sample
 * labels — they do not identify any real person, service or address.
 * The same dataset ships as samples/sample-chain.json for import testing.
 */
export const SAMPLE_DATASET = {
  labels: [
    { address: "cs_mixer_sample_01", label: "mixer", source: "SAMPLE label set (synthetic)" },
    { address: "cs_darknet_sample_01", label: "darknet-market-style", source: "SAMPLE label set (synthetic)" },
    { address: "cs_sanctioned_sample_01", label: "sanctioned-style", source: "SAMPLE label set (synthetic)" },
    { address: "cs_exchange_sample_01", label: "exchange", source: "SAMPLE label set (synthetic)" },
    { address: "cs_merchant_sample_01", label: "merchant", source: "SAMPLE label set (synthetic)" },
  ],
  transactions: [
    // Dormant-then-active seed: risky wallet sits idle for ~7 months.
    { id: "sample-tx-001", from: "cs_wallet_old_sample", to: "cs_wallet_risky_01", amount: 50, asset: "USDC-sample", fee: 0.1, timestamp: "2025-06-01T09:00:00Z" },
    // Clean salary-style flow: exchange -> clean wallet -> merchant/friend.
    { id: "sample-tx-002", from: "cs_exchange_sample_01", to: "cs_wallet_clean_01", amount: 2500, asset: "USDC-sample", fee: 1, timestamp: "2025-11-01T09:00:00Z" },
    { id: "sample-tx-003", from: "cs_wallet_clean_01", to: "cs_merchant_sample_01", amount: 180, asset: "USDC-sample", fee: 0.2, timestamp: "2025-11-04T12:00:00Z" },
    { id: "sample-tx-004", from: "cs_exchange_sample_01", to: "cs_wallet_clean_01", amount: 2500, asset: "USDC-sample", fee: 1, timestamp: "2025-12-01T09:00:00Z" },
    { id: "sample-tx-005", from: "cs_wallet_clean_01", to: "cs_merchant_sample_01", amount: 210, asset: "USDC-sample", fee: 0.2, timestamp: "2025-12-05T12:00:00Z" },
    { id: "sample-tx-006", from: "cs_exchange_sample_01", to: "cs_wallet_clean_01", amount: 2500, asset: "USDC-sample", fee: 1, timestamp: "2026-01-01T09:00:00Z" },
    { id: "sample-tx-007", from: "cs_wallet_clean_01", to: "cs_merchant_sample_01", amount: 195, asset: "USDC-sample", fee: 0.2, timestamp: "2026-01-04T12:00:00Z" },
    { id: "sample-tx-008", from: "cs_wallet_clean_01", to: "cs_wallet_friend_sample", amount: 75, asset: "USDC-sample", fee: 0.1, timestamp: "2026-01-06T12:00:00Z" },
    // Mixer exposure + rapid pass-through into a peel chain.
    { id: "sample-tx-009", from: "cs_mixer_sample_01", to: "cs_wallet_risky_01", amount: 10000, asset: "USDC-sample", fee: 5, timestamp: "2026-01-10T09:00:00Z" },
    { id: "sample-tx-010", from: "cs_wallet_risky_01", to: "cs_peel_sample_01", amount: 9800, asset: "USDC-sample", fee: 4, timestamp: "2026-01-10T11:30:00Z" },
    { id: "sample-tx-011", from: "cs_peel_sample_01", to: "cs_peel_sample_02", amount: 9550, asset: "USDC-sample", fee: 3.5, timestamp: "2026-01-10T15:00:00Z" },
    { id: "sample-tx-012", from: "cs_peel_sample_02", to: "cs_peel_sample_03", amount: 9300, asset: "USDC-sample", fee: 3, timestamp: "2026-01-10T19:00:00Z" },
    { id: "sample-tx-013", from: "cs_peel_sample_03", to: "cs_peel_sample_04", amount: 9050, asset: "USDC-sample", fee: 2.5, timestamp: "2026-01-10T23:00:00Z" },
    { id: "sample-tx-014", from: "cs_peel_sample_04", to: "cs_exchange_sample_01", amount: 8800, asset: "USDC-sample", fee: 2, timestamp: "2026-01-11T03:00:00Z" },
    // Second mixer tranche funding the fan-out below (keeps volumes coherent).
    { id: "sample-tx-015", from: "cs_mixer_sample_01", to: "cs_wallet_risky_01", amount: 4000, asset: "USDC-sample", fee: 2, timestamp: "2026-01-11T08:00:00Z" },
    // Transit wallet toward a darknet-market-style sample address.
    { id: "sample-tx-016", from: "cs_wallet_risky_01", to: "cs_wallet_mule_01", amount: 1200, asset: "USDC-sample", fee: 1, timestamp: "2026-01-11T09:00:00Z" },
    { id: "sample-tx-017", from: "cs_wallet_mule_01", to: "cs_darknet_sample_01", amount: 1150, asset: "USDC-sample", fee: 1, timestamp: "2026-01-11T10:00:00Z" },
    // Fan-out to six fresh sample wallets; one forwards toward a
    // sanctioned-style sample address.
    { id: "sample-tx-018", from: "cs_wallet_risky_01", to: "cs_fan_sample_01", amount: 400, asset: "USDC-sample", fee: 0.5, timestamp: "2026-01-11T12:00:00Z" },
    { id: "sample-tx-019", from: "cs_fan_sample_01", to: "cs_sanctioned_sample_01", amount: 380, asset: "USDC-sample", fee: 0.5, timestamp: "2026-01-11T13:00:00Z" },
    { id: "sample-tx-020", from: "cs_wallet_risky_01", to: "cs_fan_sample_02", amount: 350, asset: "USDC-sample", fee: 0.5, timestamp: "2026-01-11T12:10:00Z" },
    { id: "sample-tx-021", from: "cs_wallet_risky_01", to: "cs_fan_sample_03", amount: 320, asset: "USDC-sample", fee: 0.5, timestamp: "2026-01-11T12:20:00Z" },
    { id: "sample-tx-022", from: "cs_wallet_risky_01", to: "cs_fan_sample_04", amount: 300, asset: "USDC-sample", fee: 0.5, timestamp: "2026-01-11T12:30:00Z" },
    { id: "sample-tx-023", from: "cs_wallet_risky_01", to: "cs_fan_sample_05", amount: 280, asset: "USDC-sample", fee: 0.5, timestamp: "2026-01-11T12:40:00Z" },
    { id: "sample-tx-024", from: "cs_wallet_risky_01", to: "cs_fan_sample_06", amount: 260, asset: "USDC-sample", fee: 0.5, timestamp: "2026-01-11T12:50:00Z" },
  ],
};

export const SAMPLE_ADDRESSES = [
  "cs_wallet_risky_01",
  "cs_wallet_clean_01",
  "cs_wallet_mule_01",
  "cs_mixer_sample_01",
  "cs_peel_sample_02",
  "cs_exchange_sample_01",
];
