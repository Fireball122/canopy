import type { IslandNotif } from './context';
import { Icon } from './icons';
import type { CssVars } from './model';

/** Content of a droplet / toast: either the volume meter or an icon + two-line message. */
export const DropletBody = ({ n }: { n: IslandNotif }) => {
  if (n.type === 'volume') {
    const style: CssVars = { '--v': n.v };
    const iconStyle: CssVars = { '--nc': 'var(--accent)', color: 'var(--on-accent)' };
    return (
      <div className="n vol" style={style}>
        <div className="n-ico" style={iconStyle}>
          <Icon name={n.v <= 0 ? 'mute' : 'vol'} size={22} />
        </div>
        <div className="vl">
          <small>Volume</small>
          <div className="sl-ro">
            <i />
          </div>
        </div>
        <output>{Math.round(n.v * 100)}</output>
      </div>
    );
  }
  const style: CssVars = { '--nc': n.color };
  return (
    <div className="n" style={style}>
      <div className="n-ico">
        {n.letter ? <b>{n.letter}</b> : <Icon name={n.icon ?? 'bell'} size={22} />}
      </div>
      <div className="n-tx">
        <b>{n.title}</b>
        <span>{n.sub}</span>
      </div>
      <span className="n-tag">{n.tag}</span>
    </div>
  );
};
