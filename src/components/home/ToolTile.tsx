import type { ReactNode } from 'react';
import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import { FilePicker } from '../panels/ImportButton.tsx';
import { ALL_TOOLS, toolOf } from './tools.ts';
import type { Tool, ToolId } from './tools.ts';
import { useRunner } from './useRunner.ts';

/** Whatever a tool needs first: files, a sheet, or an explanation. */
function Action({ id, tool, label, className, children }: { id: ToolId; tool: Tool; label: string; className: string; children: ReactNode }) {
  const run = useRunner();
  const busy = useStore(ui, (state) => state.starting);
  if (tool.files) {
    const { accept, multiple, use } = tool.files;
    return <FilePicker accept={accept} multiple={multiple} label={label} onFiles={(files) => { ui.set({ homeSheet: null }); run(() => use(files)); }} className={`relative ${className}`}>{children}</FilePicker>;
  }
  return (
    <button type="button" disabled={busy} aria-label={tool.soon ? `${label}, not available yet` : label} onClick={() => (tool.soon ? ui.set({ homeSheet: 'soon', soonTool: id }) : tool.open?.())} className={className}>
      {children}
    </button>
  );
}

export function ToolTile({ id }: { id: ToolId }) {
  const tool = toolOf(id);
  const { icon: Icon, soon } = tool;
  const label = id === 'all' ? `All tools (${ALL_TOOLS.length})` : tool.label;
  return (
    <Action id={id} tool={tool} label={label} className="flex min-h-26 flex-col items-center gap-3 rounded-xl px-1 py-4 text-center text-sm leading-tight transition-colors hover:bg-raised active:bg-raised">
      <span className="relative">
        <Icon size={27} strokeWidth={1.75} aria-hidden className={soon ? 'text-dim/70' : ''} />
        {soon && <span className="absolute -top-2 left-full -ml-2 whitespace-nowrap rounded-full bg-hover px-1.5 py-0.5 text-[10px] leading-none text-gold">Not yet</span>}
      </span>
      <span className={soon ? 'text-dim' : ''}>{label}</span>
    </Action>
  );
}

export function ToolRow({ id }: { id: ToolId }) {
  const tool = toolOf(id);
  const { icon: Icon, label, about, soon } = tool;
  return (
    <Action id={id} tool={tool} label={label} className="flex min-h-15 w-full items-center gap-3.5 rounded-lg px-3 py-2 text-left hover:bg-raised active:bg-raised">
      <Icon size={22} strokeWidth={1.75} aria-hidden className={`shrink-0 ${soon ? 'text-dim/70' : 'text-gold'}`} />
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-medium ${soon ? 'text-dim' : ''}`}>{label}</span>
        <span className="block text-sm text-dim">{about}</span>
      </span>
      {soon && <span className="rounded-full bg-hover px-2 py-1 text-xs text-gold">Not yet</span>}
    </Action>
  );
}
