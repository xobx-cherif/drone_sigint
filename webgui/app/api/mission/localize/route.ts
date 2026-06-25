import { NextRequest, NextResponse } from "next/server";
import { buildChallenge, localizeOk, LOCALIZE_TOL_M } from "@/lib/mission";
import { getSession, setSessionCookie, markSolved, recordFailedAttempt } from "@/lib/session.server";
import { stageFlagFor } from "@/lib/flag.server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const session = getSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Not authenticated." }, { status: 401 });
  }

  // Gate: classify must be resolved (solved OR failed) — the mission moves on.
  if (session.p.classify.status === "open") {
    return NextResponse.json({ ok: false, error: "Stage locked — resolve CLASSIFY first." }, { status: 423 });
  }

  const prog = session.p.localize;
  if (prog.status === "solved") {
    return NextResponse.json({ ok: false, error: "Stage already solved." }, { status: 409 });
  }
  if (prog.status === "failed") {
    return NextResponse.json({ ok: false, error: "No attempts remaining — stage locked.", status: "failed" }, { status: 423 });
  }

  let body: { x?: unknown; y?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Malformed transmission." }, { status: 400 });
  }

  const x = Number(body.x);
  const y = Number(body.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return NextResponse.json({ ok: false, error: "Enter a numeric east/north fix (metres)." }, { status: 400 });
  }

  const ch = buildChallenge(session.u);
  const { ok, err } = localizeOk(ch, x, y);
  if (!ok) {
    const reason = `MISS — fix is ${Math.round(err)} m off (need ≤ ${LOCALIZE_TOL_M} m). Recompute the TDOA hyperbolae.`;
    const { state, attemptsLeft, locked } = recordFailedAttempt(session, "localize");
    setSessionCookie(state);
    return NextResponse.json({
      ok: false,
      err: Math.round(err),
      status: locked ? "failed" : "open",
      attemptsLeft,
      error: locked ? `${reason} No attempts remaining — stage locked.` : `${reason} ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left.`,
    });
  }

  setSessionCookie(markSolved(session, "localize"));
  return NextResponse.json({
    ok: true,
    stage: "localize",
    status: "solved",
    err: Math.round(err),
    flag: stageFlagFor(session.u, "localize"),
    message: `FIX CONFIRMED (${Math.round(err)} m error). Drone pinned. Stage 3 — NEUTRALIZE — unlocked.`,
  });
}
