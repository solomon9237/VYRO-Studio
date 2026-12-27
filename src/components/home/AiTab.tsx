import { ToolRow } from './ToolTile.tsx';
import { ALL_TOOLS, SMART_TOOLS, toolOf } from './tools.ts';

export function AiTab() {
  return (
    <div className="space-y-7">
      <h1 className="text-2xl font-medium">AI Lab</h1>
      <section>
        <h2 className="font-medium">Smart tools</h2>
        <p className="mt-1 mb-2 text-sm text-dim">These work by themselves on your own device, so they are free and private. Auto captions uses a speech model. The others go by sound and colour.</p>
        <div className="-mx-3">{SMART_TOOLS.map((id) => <ToolRow key={id} id={id} />)}</div>
      </section>
      <section>
        <h2 className="font-medium">Not available yet</h2>
        <p className="mt-1 mb-2 text-sm text-dim">Tap one to see what it needs and what you can use today.</p>
        <div className="-mx-3">{ALL_TOOLS.filter((id) => toolOf(id).soon).map((id) => <ToolRow key={id} id={id} />)}</div>
      </section>
    </div>
  );
}
