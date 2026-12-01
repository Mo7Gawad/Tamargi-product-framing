/* POST /api/feedback-delete — founder permanently deletes comments (e.g. duplicates): { ids: [...] } (max 50).
   Header x-admin-key required. Removes feedback/<stamp>-<id>.json and feedback-status/<id>.json from Blob. */
import { del, list } from "@vercel/blob";
import { createDeleteHandler } from "./_lib/feedback-core.js";

const handle = createDeleteHandler({ list, del });

export default { fetch: handle };
