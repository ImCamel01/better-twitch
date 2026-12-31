// The one bar along the top of the window. The app's own controls sit on the left; a page puts its title and buttons
// in the rest of it with <InBar>. <InRail> does the same for the sidebar, under the tool's own links.
import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, PanelLeft, Settings as Gear } from 'lucide-react';
import { useApp, useEvent } from './lib.jsx';
import { SpaceSwitch } from './spaces.jsx';

// `bare`: this page has no sidebar, so Settings moves up here. `tight`: only the open tool keeps its name.
export function TitleBar({ wide, setWide, back, bare, tight }) {
  const { settings, go, route } = useApp(), [full, setFull] = useState(false), z = settings.textSize || 1;
  useEvent('fullscreen', setFull);
  const say = wide ? 'Hide or shrink the sidebar' : 'Show the full sidebar';
  return (
    <header className={`titlebar ${tight ? 'tight-bar' : ''}`} style={{ paddingLeft: window.app.platform === 'darwin' && !full ? Math.round(88 / z) : 10 }}>
      {!bare && <button className="icon" onClick={() => setWide(!wide)} aria-label={say} title={say}><PanelLeft size={17} /></button>}
      <SpaceSwitch />
      {back && <><i className="rule" /><button className="back" onClick={back}><ArrowLeft size={15} />Back</button></>}
      <div id="bar-page" />
      {bare && <button className="icon" data-tour="nav-settings" aria-current={route.view === 'settings' ? 'page' : undefined} onClick={() => go({ view: 'settings' })} aria-label="Settings" title="Settings"><Gear size={17} /></button>}
    </header>
  );
}

function Into({ id, children }) {
  const [slot, setSlot] = useState(null);
  // The sidebar can come and go while the page stays, so look again after every change.
  useLayoutEffect(() => { const now = document.getElementById(id); if (now !== slot) setSlot(now); });
  return slot && createPortal(children, slot);
}
export const InBar = ({ children }) => <Into id="bar-page">{children}</Into>;
export const InRail = ({ children }) => <Into id="rail-page">{children}</Into>;
