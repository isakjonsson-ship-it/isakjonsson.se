import { clearAdminCookie, json } from "../../lib/share-auth.js";

export async function POST() {
  return json({ ok: true }, 200, [clearAdminCookie()]);
}
