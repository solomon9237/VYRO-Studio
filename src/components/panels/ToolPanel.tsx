import { useStore } from '../../store/createStore.ts';
import { ui } from '../../store/ui.ts';
import { CATEGORIES } from './categories.ts';
import { MediaPanel } from './MediaPanel.tsx';
import { TextPanel } from './TextPanel.tsx';

export function ToolPanel({ showTitle = false }: { showTitle?: boolean }) {
  const panel = useStore(ui, (state) => state.panel);
  const category = CATEGORIES.find((item) => item.id === panel);
  if (!category) return null;
  const { upcoming } = category;
  return (
    <div className="p-4">
      {showTitle && <h2 className="mb-3 font-medium">{category.label}</h2>}
      {upcoming ? (
        <div className="space-y-2 text-sm leading-relaxed text-dim">
          <p className="font-medium text-ink">Not built yet: {upcoming.phase}</p>
          <p>{upcoming.summary}</p>
        </div>
      ) : (
        panel === 'text' ? <TextPanel /> : <MediaPanel key={panel} audioOnly={panel === 'audio'} />
      )}
    </div>
  );
}
