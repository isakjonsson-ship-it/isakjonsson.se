import { json } from "../lib/share-auth.js";
import { readCaseAccess } from "../lib/case-access.js";

export async function GET(request) {
  const access = await readCaseAccess(request);
  return json({ access: Boolean(access.ok) });
}
