import { memo } from 'react';
import type { WsDef } from './layout';
import { PANE_BODIES } from './panes';

export interface PaneLabel {
  title: string;
  meta: string;
}

interface WorkspaceProps {
  def: WsDef;
  index: number;
  active: boolean;
  enter: 'enter-r' | 'enter-l' | null;
  /** Grid-area per pane id (swaps); falls back to the pane id. */
  areas: Record<string, string>;
  focusId: string;
  zoomId: string | null;
  labels: Record<string, PaneLabel>;
  onZoomToggle: (paneId: string) => void;
}

const Body = memo(function Body({ id }: { id: string }) {
  const Comp = PANE_BODIES[id];
  return Comp ? <Comp /> : null;
});

export const Workspace = memo(function Workspace({
  def,
  index,
  active,
  enter,
  areas,
  focusId,
  zoomId,
  labels,
  onZoomToggle,
}: WorkspaceProps) {
  return (
    <div
      className={`ws${active ? ' on' : ''}${zoomId ? ' zoomed' : ''}${enter ? ` ${enter}` : ''}`}
      data-ws={index}
      style={{
        gridTemplateColumns: def.cols,
        gridTemplateRows: def.rows,
        gridTemplateAreas: def.areas.map((r) => `"${r}"`).join(' '),
      }}
    >
      {def.panes.map((p) => {
        const label = labels[p.id] ?? { title: p.title, meta: p.meta };
        return (
          <section
            key={p.id}
            className={`pane${p.scroll ? ' scroll' : ''}${p.bare ? ' bare' : ''}${focusId === p.id ? ' focus' : ''}${zoomId === p.id ? ' zoomed' : ''}`}
            data-id={p.id}
            data-ws={index}
            data-min={p.min.join(',')}
            style={{ gridArea: areas[p.id] ?? p.id }}
          >
            <header className="tb" onDoubleClick={() => onZoomToggle(p.id)}>
              <span className="tn">[ {label.title} ]</span>
              <span className="tm">{label.meta}</span>
              <button
                type="button"
                tabIndex={-1}
                className="zb"
                title="zoom (enter)"
                aria-label={`Zoom ${label.title}`}
                onClick={() => onZoomToggle(p.id)}
              >
                ⤢
              </button>
            </header>
            <div className={`body${p.native ? ' native' : ''}`}>
              <Body id={`${def.key}:${p.id}`} />
            </div>
          </section>
        );
      })}
    </div>
  );
});
