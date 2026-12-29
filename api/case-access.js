import { json } from "../lib/share-auth.js";
import { readCaseAccess } from "../lib/case-access.js";

export async function GET(request) {
  const access = await readCaseAccess(request);
  const body = { access: Boolean(access.ok) };
  if (access.ok && access.label) body.share_link_label = access.label;
  return json(body);
}
