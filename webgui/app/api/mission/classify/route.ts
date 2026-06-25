import { NextRequest, NextResponse } from "next/server";
import { buildChallenge, classifyOk, revealDeck } from "@/lib/mission";
import { getSession, setSessionCookie, markSolved, recordFailedAttempt } from "@/lib/session.server";
import { stageFlagFor } from "@/lib/flag.server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const session = getSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Not authenticated." }, { status: 401 });
  }

  const prog = session.p.classify;
  if (prog.status === "solved") {
    return NextResponse.json({ ok: false, error: "Stage already solved." }, { status: 409 });
  }
  if (prog.status === "failed") {
    return NextResponse.json({ ok: false, error: "No attempts remaining — stage locked.", status: "failed" }, { status: 423 });
  }

  let body: { slotId?: string; name?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Malformed transmission." }, { status: 400 });
  }

  const slotId = String(body.slotId ?? "").trim();
  const name = String(body.name ?? "").trim();
  if (!slotId) {
    return NextResponse.json({ ok: false, error: "Select the intercept that is the UAS command link." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ ok: false, error: "Name the signal you selected." }, { status: 400 });
  }

  const ch = buildChallenge(session.u);

  if (!classifyOk(ch, slotId, name)) {
    // Distinguish the two failure modes without giving away the answer.
    const isCulpritSlot = slotId.toUpperCase() === ch.culprit_slot_id;
    const reason = isCulpritSlot
      ? "RIGHT INTERCEPT, WRONG NAME — that recording IS the UAS datalink, but that is not its name. Identify the signal precisely."
      : "NEGATIVE — that intercept can't be the command link. The drone link must be an AVIATION system AND a two-way addressed datalink. Re-classify every recording.";
    const { state, attemptsLeft, locked } = recordFailedAttempt(session, "classify");
    setSessionCookie(state);
    return NextResponse.json({
      ok: false,
      status: locked ? "failed" : "open",
      attemptsLeft,
      error: locked ? `${reason} No attempts remaining — stage locked.` : `${reason} ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left.`,
    });
  }

  setSessionCookie(markSolved(session, "classify"));
  return NextResponse.json({
    ok: true,
    stage: "classify",
    status: "solved",
    flag: stageFlagFor(session.u, "classify"),
    message:
      "Correct — the command link is ACARS (Aircraft Communications Addressing and Reporting System): the only intercept that is both an aviation system and a two-way addressed datalink. Stage 2 — LOCALIZE — unlocked.",
    reveal: revealDeck(ch), // full truth table, now safe to show
  });
}
