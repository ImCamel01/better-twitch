// Interface calls for the clip library.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const cutter = require('./cutter');
const { clean } = require('./names');
const { fileFor, factsOf, renamed } = require('./saves');
const { isOwn, goneText } = require('./library-query');

// gone: a file of the person's own that isn't where it was.
const look = (c) => (isOwn(c) && !fs.existsSync(c.file) ? { ...c, gone: goneText(c) } : c);

const libraryApi = (core) => ({
    clipList: (f) => core.library.list(f).map(look),
    clipGet: (id) => look(core.library.get(id)),
    facets: () => core.library.facets(),
    clipUpdate: async (ids, patch) => {
      if (patch.title !== undefined && ids.length === 1) {
        patch.title = clean(patch.title, 100);
        const c = core.library.get(ids[0]);
        if (!patch.title || !c) delete patch.title;
        // The person's own files keep their names; only the title in the library changes.
        else if (isOwn(c)) delete patch.file;
        else if (patch.title !== c.title && fs.existsSync(c.file)) {
          // The file on disk follows the clip's name.
          const to = renamed(core, c, patch.title);
          await fsp.rename(c.file, to);
          patch.file = to;
        }
      } else { delete patch.title; delete patch.file; }
      core.library.update(ids, patch);
      core.send('library', {});
    },
    // Undo: [{ id, status?, rating? }]
    clipRestore: (rows) => { core.library.restore(rows.map(({ id, status, rating }) => ({ id, ...(status !== undefined && { status }), ...(rating !== undefined && { rating }) }))); core.send('library', {}); },
    streams: () => core.library.streams(),
    clipTag: (ids, tag, on) => { core.library.tag(ids, tag, on); core.send('library', {}); },
    collectionCreate: (name) => { const id = core.library.createCollection(name); core.send('library', {}); return id; },
    collectionDelete: (id) => { core.library.deleteCollection(id); core.send('library', {}); },
    collect: (ids, cid, on) => { core.library.collect(ids, cid, on); core.send('library', {}); },
    clipDelete: async (ids) => {
      try { for (const id of ids) {
        const c = core.library.get(id);
        if (!c) continue;
        // Finished vertical videos stay; they have their own page and their own delete.
        await core.api.verticals();
        // The person's own files stay where they are. Only the entry goes.
        if (!isOwn(c) && fs.existsSync(c.file)) await core.trash(c.file);
        for (const s of ['', '-strip']) await fsp.rm(path.join(core.thumbDir, `${id}${s}.jpg`), { force: true });
        core.library.remove(id);
      } } finally { core.send('library', {}); }
    },
    // Makes a tighter copy as its own clip; the original stays.
    clipTrim: async (id, start, end) => {
      const c = core.library.get(id);
      if (!(end - start >= 0.3)) throw new Error('That clip is too short.');
      if (look(c).gone) throw new Error(goneText(c));
      const title = `${c.title} trimmed`;
      const file = await fileFor(core, 'clip', { ...factsOf(c), title });
      await cutter.trim(c.file, start, end, file);
      const chat = c.chat.map((m) => ({ ...m, t: m.t - start })).filter((m) => m.t >= 0 && m.t <= end - start + 8);
      const source = isOwn(c) ? 'edit' : c.source; // the trimmed copy is the app's file, not theirs
      const { login, channel, stream_key, stream_title, stream_at, game, source_ref, heat, rating, status, tags, hook, clipper, clipped_by } = c;
      return core.finishClip(file, { title, login, channel, stream_key, stream_title, stream_at, game, source, source_ref, heat, rating, status: status === 'posted' ? 'ready' : status, tags, hook, clipper, clipped_by,
        start_ms: Math.round((c.start_ms || 0) + start * 1000), chat: JSON.stringify(chat), chat_text: chat.map((m) => m.text).join(' ') });
    },
});

module.exports = { libraryApi };
