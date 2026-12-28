import { scoreAddress, detectStructuring, SAMPLE_DISCLAIMER } from "../src/engine.js";
import { SAMPLE_DATASET } from "../src/sample-data.js";
console.log(SAMPLE_DISCLAIMER);
for (const a of ["cs_mixer_sample_01","cs_wallet_risky_01","cs_wallet_clean_01"]) {
  const r = scoreAddress(a, SAMPLE_DATASET);
  console.log(`${a}: ${r.score}/100 (${r.band})`);
}
console.log("structuring findings on sample:", detectStructuring(SAMPLE_DATASET.transactions).length);
