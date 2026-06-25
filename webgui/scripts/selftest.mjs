// Prove every agent's challenge is solvable from the data the client receives:
//  - TDOA least-squares recovers the true position within tolerance
//  - the codebook attack recovers the exact stop command
//  - determinism: same agent -> identical instance
import {
  buildChallenge,
  solveTdoa,
  solveNeutralize,
  localizeOk,
  neutralizeOk,
  classifyOk,
  revealDeck,
  LOCALIZE_TOL_M,
} from "../lib/mission.core.mjs";

const AGENTS = ["analyst01", "analyst07", "analyst26", "testuser", "alpha", "bravo-9", "Zulu_42"];
let fail = 0;

// any slot id that is NOT the culprit (for the negative test)
function otherSlotId(ch) {
  return ch.slots.find((s) => s.id !== ch.culprit_slot_id).id;
}

for (const a of AGENTS) {
  const ch = buildChallenge(a);

  // determinism
  const ch2 = buildChallenge(a);
  if (JSON.stringify(ch) !== JSON.stringify(ch2)) {
    console.error(`✗ ${a}: NOT deterministic`);
    fail++;
  }

  // stage 1 — must pick the culprit slot AND name it ACARS
  if (
    !classifyOk(ch, ch.culprit_slot_id, "ACARS") ||
    !classifyOk(ch, ch.culprit_slot_id, "acars") ||
    classifyOk(ch, ch.culprit_slot_id, "ADS-B") || // right slot, wrong name
    classifyOk(ch, otherSlotId(ch), "ACARS") // wrong slot
  ) {
    console.error(`✗ ${a}: classify gate wrong`);
    fail++;
  }
  // exactly one culprit in the deck
  const culprits = revealDeck(ch).filter((r) => r.isCulprit);
  if (culprits.length !== 1 || culprits[0].name !== "ACARS") {
    console.error(`✗ ${a}: deck must have exactly one ACARS culprit (got ${culprits.length})`);
    fail++;
  }

  // stage 2 — solve from shipped data
  const fix = solveTdoa(ch);
  const { ok: locOk, err } = localizeOk(ch, fix.x, fix.y);
  if (!locOk) {
    console.error(`✗ ${a}: TDOA solve err ${err.toFixed(1)}m > ${LOCALIZE_TOL_M}m`);
    fail++;
  }

  // stage 3 — codebook attack from shipped data
  const cmd = solveNeutralize(ch);
  if (!cmd || !neutralizeOk(ch, cmd)) {
    console.error(`✗ ${a}: codebook attack failed (got ${cmd}, want ${ch.stop_command})`);
    fail++;
  }

  // negative: a different stop verb / wrong code must NOT be accepted
  if (neutralizeOk(ch, "EMERGENCY_STOP#0000") && ch.stop_command !== "EMERGENCY_STOP#0000") {
    console.error(`✗ ${a}: accepts wrong command`);
    fail++;
  }

  console.log(
    `✓ ${a.padEnd(10)} fix_err=${err.toFixed(1)}m  cmd=${cmd}  flag=${ch.flag}`,
  );
}

// uniqueness across agents
const flags = new Set(AGENTS.map((a) => buildChallenge(a).flag));
const cmds = new Set(AGENTS.map((a) => buildChallenge(a).stop_command));
const keys = new Set(AGENTS.map((a) => buildChallenge(a).keystream_hex));
console.log(`\nunique flags: ${flags.size}/${AGENTS.length}, unique cmds: ${cmds.size}, unique keys: ${keys.size}/${AGENTS.length}`);
if (flags.size !== AGENTS.length || keys.size !== AGENTS.length) {
  console.error("✗ flags/keys not unique");
  fail++;
}

if (fail) {
  console.error(`\nSELFTEST FAILED: ${fail} problem(s)`);
  process.exit(1);
}
console.log("\nSELFTEST PASSED");
