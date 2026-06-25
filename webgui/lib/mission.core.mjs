// ============================================================================
// MISSION CORE  (plain ESM — shared by the app, the roster generator, and the
// self-test). NO secrets and NO answers are stored here: every per-agent value
// (sensor geometry, TDOA, keystream, stop command, intercepted ciphertext) is
// DERIVED deterministically from the agent's username with a keyed hash, so the
// same agent always regenerates the identical challenge and two agents get
// different ones. The "answers" are recomputed from this same code, never
// written to disk.
//
// THEME: counter-UAS (anti-drone) SIGINT. Three stages:
//   1) CLASSIFY  — identify the intercepted control link (a real signal from
//                  the Signal Identification Wiki: the Quadcopter Telemetry
//                  Signal / SiK / 3DR telemetry radio).
//   2) LOCALIZE  — multilaterate the drone from per-sensor TDOA (time
//                  difference of arrival) using the speed of light.
//   3) NEUTRALIZE— recover the STOP command from an intercepted stream-cipher
//                  message WITHOUT the key, via a known-plaintext attack. The
//                  ground station reused the same keystream for two messages,
//                  so XOR-ing a KNOWN plaintext with its ciphertext recovers the
//                  keystream, which then decrypts the target ciphertext:
//                      keystream  = P_known XOR C_known
//                      P_target   = C_target XOR keystream
// ============================================================================

import crypto from "node:crypto";

export const C_LIGHT = 299_792_458.0; // m/s
export const LOCALIZE_TOL_M = 150.0; // accepted fix error, metres
export const MSG_LEN = 24; // command field length, bytes (space-padded; fits
                           // the longest "VERB#CODE", e.g. EMERGENCY_STOP#1C51)

// ---------------------------------------------------------------------------
// STAGE 1 INTERCEPT DECK.
//
// Direction-finding pulled SEVERAL emitters out of the air over the target
// area. The operator must classify every recording and reason about which one
// could actually carry commands to/from the hostile UAS.
//
// The DISCRIMINATOR (the storyline rule the player must deduce): the command
// link to a drone must be (a) an AVIATION system and (b) a TWO-WAY, ADDRESSED
// DATALINK — a ground station can send a message to one specific airframe and
// get data back. Only ONE intercept satisfies both:
//
//   • ACARS  — aviation + two-way addressable datalink  →  THE CULPRIT
//   • ADS-B  — aviation, but BROADCAST-ONLY surveillance (no uplink/addressing)
//   • ATIS   — aviation, but a ONE-WAY recorded VOICE broadcast
//   • everything else — not aviation at all (rail, taxi, satellite, time, HF…)
//
// Filenames are opaque tokens so the answer can't be read off the name; the
// truth table below never reaches the browser until a slot is solved.
//
// `accept` holds the aliases that satisfy each slot's classification. The
// culprit slot additionally gates stage 1.
// ---------------------------------------------------------------------------
export const SIGNALS = [
  {
    file: "/intercept_8207d1c2a7.mp3",
    name: "ACARS",
    aviation: true,
    datalink: true,
    isCulprit: true,
    freq_mhz: 131.55,
    band: "VHF airband",
    mode: "character-oriented datalink",
    modulation: "MSK over AM · 2400 bps",
    note: "Two-way, addressed aircraft↔ground messaging. Can command a specific airframe.",
    accept: ["acars", "aircraft communications addressing and reporting system", "aircraft communications addressing reporting system"],
  },
  {
    file: "/intercept_098a251a51.mp3",
    name: "ADS-B",
    aviation: true,
    datalink: false,
    freq_mhz: 1090.0,
    band: "1090 MHz (L-band)",
    mode: "broadcast surveillance",
    modulation: "PPM · 1 Mbps",
    note: "Aviation — but BROADCAST-ONLY position reporting. No uplink, no addressing.",
    accept: ["adsb", "ads b", "automatic dependent surveillance broadcast", "automatic dependent surveillance"],
  },
  {
    file: "/intercept_1929fa640e.mp3",
    name: "ATIS",
    aviation: true,
    datalink: false,
    freq_mhz: 126.7,
    band: "VHF airband",
    mode: "recorded voice broadcast",
    modulation: "AM voice",
    note: "Aviation — but a ONE-WAY recorded terminal-information voice loop.",
    accept: ["atis", "automatic terminal information service"],
  },
  {
    file: "/intercept_7ec6cdceb6.mp3",
    name: "ATCS (rail)",
    aviation: false,
    datalink: true,
    freq_mhz: 935.0,
    band: "UHF",
    mode: "rail control datalink",
    modulation: "FSK",
    note: "Advanced Train Control — a railway datalink. The acronym is a decoy; not aviation.",
    accept: ["atcs", "advanced train control", "advanced train control system", "train control"],
  },
  {
    file: "/intercept_b95848f5c7.mp3",
    name: "Inmarsat BGAN",
    aviation: false,
    datalink: true,
    freq_mhz: 1545.0,
    band: "L-band satellite",
    mode: "satellite broadband",
    modulation: "WFM / OFDM-like",
    note: "Geostationary satellite broadband terminal. Space link, not the UAS control band.",
    accept: ["bgan", "inmarsat", "inmarsat bgan", "broadband global area network"],
  },
  {
    file: "/intercept_158fd13c62.mp3",
    name: "Cubesat telemetry (AprizeSat)",
    aviation: false,
    datalink: false,
    freq_mhz: 137.5,
    band: "VHF satellite downlink",
    mode: "LEO telemetry",
    modulation: "FSK",
    note: "Low-earth-orbit smallsat telemetry downlink.",
    accept: ["aprizesat", "cubesat", "satellite telemetry", "leo telemetry", "smallsat"],
  },
  {
    file: "/intercept_075e68ea0a.mp3",
    name: "Taxi dispatch (Autocab)",
    aviation: false,
    datalink: false,
    freq_mhz: 165.0,
    band: "VHF land mobile",
    mode: "dispatch voice/data",
    modulation: "NFM",
    note: "Private land-mobile taxi dispatch.",
    accept: ["autocab", "taxi", "taxi dispatch", "land mobile", "dispatch"],
  },
  {
    file: "/intercept_eb99321270.wav",
    name: "Altai radiotelephone",
    aviation: false,
    datalink: false,
    freq_mhz: 337.0,
    band: "UHF",
    mode: "analog car phone",
    modulation: "FM",
    note: "Soviet-era Altai mobile radiotelephone (early car phone).",
    accept: ["altai", "radiotelephone", "car phone", "carphone"],
  },
  {
    file: "/intercept_78d63696b1.mp3",
    name: "Bluetooth",
    aviation: false,
    datalink: true,
    freq_mhz: 2440.0,
    band: "2.4 GHz ISM",
    mode: "short-range PAN",
    modulation: "GFSK / FHSS",
    note: "Consumer short-range personal-area-network link. Metres of range.",
    accept: ["bluetooth", "bt", "ieee 802.15", "802.15"],
  },
  {
    file: "/intercept_2921ca95f6.mp3",
    name: "MIL-STD-188-141 ALE",
    aviation: false,
    datalink: true,
    freq_mhz: 7.8,
    band: "HF",
    mode: "automatic link establishment",
    modulation: "8-FSK MFSK",
    note: "Military HF Automatic Link Establishment. Ground/marine HF, not the UAS band.",
    accept: ["ale", "mil-std-188-141", "mil 188 141", "188-141", "automatic link establishment", "mil std 188 141"],
  },
  {
    file: "/intercept_7e820bdb3e.mp3",
    name: "BRAS-3 (HF radiofax/utility)",
    aviation: false,
    datalink: false,
    freq_mhz: 1.791,
    band: "HF / MF",
    mode: "HF utility",
    modulation: "AM",
    note: "HF utility transmission. Long-haul HF, unrelated to drone control.",
    accept: ["bras", "bras-3", "bras 3", "hf utility", "radiofax"],
  },
  {
    file: "/intercept_afa2960d01.mp3",
    name: "BPC time signal",
    aviation: false,
    datalink: false,
    freq_mhz: 0.06825,
    band: "LF",
    mode: "time standard",
    modulation: "ASK",
    note: "Chinese BPC longwave time-and-frequency standard.",
    accept: ["bpc", "time signal", "time standard", "wwvb", "dcf77", "time code"],
  },
  {
    file: "/intercept_9e656425c6.mp3",
    name: "Longwave AM broadcast",
    aviation: false,
    datalink: false,
    freq_mhz: 0.198,
    band: "LF (longwave)",
    mode: "AM broadcast",
    modulation: "AM voice/music",
    note: "Commercial longwave AM broadcast station.",
    accept: ["am broadcast", "longwave", "long wave", "lw broadcast", "broadcast", "am radio"],
  },
];

export const CULPRIT = SIGNALS.find((s) => s.isCulprit);

// Back-compat alias (some call sites referenced SIGNAL).
export const SIGNAL = CULPRIT;

// Pool of plausible counter-UAS command verbs. The agent's STOP command is one
// of these plus a per-agent code; a non-stop verb becomes the known-plaintext crib.
const COMMAND_VERBS = [
  "ARM_MOTORS",
  "TAKEOFF",
  "HOLD_POSITION",
  "RETURN_TO_HOME",
  "DESCEND",
  "ASCEND",
  "ORBIT_TARGET",
  "STREAM_VIDEO",
  "SET_WAYPOINT",
  "DISARM_MOTORS", // <- stop-class verbs
  "KILL_MOTORS",
  "FORCE_LAND",
  "EMERGENCY_STOP",
];
// Which verbs count as "stop the threat" (the answer is always one of these).
const STOP_VERBS = ["DISARM_MOTORS", "KILL_MOTORS", "FORCE_LAND", "EMERGENCY_STOP"];

// ---------------------------------------------------------------------------
// Deterministic keyed byte-stream RNG (HMAC-SHA256 over a counter).
// ---------------------------------------------------------------------------
class RNG {
  constructor(seedStr) {
    this.seed = Buffer.from(String(seedStr));
    this.ctr = 0;
    this.buf = Buffer.alloc(0);
  }
  _more() {
    const h = crypto.createHmac("sha256", this.seed);
    h.update(Buffer.from(String(this.ctr++)));
    this.buf = Buffer.concat([this.buf, h.digest()]);
  }
  bytes(n) {
    while (this.buf.length < n) this._more();
    const out = this.buf.subarray(0, n);
    this.buf = this.buf.subarray(n);
    return Buffer.from(out);
  }
  float() {
    // 53-bit float in [0,1)
    const b = this.bytes(8);
    const hi = b.readUInt32BE(0) & 0x1fffff; // 21 bits
    const lo = b.readUInt32BE(4); // 32 bits
    return (hi * 2 ** 32 + lo) / 2 ** 53;
  }
  uniform(lo, hi) {
    return lo + (hi - lo) * this.float();
  }
  int(lo, hi) {
    return lo + Math.floor(this.float() * (hi - lo + 1));
  }
  pick(arr) {
    return arr[this.int(0, arr.length - 1)];
  }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

// ---------------------------------------------------------------------------
// Stream-cipher helpers. The command channel XORs each message with a keystream
// (the per-agent secret). The vulnerability the player exploits: the SAME
// keystream is reused for the known message and the target, so XOR cancels it.
// ---------------------------------------------------------------------------

// Encode a command string into exactly MSG_LEN bytes (space-padded).
function commandToBytes(cmd) {
  const b = Buffer.alloc(MSG_LEN, 0x20); // pad with spaces
  Buffer.from(cmd, "ascii").copy(b, 0, 0, Math.min(cmd.length, MSG_LEN));
  return b;
}
function bytesToCommand(buf) {
  return Buffer.from(buf).toString("ascii").replace(/\x20+$/g, "");
}
function xorBytes(a, b) {
  const out = Buffer.alloc(Math.min(a.length, b.length));
  for (let i = 0; i < out.length; i++) out[i] = a[i] ^ b[i];
  return out;
}
function encryptCommand(keystream, cmd) {
  return xorBytes(keystream, commandToBytes(cmd));
}

// ---------------------------------------------------------------------------
// Build the full challenge instance for an agent (username).
// ---------------------------------------------------------------------------
export function buildChallenge(agent) {
  const rng = new RNG(`sigint-spy::v1::${agent}`);

  // ----- stage 1: the intercept deck (per-agent shuffled order + slot ids) ---
  // Each slot exposes ONLY the recording + RF hints + a neutral id (SIG-A,
  // SIG-B, …). The true identity / aviation / datalink flags stay server-side.
  const order = rng.shuffle(SIGNALS.map((_, i) => i));
  const slots = order.map((srcIdx, pos) => {
    const sig = SIGNALS[srcIdx];
    return {
      id: `SIG-${String.fromCharCode(65 + pos)}`, // SIG-A, SIG-B, …
      srcIdx,
      file: sig.file,
      freq_mhz: sig.freq_mhz,
      band: sig.band,
      mode: sig.mode,
      modulation: sig.modulation,
    };
  });
  const culpritSlotId = slots.find((s) => SIGNALS[s.srcIdx].isCulprit).id;

  // ----- stage 2: sensors + true drone position (local ENU metres) -----
  const originLat = +rng.uniform(24.0, 25.6).toFixed(5);
  const originLon = +rng.uniform(51.5, 55.6).toFixed(5);

  const sensors = [];
  for (let i = 0; i < 4; i++) {
    sensors.push({
      id: `S${i}`,
      x: +rng.uniform(-6000, 6000).toFixed(1),
      y: +rng.uniform(-6000, 6000).toFixed(1),
    });
  }
  const drone = {
    x: +rng.uniform(-3800, 3800).toFixed(1),
    y: +rng.uniform(-3800, 3800).toFixed(1),
  };
  const dist = (s) => Math.hypot(drone.x - s.x, drone.y - s.y);
  const toa0 = dist(sensors[0]) / C_LIGHT;
  const tdoa_ns = sensors.map((s) => +(((dist(s) / C_LIGHT) - toa0) * 1e9).toFixed(2));

  // ----- stage 3: keystream-reuse known-plaintext attack -----------------
  // The command channel XORs each MSG_LEN-byte message with a secret keystream.
  // The ground station REUSED that keystream, so we hand the player exactly:
  //   • one KNOWN command (plaintext) and its ciphertext  → the crib
  //   • the TARGET ciphertext (the stop command, encrypted)
  // Recover keystream = P_known XOR C_known, then P_target = C_target XOR ks.
  const keystream = rng.bytes(MSG_LEN);

  // The agent's STOP command: a stop-verb + a per-agent 4-hex code.
  const stopVerb = rng.pick(STOP_VERBS);
  const stopCode = rng.bytes(2).toString("hex").toUpperCase(); // 4 hex chars
  const stopCommand = `${stopVerb}#${stopCode}`; // <= MSG_LEN chars

  // The KNOWN (already-decoded) command, distinct from the stop command, used
  // as the crib. Pick a benign verb + its own code.
  const knownVerb = rng.pick(COMMAND_VERBS.filter((v) => !STOP_VERBS.includes(v)));
  const knownCode = rng.bytes(2).toString("hex").toUpperCase();
  const knownCommand = `${knownVerb}#${knownCode}`;

  const knownPlaintext = commandToBytes(knownCommand);
  const knownCipher = encryptCommand(keystream, knownCommand);
  const targetCipher = encryptCommand(keystream, stopCommand);

  const known_plaintext = knownCommand;
  const known_plaintext_hex = knownPlaintext.toString("hex");
  const known_cipher_hex = knownCipher.toString("hex");
  const target_cipher_hex = targetCipher.toString("hex");

  // ----- flags -----
  // One flag per stage (each solved stage yields its own), plus a legacy
  // mission flag kept for back-compat. All derived from username+stage so they
  // are unique per operator and never stored in source.
  const stageFlag = (stage) =>
    `SIGINT{${stage}_${agent}_${crypto
      .createHash("sha256")
      .update(`flag::${stage}::${agent}`)
      .digest("hex")
      .slice(0, 12)}}`;
  const stage_flags = {
    classify: stageFlag("classify"),
    localize: stageFlag("localize"),
    neutralize: stageFlag("neutralize"),
  };
  const flagToken = crypto
    .createHash("sha256")
    .update(`flag::${agent}`)
    .digest("hex")
    .slice(0, 12);
  const flag = `SIGINT{${agent}-${flagToken}}`;

  return {
    agent,
    slots, // shipped to client: deck of intercepts (file + RF hints + slot id)
    culprit_slot_id: culpritSlotId, // (answer-side: which slot is the UAS link)
    geo_origin: { lat: originLat, lon: originLon },
    sensors,
    tdoa_ns,
    true_position: drone, // (answer — recomputed, never shipped to client UI)
    // stage 3 (shipped to client): the crib pair + the target ciphertext.
    known_plaintext, // ASCII of the known command
    known_plaintext_hex, // its bytes in hex
    known_cipher_hex, // the known command, encrypted (same keystream)
    target_cipher_hex, // the STOP command, encrypted (what the player decrypts)
    msg_len: MSG_LEN,
    keystream_hex: keystream.toString("hex"), // (answer-side only)
    stop_command: stopCommand, // (answer)
    stage_flags, // (answer-side: one flag per stage, emitted on solve)
    flag, // (answer; legacy mission flag)
  };
}

// ---------------------------------------------------------------------------
// STAGE 1 answer-checking + post-solve reveal.
// ---------------------------------------------------------------------------
// The full truth table for an agent's deck (slot id -> identity). SERVER-ONLY:
// only return this to the client AFTER stage 1 is solved.
export function revealDeck(ch) {
  return ch.slots.map((slot) => {
    const sig = SIGNALS[slot.srcIdx];
    return {
      id: slot.id,
      name: sig.name,
      aviation: !!sig.aviation,
      datalink: !!sig.datalink,
      isCulprit: !!sig.isCulprit,
      note: sig.note,
    };
  });
}

// ---------------------------------------------------------------------------
// Canonical answers (recomputed; these are what the API checks against).
// ---------------------------------------------------------------------------
export function normalizeSignal(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Does `submission` name a given signal (by any accepted alias)?
function nameMatches(sig, submission) {
  const g = normalizeSignal(submission);
  if (!g) return false;
  return sig.accept.some((tok) => g === tok || g.includes(tok) || tok.includes(g));
}

// Stage 1: the operator must point to the ONE intercept that is the UAS command
// link AND name it. Pass the chosen slot id + the signal name. We verify the
// slot is the culprit and the name resolves to that signal (ACARS).
export function classifyOk(ch, slotId, nameSubmission) {
  const slot = ch.slots.find((s) => s.id === String(slotId || "").toUpperCase().trim());
  if (!slot) return false;
  const sig = SIGNALS[slot.srcIdx];
  if (!sig.isCulprit) return false; // wrong intercept chosen
  return nameMatches(sig, nameSubmission);
}

// Helper for hints / self-test: identify which signal a name resolves to.
export function nameToSignal(nameSubmission) {
  return SIGNALS.find((sig) => nameMatches(sig, nameSubmission)) || null;
}

export function localizeOk(ch, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const err = Math.hypot(x - ch.true_position.x, y - ch.true_position.y);
  return { ok: err <= LOCALIZE_TOL_M, err };
}

export function normalizeCommand(s) {
  return String(s || "").toUpperCase().replace(/\s+/g, "").trim();
}

export function neutralizeOk(ch, submission) {
  return normalizeCommand(submission) === normalizeCommand(ch.stop_command);
}

// Solve TDOA -> position (Gauss-Newton least squares). Used by the self-test
// to PROVE every agent's challenge is solvable from the shipped data alone.
export function solveTdoa(ch) {
  const s0 = ch.sensors[0];
  const rd = ch.tdoa_ns.map((t) => (t * 1e-9) * C_LIGHT); // range diffs vs S0
  let p = { x: 0, y: 0 };
  for (let iter = 0; iter < 200; iter++) {
    // residuals r_i = (|p - Si| - |p - S0|) - rd_i ; solve J^T J dp = -J^T r
    let JtJ = [
      [0, 0],
      [0, 0],
    ];
    let Jtr = [0, 0];
    const d0 = Math.hypot(p.x - s0.x, p.y - s0.y) || 1e-9;
    const g0 = [(p.x - s0.x) / d0, (p.y - s0.y) / d0];
    for (let i = 0; i < ch.sensors.length; i++) {
      const s = ch.sensors[i];
      const di = Math.hypot(p.x - s.x, p.y - s.y) || 1e-9;
      const gi = [(p.x - s.x) / di, (p.y - s.y) / di];
      const ri = di - d0 - rd[i];
      const J = [gi[0] - g0[0], gi[1] - g0[1]];
      JtJ[0][0] += J[0] * J[0];
      JtJ[0][1] += J[0] * J[1];
      JtJ[1][0] += J[1] * J[0];
      JtJ[1][1] += J[1] * J[1];
      Jtr[0] += J[0] * ri;
      Jtr[1] += J[1] * ri;
    }
    const det = JtJ[0][0] * JtJ[1][1] - JtJ[0][1] * JtJ[1][0];
    if (Math.abs(det) < 1e-9) break;
    const dx = -(JtJ[1][1] * Jtr[0] - JtJ[0][1] * Jtr[1]) / det;
    const dy = -(JtJ[0][0] * Jtr[1] - JtJ[1][0] * Jtr[0]) / det;
    p = { x: p.x + dx, y: p.y + dy };
    if (Math.hypot(dx, dy) < 1e-6) break;
  }
  return p;
}

// Solve stage 3 from shipped data alone (the keystream-reuse known-plaintext
// attack). keystream = P_known XOR C_known ; P_target = C_target XOR keystream.
// Used by the self-test to prove the challenge is solvable without the key.
export function solveNeutralize(ch) {
  const pKnown = Buffer.from(ch.known_plaintext_hex, "hex");
  const cKnown = Buffer.from(ch.known_cipher_hex, "hex");
  const cTarget = Buffer.from(ch.target_cipher_hex, "hex");
  const keystream = xorBytes(pKnown, cKnown);
  const pTarget = xorBytes(cTarget, keystream);
  return bytesToCommand(pTarget);
}

export { COMMAND_VERBS, STOP_VERBS };
