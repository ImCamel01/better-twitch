// Says where a saved file is, as folders you can read, and shows it in Finder or Explorer when clicked.
import { FolderOpen } from 'lucide-react';
import { call, useApp } from './lib.jsx';
import './place.css';

export function Place({ file }) {
  const { settings, toast } = useApp();
  if (!file) return null;
  const parts = (s) => s.split(/[\\/]/).filter(Boolean);
  const root = parts(settings.clipsDir), all = parts(file).slice(0, -1);
  const inside = root.every((p, i) => p === all[i]);
  const show = inside ? all.slice(root.length - 1) : all.slice(-3);
  return <button className="place" title={`Show in folder\n${file}`} onClick={() => call('revealFile', file).catch((e) => toast({ text: e.message, bad: true }))}><FolderOpen size={14} /><span>{show.map((p, i) => <bdi key={i}>{p}</bdi>)}</span></button>;
}
