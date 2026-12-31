/**
 * Settings, opened from the app menu at the top left: on the left a search, the account and the other sections. On the right,
 * Account (setup, or usage and billing once signed in), General (the theme and language), Agents (in an app with a chat: the agents
 * it can use), Services (which model makes each kind of media, and the services connected for it), MCP (how an agent outside Harvest works
 * in it) and Developer; the search finds a section by any phrase on it. At the
 * foot of the nav, links to Harvest's code and website.
 */
import React from 'react';
import { Bot, Boxes, ChevronLeft, CircleUserRound, Settings2, SquareTerminal } from 'lucide-react';
import { LANGUAGES, phrasesUnder, useLanguage, useLanguageChoice, useT, type LanguageChoice } from '@/i18n';
import { studioHost, type HostDeveloper } from '@/lib/host';

import { AgentsSection } from './AgentsSection';
import { DiagnosticsGroup } from './DiagnosticsGroup';
import { ModelsSection } from './ModelsSection';
import { McpMark } from '../McpMark';
import { OutsideSection } from './OutsideSection';
import type { StorePage } from './LocalModels';
import { SettingsSelect } from './SettingsSelect';
import { SettingsGroup, SettingsItem, SettingsPage, SettingsSwitch } from './ui';
import { useThemeMode } from './theme';
import { ThemePicker } from './ThemePicker';
import { AccountGroup, useSignedIn } from './AccountGroup';
import { StorageAreaPage, StorageGroup, StorageEntry, type StorageArea } from './StorageGroup';
import { LargeDialog, LargeDialogGroup, LargeDialogPage, LargeDialogPlace, LargeDialogSearch } from '../LargeDialog';

/**
 * A page of Settings: Harvest's own only. A plugin's settings, its keyboard shortcuts among them, are its own, opened
 * from its toolbar at the top bar's right (components/settings/PluginSettings), never mixed in here.
 */
export type SettingsSection = 'account' | 'general' | 'agents' | 'models' | 'outside' | 'developer';
/** A section, General's Storage page, or the local model store under Services. */
export type SettingsPlace = SettingsSection | 'storage' | 'local';
type OwnSection = SettingsSection;

/* The host can give Studio its agents after this module loads. */
const ownNav = (): OwnSection[] => ['models', 'general', 'developer'];

const SECTION_ICON: Record<OwnSection, React.ReactNode> = {
  account: <CircleUserRound size={18} strokeWidth={1.65} />,
  general: <Settings2 size={18} strokeWidth={1.65} />,
  agents: <Bot size={18} strokeWidth={1.65} />,
  models: <Boxes size={18} strokeWidth={1.65} />,
  outside: <McpMark size={18} strokeWidth={1.65} />,
  developer: <SquareTerminal size={18} strokeWidth={1.65} />,
};

/** Search only the groups offered by this host, which can be installed after this module loads. */
const SECTION_WORDS: Record<OwnSection, string | string[]> = {
  account: ['settings.account', 'settings.usage'],
  get general() {
    return ['settings.appearance', 'settings.storage',
      ...(studioHost?.notifications ? ['settings.notifications'] : [])];
  },
  agents: 'settings.agents',
  models: ['settings.models', 'settings.providers', 'settings.local'],
  outside: 'settings.outside',
  developer: ['settings.developer', 'settings.report'],
};

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  /** Where it opens (Account when not given). */
  section?: SettingsPlace;
}

/** Mount the requested page on the first paint. A closed dialog keeps no previous search or account page. */
export function SettingsModal({ open, onClose, section = 'account' }: SettingsModalProps) {
  return open ? <OpenSettings key={section} section={section} onClose={onClose} /> : null;
}

function OpenSettings({ onClose, section: opening }: { onClose: () => void; section: SettingsPlace }) {
  const t = useT();
  const language = useLanguage();
  const [section, setSectionNow] = React.useState<SettingsSection>(
    opening === 'storage' ? 'general' : opening === 'local' ? 'models' : opening,
  );
  /* a page under General (Storage), opened from its row; any other section shown leaves it */
  const [sub, setSubNow] = React.useState<'storage' | null>(opening === 'storage' ? 'storage' : null);
  /* under Storage, one of its areas' pages (its projects, the cache…) */
  const [area, setArea] = React.useState<StorageArea | null>(null);
  const setSub = (to: 'storage' | null) => { setSubNow(to); setArea(null); };
  const setSection = (id: SettingsSection) => { setSectionNow(id); setSub(null); };
  const [query, setQuery] = React.useState('');
  const search = React.useRef<HTMLInputElement>(null);
  const signedIn = useSignedIn();

  const nameOf = (id: SettingsSection) => t(`settings.sections.${id}`);

  /* Keep searches for agents and services pointed at their own sections, even with shortcuts on Account. */
  const words = React.useMemo(() => Object.fromEntries((Object.keys(SECTION_WORDS) as OwnSection[]).map((id) => {
    const groups = id === 'account' && !signedIn
      ? ['settings.signedOut.title', 'settings.signedOut.account', 'settings.account.group', 'settings.account.signIn', 'settings.account.local']
      : [SECTION_WORDS[id]].flat();
    return [id, [t(`settings.sections.${id}`), ...groups.flatMap((under) => phrasesUnder(under, language))].join('\n').toLowerCase()];
  })) as Record<SettingsSection, string>, [t, language, signedIn, studioHost?.notifications]);
  const needle = query.trim().toLowerCase();
  const found = ownNav().filter((id) => !needle || words[id].includes(needle));
  const showing: SettingsSection | null = found.includes(section) ? section : found[0] ?? null;
  const [store, setStore] = React.useState<StorePage | null>(opening === 'local' ? { model: null } : null);
  const back = () => {
    if (!store) return false;
    setStore(store.model ? { model: null } : null);
    return true;
  };

  return (
    <LargeDialog labelledBy="settings-title" label={t('settings.title')} closeLabel={t('settings.done')} onClose={onClose} onEscape={back} focusFirst={search} compact
      side={store ? null : (
        <>
          <LargeDialogSearch ref={search} value={query} onChange={setQuery} placeholder={t('settings.search')} />
          <LargeDialogGroup>
            {found.map((id) => (
              <LargeDialogPlace key={id} active={showing === id} onClick={() => setSection(id)} icon={SECTION_ICON[id]}>
                {nameOf(id)}
              </LargeDialogPlace>
            ))}
          </LargeDialogGroup>
          {found.length === 0 ? <p className="px-2.5 pt-4 text-[13px] text-[var(--text-faint)]">{t('settings.noResults')}</p> : null}
        </>
      )}>
      {showing === 'models' ? <ModelsSection store={store} onStore={setStore} onBack={back} /> : (
        <LargeDialogPage pageKey={`${showing ?? 'none'}${showing === 'general' && sub ? `/${sub}${area ? `/${area}` : ''}` : ''}`} titleId="settings-title"
          title={showing === 'general' && sub ? (
            /* a page under General: the way back (to Storage from one of its areas, else to General), then the pages above it, then its own name */
            <span className="flex min-w-0 items-center">
              <button type="button" onClick={() => (area ? setArea(null) : setSub(null))} data-settings-back=""
                className="-ml-2 flex items-center gap-0.5 rounded-[8px] py-1 pl-1 pr-1.5 font-medium text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text)]">
                <ChevronLeft size={18} aria-hidden />{t(area ? 'settings.storage.group' : 'settings.sections.general')}
              </button>
              <span className="mr-1.5 font-normal text-[var(--text-faint)]">/</span>
              {area ? t(`settings.storage.area.${area}`) : t('settings.storage.group')}
            </span>
          ) : showing ? nameOf(showing) : undefined}
          untitled={showing === 'account'}>
          {showing === 'account' && <AccountGroup onClose={onClose} onOpen={(id) => { setQuery(''); setSection(id); }} />}
          {showing === 'general' && (sub === 'storage'
            ? (area ? <StorageAreaPage area={area} /> : <StorageGroup titled={false} onArea={setArea} />)
            : <GeneralSection onStorage={() => setSub('storage')} />)}
          {showing === 'agents' && <AgentsSection />}
          {showing === 'outside' && <OutsideSection />}
          {showing === 'developer' && <DeveloperSection />}
        </LargeDialogPage>
      )}
    </LargeDialog>
  );
}

function GeneralSection({ onStorage }: { onStorage: () => void }) {
  const t = useT();
  const [mode, setMode] = useThemeMode();
  const [language, setLanguage] = useLanguageChoice();

  return (
    <SettingsPage>
      <SettingsGroup title={t('settings.appearance.group')}>
        <SettingsItem
          title={t('settings.appearance.theme')}
          control={<ThemePicker value={mode} onChange={setMode} />}
        />
        <SettingsItem
          title={t('settings.appearance.language')}
          control={(
            /* each language named in itself, so a person who cannot read the one shown still finds theirs */
            <SettingsSelect<LanguageChoice>
              label={t('settings.appearance.language')}
              value={language}
              onChange={setLanguage}
              options={[
                { value: 'system', label: t('settings.appearance.languageSystem') },
                ...LANGUAGES.map((l) => ({ value: l.code, label: l.name })),
              ]}
            />
          )}
        />
      </SettingsGroup>
      {/* what Harvest takes on this computer, and where its projects live: one row, its page a click away */}
      <SettingsGroup title={t('settings.storage.group')}>
        <StorageEntry onOpen={onStorage} />
      </SettingsGroup>
      {studioHost?.tray ? <WindowGroup /> : null}
      {studioHost?.notifications ? <NotificationsGroup /> : null}
      {/* the version and its updates are in Harvest's own Settings, around the editor */}
    </SettingsPage>
  );
}

/** In the app on Windows: whether × puts the window at the taskbar's right end (src/tray.mjs), on until turned off. */
function WindowGroup() {
  const t = useT();
  const tray = studioHost?.tray;
  const [on, setOn] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (!tray) return undefined;
    void tray.get().then(setOn);
    return tray.onChange(setOn);
  }, [tray]);
  return (
    <SettingsGroup title={t('settings.window.group')}>
      <SettingsItem
        title={t('settings.window.tray')}
        description={t('settings.window.trayHint')}
        control={on === null ? null : <SettingsSwitch checked={on} label={t('settings.window.tray')} onChange={(next) => { setOn(next); void tray?.set(next); }} />}
      />
    </SettingsGroup>
  );
}

/** In the app: the system's notification of a chat's turn done, stopped or waiting, while its window is not in front. */
function NotificationsGroup() {
  const t = useT();
  const notifications = studioHost?.notifications;
  const exports = studioHost?.exportNotifications;
  const [on, setOn] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (!notifications) return undefined;
    void notifications.get().then(setOn);
    return notifications.onChange(setOn);
  }, [notifications]);
  const [exportOn, setExportOn] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (!exports) return undefined;
    void exports.get().then(setExportOn);
    return exports.onChange(setExportOn);
  }, [exports]);
  return (
    <SettingsGroup title={t('settings.notifications.group')}>
      <SettingsItem
        title={t('settings.notifications.turns')}
        description={t('settings.notifications.turnsHint')}
        /* drawn once the app has said whether they are on: no switch slid on each time the page opens */
        control={on === null ? null : <SettingsSwitch checked={on} label={t('settings.notifications.turns')} onChange={(next) => { setOn(next); void notifications?.set(next); }} />}
      />
      {exports && <SettingsItem title={t('settings.notifications.exports')} description={t('settings.notifications.exportsHint')}
        control={exportOn === null ? null : <SettingsSwitch checked={exportOn} label={t('settings.notifications.exports')} onChange={(next) => { setExportOn(next); void exports.set(next); }} />} />}
    </SettingsGroup>
  );
}

/**
 * Diagnostics (DiagnosticsGroup), for when something does not work; in the app, what its chat shows of each turn:
 * what it changed in the files, and its full log (lib/host.ts `developer`). A plugin's own (the film's playback
 * stats) are on its page.
 */
function DeveloperSection() {
  const t = useT();
  const developer = studioHost?.developer;
  const [prefs, setPrefs] = React.useState<HostDeveloper | null>(null);
  React.useEffect(() => {
    if (!developer) return undefined;
    void developer.get().then(setPrefs);
    return developer.onChange(setPrefs);
  }, [developer]);
  const change = (next: Partial<HostDeveloper>) => {
    setPrefs((was) => (was ? { ...was, ...next } : was));
    void developer?.set(next);
  };
  return (
    <SettingsPage note={t('settings.developer.intro')}>
      <DiagnosticsGroup />
      {developer ? (
        <SettingsGroup title={t('settings.developer.group')} footnote={t('settings.developer.where')}>
          {/* drawn once the app has said whether each is on: drawn off first, a switch slid on each time the page opened */}
          <SettingsItem
            title={t('settings.developer.changes')}
            description={t('settings.developer.changesHint')}
            control={prefs ? <SettingsSwitch checked={prefs.changes} label={t('settings.developer.changes')} onChange={(on) => change({ changes: on })} /> : null}
          />
          <SettingsItem
            title={t('settings.developer.logs')}
            description={t('settings.developer.logsHint')}
            control={prefs ? <SettingsSwitch checked={prefs.logs} label={t('settings.developer.logs')} onChange={(on) => change({ logs: on })} /> : null}
          />
        </SettingsGroup>
      ) : null}
    </SettingsPage>
  );
}
