import { NextRequest, NextResponse } from "next/server";
import { buildChallenge, neutralizeOk } from "@/lib/mission";
import { getSession, setSessionCookie, markSolved, recordFailedAttempt } from "@/lib/session.server";
import { stageFlagFor } from "@/lib/flag.server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const session = getSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Not authenticated." }, { status: 401 });
  }

  // Gate: localize must be resolved (solved OR failed).
  if (session.p.localize.status === "open") {
    return NextResponse.json({ ok: false, error: "Stage locked — resolve LOCALIZE first." }, { status: 423 });
  }

  const prog = session.p.neutralize;
  if (prog.status === "solved") {
    return NextResponse.json({ ok: false, error: "Stage already solved." }, { status: 409 });
  }
  if (prog.status === "failed") {
    return NextResponse.json({ ok: false, error: "No attempts remaining — stage locked.", status: "failed" }, { status: 423 });
  }

  let body: { command?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Malformed transmission." }, { status: 400 });
  }

  const command = String(body.command ?? "").trim();
  if (!command) {
    return NextResponse.json({ ok: false, error: "Enter the recovered STOP command." }, { status: 400 });
  }

  const ch = buildChallenge(session.u);
  if (!neutralizeOk(ch, command)) {
    const reason = "REJECTED — that is not the drone's STOP command. Recover the keystream from the known plaintext/ciphertext pair, XOR it into the target ciphertext, and read off the exact command (verb + code).";
    const { state, attemptsLeft, locked } = recordFailedAttempt(session, "neutralize");
    setSessionCookie(state);
    return NextResponse.json({
      ok: false,
      status: locked ? "failed" : "open",
      attemptsLeft,
      error: locked ? `${reason} No attempts remaining — stage locked.` : `${reason} ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left.`,
    });
  }

  setSessionCookie(markSolved(session, "neutralize"));
  return NextResponse.json({
    ok: true,
    stage: "neutralize",
    status: "solved",
    flag: stageFlagFor(session.u, "neutralize"),
    message: "STOP COMMAND ACCEPTED — UAS motors disarmed. Threat neutralized.",
  });
}
