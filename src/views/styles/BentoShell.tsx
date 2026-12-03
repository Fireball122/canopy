import type React from 'react';
import { useState } from 'react';
import { BentoRoot } from './bento/BentoRoot';
import { LiveProvider } from './bento/live';
import { ToastProvider } from './bento/toast';
import type { StyleShellProps } from './types';

/**
 * Bento: a customisable 12x6 widget board (drag / resize / drawer / profiles) with the app's
 * other surfaces as segmented tabs. Everything lives under `./bento`.
 */
export const BentoShell: React.FC<StyleShellProps> = (props) => {
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  return (
    <LiveProvider props={props}>
      <ToastProvider host={panel}>
        <BentoRoot onPanel={setPanel} />
      </ToastProvider>
    </LiveProvider>
  );
};
