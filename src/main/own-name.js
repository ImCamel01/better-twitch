// The editor is built on OpenFilm (see THIRD_PARTY_NOTICES.md), and the app has one name everywhere a person reads: Harvest.
// Names of files, folders and addresses stay as they are.
const ownName = (text) => String(text).replace(/(?<![\w./\\@-])openfilm(?![\w/\\-]|\.\w)/gi, 'Harvest');
// Its makers' own pages, which nothing in the app leads to.
const theirs = (url) => { try { const u = new URL(url); return /(^|\.)openfilm\.dev$/i.test(u.hostname) || (/^(www\.)?github\.com$/i.test(u.hostname) && /^\/openfilm(\/|$)/i.test(u.pathname)) || /(^|\.)discord\.(gg|com)$/i.test(u.hostname); } catch { return false; } };

module.exports = { ownName, theirs };
