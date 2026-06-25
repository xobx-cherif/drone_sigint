import { requireSession } from "@/lib/session.server";
import { buildChallenge, toMissionView } from "@/lib/mission";
import Console from "@/components/Console";

export const dynamic = "force-dynamic";

export default function Page() {
  const session = requireSession();
  const ch = buildChallenge(session.u);
  const view = toMissionView(ch); // client-safe: NO answers (no key/position/flag)

  return <Console username={session.u} view={view} progress={session.p} />;
}
