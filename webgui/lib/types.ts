// ============================================================================
// SHARED DATA MODEL — client-safe. No secrets, no answers.
//
// THEME: SIGINT SPY, a counter-UAS (anti-drone) signals-intelligence range.
// Each analyst gets a per-agent challenge with three stages: CLASSIFY the
// intercepted control link, LOCALIZE the drone by TDOA multilateration, and
// NEUTRALIZE it by recovering the STOP command from a stream-cipher intercept
// via a keystream-reuse known-plaintext attack (no key given): the operator is
// handed one known plaintext + its ciphertext + the target ciphertext.
// ============================================================================

export type Stage = "classify" | "localize" | "neutralize";

export type Sensor = { id: string; x: number; y: number };

// One intercepted recording in the stage-1 deck (client-safe: NO identity and
// NO RF metadata — only the raw recording. The analyst must identify the
// protocol from the audio itself, e.g. with the SIGINT Analyst Toolkit).
export type InterceptSlot = {
  id: string; // neutral slot id, e.g. "SIG-C"
  file: string; // opaque token filename under /public
};

// Post-solve reveal of a slot's true identity (returned only after stage 1).
export type RevealedSignal = {
  id: string;
  name: string;
  aviation: boolean;
  datalink: boolean;
  isCulprit: boolean;
  note: string;
};

// Stage-3 known-plaintext attack material (client-safe: the keystream and the
// stop command are NOT here — only the crib pair and the target ciphertext).
export type CipherIntercept = {
  known_plaintext: string; // the already-decoded command (ASCII)
  known_plaintext_hex: string; // its bytes, hex
  known_cipher_hex: string; // that command encrypted (same keystream)
  target_cipher_hex: string; // the STOP command encrypted (decrypt this)
  msg_len: number; // message length in bytes
};

// The client-safe view of an agent's challenge: everything needed to SOLVE it,
// but none of the answers (true position, key, stop command, flag are omitted).
export type MissionView = {
  agent: string;
  slots: InterceptSlot[];
  geo_origin: { lat: number; lon: number };
  sensors: Sensor[];
  tdoa_ns: number[];
  cipher: CipherIntercept;
  localize_tol_m: number;
};

// Two attempts per stage; after that the stage LOCKS as "failed" and the
// mission moves on (so the certificate's solved-count is meaningful).
export const MAX_ATTEMPTS = 2;

export type StageStatus = "open" | "solved" | "failed";

export type StageProgress = {
  status: StageStatus;
  attempts: number; // 0..MAX_ATTEMPTS
};

export type MissionProgress = {
  classify: StageProgress;
  localize: StageProgress;
  neutralize: StageProgress;
};

export const STAGES = ["classify", "localize", "neutralize"] as const;
