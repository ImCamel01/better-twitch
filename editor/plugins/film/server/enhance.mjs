// @ts-check
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { enhanceEstimate, enhanceWay } from 'openfilm/kernel/enhance';
import { fileOf } from 'openfilm/kernel/media-links';
import { enhancePreview, gradeRange, stopEnhancing } from 'openfilm/kernel/seekable';

/** The one preview being made of each project: another asked for ends it, as does a window that no longer asks. @type {Map<string, { token: string, controller: AbortController, status: Record<string, unknown>, timer?: NodeJS.Timeout }>} */
const previews = new Map();
/** How long a preview waits to be asked about. */
const ASKED_MS = 20_000;
const end = (/** @type {string} */ root) => { const job = previews.get(root); if (job) { clearTimeout(job.timer); job.controller.abort(); previews.delete(root); } };
export function stopEnhancePreviews() { for (const root of [...previews.keys()]) end(root); }

/**
 * AI enhance as the editor asks of it: `estimate` (how long a clip's part takes each way here, or why it can't be),
 * `preview` (a few seconds before and after, then `status` and `cancel` by its token) and `stop` (a clip's copy no longer
 * wanted, unless it is the way `but`). The copy itself is asked for by the clip's style (SPEC.md --of-enhance).
 * @param {string} root @param {any} request
 */
export async function enhanceRequest(root, request) {
  const { action, token, src, from, to } = request ?? {};
  if (action === 'status' || action === 'cancel') {
    const job = previews.get(root);
    if (!job || job.token !== token) throw new Error('The preview has ended.');
    if (action === 'cancel') { end(root); return {}; }
    clearTimeout(job.timer);
    job.timer = setTimeout(() => { if (previews.get(root) === job) end(root); }, ASKED_MS);
    job.timer.unref();
    return job.status;
  }
  if (typeof src !== 'string') throw new Error('Select a local video file.');
  const file = fileOf(root, 'film.html', src.split('/').map(encodeURIComponent).join('/'));
  if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error('Select a local video file.');
  if (action === 'stop') { stopEnhancing(root, file, enhanceWay(request.but) ?? undefined, Number.isFinite(request.at) ? request.at : undefined); return {}; }
  if (!(Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to > from)) throw new Error('Select a part of the video.');
  if (action === 'estimate') return enhanceEstimate(file, gradeRange([from, to]));
  const way = enhanceWay(request.way);
  if (action !== 'preview' || !way || to - from > 10) throw new Error('Unknown enhance action.');
  end(root);
  const controller = new AbortController(), id = randomUUID();
  /** @type {Record<string, unknown>} */
  const status = { token: id, running: true, progress: 0 };
  previews.set(root, { token: id, controller, status });
  void enhancePreview(file, root, { from, to }, way, controller.signal, (v) => { status.progress = v; })
    .then((key) => Object.assign(status, { running: false, key }), (error) => Object.assign(status, { running: false, error: error.message }));
  return enhanceRequest(root, { action: 'status', token: id });
}
