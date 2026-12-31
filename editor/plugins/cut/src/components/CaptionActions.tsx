/**
 * What the captions' settings start with: which captions they are about (the piece picked on the timeline, the captions
 * picked, or the whole video), and making, making again, deleting and adding them there.
 */
import { Captions, FileUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { fieldStyles, Segmented } from './inspector-fields';

export type CaptionScope = 'some' | 'all';
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function CaptionActions({ some, scope, onScope, count, missing, making, onMake, onAgain, onDelete, onAdd, onFile }: {
  /** what 'some' is ("This piece"); null: nothing is picked */
  some: string | null; scope: CaptionScope; onScope: (scope: CaptionScope) => void;
  /** captions there, and lines said there that have none (null: nobody has listened yet) */
  count: number; missing: number | null; making: boolean;
  onMake: () => void; onAgain: () => void; onDelete: () => void; onAdd: () => void; onFile: () => void;
}) {
  const where = scope === 'all' ? 'the whole video' : some === 'This piece' ? 'this piece' : 'these';
  const make = !count ? `Make captions for ${where}` : missing ? `Caption the rest of ${where}` : null;
  const button = (name: string, label: string, icon: ReactNode, press: () => void, title: string, off = false) => (
    <button type="button" data-caption-do={name} title={title} disabled={off || making} onClick={press}
      className="flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-[var(--bg-field)] px-2 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--bg-hover)] disabled:pointer-events-none disabled:opacity-40">{icon}{label}</button>
  );
  return (
    <div data-caption-actions="" data-caption-apply-all={scope === 'all' ? 'on' : 'off'} className="flex flex-col gap-2 border-b border-[var(--border)] px-4 pb-3 pt-3">
      {some ? <Segmented label="Captions of" value={scope} onChange={(v) => onScope(v as CaptionScope)} options={[{ value: 'some', label: some }, { value: 'all', label: 'Whole video' }]} />
        : <p className={fieldStyles.note}>These settings are for the whole video. To caption one piece, click it on the timeline and press Captions.</p>}
      {make ? <button type="button" data-caption-do="make" disabled={making} onClick={onMake}
        className="flex h-8 items-center justify-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 text-[12px] font-semibold text-[var(--on-accent)] hover:opacity-90 disabled:pointer-events-none disabled:opacity-50"><Captions size={14} />{making ? 'Making captions' : make}</button> : null}
      <div className="flex flex-wrap gap-1.5">
        {button('add', 'Add one', <Plus size={13} />, onAdd, 'Add a caption where the playhead is, and type its words')}
        {count ? null : button('file', 'From a file', <FileUp size={13} />, onFile, 'Bring in captions you have as an SRT or WebVTT file')}
        {count ? button('again', 'Make again', <RotateCcw size={13} />, onAgain, `Make the captions of ${where} again from what is said. Undo brings back the ones there now.`) : null}
        {count ? button('delete', `Delete ${count}`, <Trash2 size={13} />, onDelete, `Delete ${many(count, 'caption')} of ${where}. Undo brings them back.`) : null}
      </div>
    </div>
  );
}
