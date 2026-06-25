import "server-only";
import { buildChallenge } from "./mission";
import type { Stage } from "./types";

// ============================================================================
// PER-STAGE FLAGS — each solved stage yields its own flag. Derived inside the
// deterministic challenge build (sha256 over username+stage), so they are
// unique per operator and never stored in source. A stage flag is returned
// ONLY on a correct submission for that stage.
//
//   stage flag = `SIGINT{<stage>_<username>_<token>}`
// ============================================================================

export function stageFlagFor(username: string, stage: Stage): string {
  return buildChallenge(username).stage_flags[stage];
}

// Legacy whole-mission flag (kept for back-compat).
export function flagFor(username: string): string {
  return buildChallenge(username).flag;
}
