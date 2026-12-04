import type { IslandNotif } from './context';
import type { IconName } from './icons';

export type Notify = (n: IslandNotif) => void;

const ERROR_COLOR = '#e0524f';

/** Human-readable text for a thrown value. */
export function errText(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return 'Unexpected error';
}

/** Error droplet / toast; the host call that failed is named in `title`. */
export function reportFail(notify: Notify, title: string, sub: string, icon: IconName = 'info') {
  notify({ type: 'info', title, sub, tag: 'Error', color: ERROR_COLOR, icon });
}

/** Success droplet / toast in the accent colour. */
export function reportOk(
  notify: Notify,
  title: string,
  sub: string,
  tag = 'Done',
  icon: IconName = 'check',
) {
  notify({ type: 'info', title, sub, tag, color: 'var(--accent)', icon });
}
