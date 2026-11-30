/* POST /api/feedback-status — founder sets a comment's status: { id, status, note? } or { items: [...] } (max 200).
   Header x-admin-key required. Stored as feedback-status/<id>.json (private Blob), merged into /api/feedback-export. */
import { put } from "@vercel/blob";
import { createStatusHandler } from "./_lib/feedback-core.js";

const handle = createStatusHandler({ put });

export default { fetch: handle };
