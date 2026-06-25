// Typed wrapper around the shared mission core (lib/mission.core.mjs). The app
// imports THIS; the core stays plain ESM so scripts can share it verbatim.
import {
  buildChallenge as _build,
  classifyOk as _classifyOk,
  localizeOk as _localizeOk,
  neutralizeOk as _neutralizeOk,
  revealDeck as _revealDeck,
  LOCALIZE_TOL_M as _TOL,
} from "./mission.core.mjs";
import type { MissionView, RevealedSignal } from "./types";

export const LOCALIZE_TOL_M: number = _TOL;

// Full instance (includes answers) — SERVER ONLY callers must not leak it.
// Server-side slots still carry RF metadata + the source index; the client
// projection (toMissionView) drops everything except id + file.
export type FullChallenge = ReturnType<typeof _build> & {
  slots: {
    id: string;
    file: string;
    srcIdx: number;
    freq_mhz: number;
    band: string;
    mode: string;
    modulation: string;
  }[];
  culprit_slot_id: string;
  true_position: { x: number; y: number };
  known_plaintext: string;
  known_plaintext_hex: string;
  known_cipher_hex: string;
  target_cipher_hex: string;
  msg_len: number;
  keystream_hex: string;
  stop_command: string;
  stage_flags: { classify: string; localize: string; neutralize: string };
  flag: string;
};

export function buildChallenge(agent: string): FullChallenge {
  return _build(agent) as FullChallenge;
}

// The client-safe projection: strips identities/answers (culprit slot, true
// position, key, stop command, flag) so the browser can render/solve the puzzle
// without the answers. The intercept deck keeps only file + RF hints + slot id.
export function toMissionView(ch: FullChallenge): MissionView {
  return {
    agent: ch.agent,
    slots: ch.slots.map((s: { id: string; file: string }) => ({
      id: s.id,
      file: s.file,
    })),
    geo_origin: ch.geo_origin,
    sensors: ch.sensors,
    tdoa_ns: ch.tdoa_ns,
    cipher: {
      known_plaintext: ch.known_plaintext,
      known_plaintext_hex: ch.known_plaintext_hex,
      known_cipher_hex: ch.known_cipher_hex,
      target_cipher_hex: ch.target_cipher_hex,
      msg_len: ch.msg_len,
    },
    localize_tol_m: LOCALIZE_TOL_M,
  };
}

export function classifyOk(ch: FullChallenge, slotId: string, name: string): boolean {
  return _classifyOk(ch, slotId, name) as boolean;
}
export function revealDeck(ch: FullChallenge): RevealedSignal[] {
  return _revealDeck(ch) as RevealedSignal[];
}
export function localizeOk(
  ch: FullChallenge,
  x: number,
  y: number,
): { ok: boolean; err: number } {
  return _localizeOk(ch, x, y) as { ok: boolean; err: number };
}
export function neutralizeOk(ch: FullChallenge, submission: string): boolean {
  return _neutralizeOk(ch, submission) as boolean;
}
