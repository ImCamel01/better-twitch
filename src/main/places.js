// Where the app keeps its things. It was called Better Twitch before 0.19: whoever used it then keeps the same folders, since
// the library, projects and CapCut drafts know their files by full path. New installs get folders called Harvest.
const fs = require('fs');
const path = require('path');

const NAME = 'Harvest', BEFORE = 'Better Twitch';
const has = (...p) => fs.existsSync(path.join(...p));
const used = (dir) => has(dir, 'library.db') || has(dir, 'settings.json');

// The settings, library and sign-ins, below the system's folder for app data.
const dataIn = (dir) => path.join(dir, used(path.join(dir, BEFORE)) && !used(path.join(dir, NAME)) ? BEFORE : NAME);
// The folder for videos below `dir`: the one that's there, else a new one.
const videosIn = (dir) => path.join(dir, has(dir, BEFORE) && !has(dir, NAME) ? BEFORE : NAME);
const isRoot = (name) => [NAME, BEFORE].some((n) => n.toLowerCase() === String(name).toLowerCase());

module.exports = { NAME, BEFORE, dataIn, videosIn, isRoot };
