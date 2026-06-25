// ============================================================================
// gen-roster.mjs — create N operators, hash their passwords (scrypt), and write:
//   lib/users.data.json  — committed: usernames, salts, hashes (NO passwords)
//   ROSTER.md            — git-ignored handout: username, PLAINTEXT password,
//                          and that operator's unique stop command + flag
//   credentials.csv      — git-ignored credentials sheet
//
// Run:  node scripts/gen-roster.mjs            (default 26 operators)
//       N=40 node scripts/gen-roster.mjs
//
// Each operator's USERNAME seeds their unique challenge (lib/mission.core.mjs),
// so the stop command and flag are RECOMPUTED here, never stored in source.
// ============================================================================

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildChallenge, solveTdoa } from "../lib/mission.core.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const N = Number(process.env.N || 26);

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789abcdefghijkmnpqrstuvwxyz";
function genPassword(len = 12) {
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}
function hashPassword(password, saltHex) {
  return crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 32).toString("hex");
}

const stored = [];
const roster = [];

function addUser(username, password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPassword(password, salt);
  stored.push({ username, salt, hash });

  const ch = buildChallenge(username);
  const fix = solveTdoa(ch); // expected answer for the instructor sheet
  roster.push({
    username,
    password,
    signal: `ACARS @ ${ch.culprit_slot_id}`,
    position: `${ch.true_position.x.toFixed(0)}, ${ch.true_position.y.toFixed(0)} m (solved ${fix.x.toFixed(0)}, ${fix.y.toFixed(0)})`,
    stop: ch.stop_command,
    flagClassify: ch.stage_flags.classify,
    flagLocalize: ch.stage_flags.localize,
    flagNeutralize: ch.stage_flags.neutralize,
  });
}

for (let i = 0; i < N; i++) {
  addUser(`operator${String(i + 1).padStart(2, "0")}`, genPassword(12));
}
// hidden instructor/test account
addUser("testuser", "test");

fs.writeFileSync(path.join(root, "lib/users.data.json"), JSON.stringify(stored, null, 2) + "\n");

// ---- ROSTER.md -------------------------------------------------------------
const usingDefaultSecret = !process.env.FLAG_SECRET;
let md = `# SIGINT SPY — Instructor Roster (CONFIDENTIAL)\n\n`;
md += `Generated · ${N} operators (+ testuser) · 3 stages each.\n\n`;
if (usingDefaultSecret) {
  md += `> ⚠️  Built with the DEV fallback FLAG_SECRET. Flags depend ONLY on the username\n`;
  md += `> (not on FLAG_SECRET), so these match any deployment — but set strong\n`;
  md += `> SESSION_SECRET / FLAG_SECRET in production regardless.\n\n`;
}
md += `Do NOT commit this file (see .gitignore).\n\n`;
md += `**Per operator (2 attempts per stage, then it locks):** classify the deck · localize\n`;
md += `(east,north metres) · neutralize with the recovered STOP command. Each solved stage\n`;
md += `yields its own flag; the operator names themselves at the end and downloads a PDF\n`;
md += `certificate (name · UAE flag · "PROUD OF YOU" · solved count · earned flags).\n\n`;
md += `Stage 1: pick the ONE intercept that is the UAS link — **ACARS** (the only one that is\n`;
md += `both an aviation system and a two-way addressed datalink). Its slot id is randomised\n`;
md += `per operator (below).\n\n`;
md += `| operator | password | ACARS slot | drone pos (m) | STOP cmd | classify flag | localize flag | neutralize flag |\n`;
md += `| --- | --- | --- | --- | --- | --- | --- | --- |\n`;
for (const u of roster) {
  md += `| ${u.username} | \`${u.password}\` | ${u.signal} | ${u.position} | \`${u.stop}\` | \`${u.flagClassify}\` | \`${u.flagLocalize}\` | \`${u.flagNeutralize}\` |\n`;
}
md += `\nHidden helper account: \`testuser\` / \`test\`.\n`;
fs.writeFileSync(path.join(root, "ROSTER.md"), md);

// ---- credentials.csv -------------------------------------------------------
const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;
const rows = [["username", "password", "stop_command", "flag_classify", "flag_localize", "flag_neutralize"].map(csvCell).join(",")];
for (const u of roster) {
  rows.push([u.username, u.password, u.stop, u.flagClassify, u.flagLocalize, u.flagNeutralize].map(csvCell).join(","));
}
fs.writeFileSync(path.join(root, "credentials.csv"), rows.join("\n") + "\n");

console.log(`Wrote lib/users.data.json (${N} operators + testuser), ROSTER.md, credentials.csv`);
