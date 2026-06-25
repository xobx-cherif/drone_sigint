import "server-only";
import crypto from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findUser } from "./users.server";
import { MAX_ATTEMPTS, type MissionProgress, type StageProgress, type Stage } from "./types";

// ============================================================================
// SESSION + PROGRESS — a single HMAC-signed cookie. No database.
//
// Cookie value: `${base64url(json)}.${base64url(hmac)}`
//   hmac = HMAC_SHA256(SESSION_SECRET, base64url(json))
// Tampering (flipping a stage to "solved") invalidates the signature.
//
// Honor-system caveat: deleting the cookie resets progress. The flag itself is
// still only emitted on a genuinely correct submission, so a reset gains
// nothing — you must actually solve each stage to get your flag.
// ============================================================================

export const COOKIE_NAME = "sgs_session";

export type SessionState = {
  u: string; // username
  p: MissionProgress; // per-stage status
  iat: number; // issued-at (epoch seconds)
};

const MAX_AGE_SECONDS = 60 * 60 * 12; // 12h

function sessionSecret(): string {
  return process.env.SESSION_SECRET || "DEV_INSECURE_SESSION_SECRET_change_me";
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

const freshStage = (): StageProgress => ({ status: "open", attempts: 0 });
const FRESH = (): MissionProgress => ({
  classify: freshStage(),
  localize: freshStage(),
  neutralize: freshStage(),
});

// Repair a single stage entry, tolerating the legacy string-only shape.
function normStage(s: unknown): StageProgress {
  if (s && typeof s === "object") {
    const o = s as Partial<StageProgress>;
    const status = o.status === "solved" || o.status === "failed" ? o.status : "open";
    const attempts = Math.max(0, Math.min(MAX_ATTEMPTS, Number(o.attempts) || 0));
    return { status, attempts };
  }
  if (s === "solved") return { status: "solved", attempts: 0 };
  return freshStage();
}

export function signSession(state: SessionState): string {
  const json = Buffer.from(JSON.stringify(state));
  const payload = b64url(json);
  const mac = b64url(crypto.createHmac("sha256", sessionSecret()).update(payload).digest());
  return `${payload}.${mac}`;
}

export function readSessionValue(value: string | undefined): SessionState | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = value.slice(0, dot);
  const mac = value.slice(dot + 1);
  const expected = b64url(crypto.createHmac("sha256", sessionSecret()).update(payload).digest());
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const state = JSON.parse(fromB64url(payload).toString("utf8")) as SessionState;
    if (!state || typeof state.u !== "string" || typeof state.iat !== "number") return null;
    if (Date.now() / 1000 - state.iat > MAX_AGE_SECONDS) return null;
    if (!findUser(state.u)) return null;
    return ensureProgress(state);
  } catch {
    return null;
  }
}

export function freshSession(username: string): SessionState {
  return { u: username, p: FRESH(), iat: Math.floor(Date.now() / 1000) };
}

export function ensureProgress(state: SessionState): SessionState {
  const p: MissionProgress = {
    classify: normStage(state.p?.classify),
    localize: normStage(state.p?.localize),
    neutralize: normStage(state.p?.neutralize),
  };
  return { ...state, p };
}

export function markSolved(state: SessionState, stage: Stage): SessionState {
  const cur = state.p[stage];
  const p: MissionProgress = {
    ...state.p,
    [stage]: { status: "solved", attempts: cur.attempts },
  };
  return { ...state, p };
}

// Count a failed attempt; lock the stage as "failed" once attempts run out.
// Returns the new state plus how many attempts remain.
export function recordFailedAttempt(
  state: SessionState,
  stage: Stage,
): { state: SessionState; attemptsLeft: number; locked: boolean } {
  const cur = state.p[stage];
  const attempts = Math.min(MAX_ATTEMPTS, cur.attempts + 1);
  const locked = attempts >= MAX_ATTEMPTS;
  const p: MissionProgress = {
    ...state.p,
    [stage]: { status: locked ? "failed" : "open", attempts },
  };
  return { state: { ...state, p }, attemptsLeft: MAX_ATTEMPTS - attempts, locked };
}

export { MAX_ATTEMPTS };

// ---- cookie helpers --------------------------------------------------------

export function getSession(): SessionState | null {
  return readSessionValue(cookies().get(COOKIE_NAME)?.value);
}

export function setSessionCookie(state: SessionState): void {
  cookies().set(COOKIE_NAME, signSession(state), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(): void {
  cookies().set(COOKIE_NAME, "", { path: "/", maxAge: 0 });
}

export function requireSession(): SessionState {
  const s = getSession();
  if (!s) redirect("/login");
  return s;
}
