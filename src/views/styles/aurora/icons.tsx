import type React from 'react';

export type IconName =
  | 'grid'
  | 'music'
  | 'activity'
  | 'window'
  | 'image'
  | 'cloudsun'
  | 'cloud'
  | 'rain'
  | 'snow'
  | 'bolt'
  | 'wifi'
  | 'power'
  | 'gear'
  | 'play'
  | 'pause'
  | 'prev'
  | 'next'
  | 'shuffle'
  | 'repeat'
  | 'vol'
  | 'sun'
  | 'moon'
  | 'search'
  | 'heart'
  | 'terminal'
  | 'folder'
  | 'cpu'
  | 'compass'
  | 'code'
  | 'calc'
  | 'file'
  | 'palette'
  | 'scissors'
  | 'bt'
  | 'coffee'
  | 'lock'
  | 'restart'
  | 'logout'
  | 'down'
  | 'up'
  | 'disk'
  | 'check'
  | 'mic'
  | 'chat'
  | 'bell'
  | 'plane'
  | 'cast'
  | 'shield'
  | 'battery'
  | 'plus'
  | 'x'
  | 'trash';

/** Renders `<use>` of a symbol from <IconSprite/>; stroke/fill come from `.au-ic` in aurora.css. */
export const Ic: React.FC<{ n: IconName; fill?: boolean; className?: string }> = ({
  n,
  fill,
  className,
}) => (
  <svg
    className={`au-ic${fill ? ' fill' : ''}${className ? ` ${className}` : ''}`}
    aria-hidden="true"
    focusable="false"
  >
    <use href={`#au-i-${n}`} />
  </svg>
);

/** Hidden symbol sheet, mounted once at the shell root. */
export const IconSprite: React.FC = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
    <defs>
      <symbol id="au-i-grid" viewBox="0 0 24 24">
        <rect x="3" y="3" width="7" height="7" rx="2" />
        <rect x="14" y="3" width="7" height="7" rx="2" />
        <rect x="14" y="14" width="7" height="7" rx="2" />
        <rect x="3" y="14" width="7" height="7" rx="2" />
      </symbol>
      <symbol id="au-i-music" viewBox="0 0 24 24">
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </symbol>
      <symbol id="au-i-activity" viewBox="0 0 24 24">
        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
      </symbol>
      <symbol id="au-i-window" viewBox="0 0 24 24">
        <rect x="2" y="4" width="20" height="16" rx="3" />
        <path d="M2 9h20M7 4v5" />
      </symbol>
      <symbol id="au-i-image" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
      </symbol>
      <symbol id="au-i-cloudsun" viewBox="0 0 24 24">
        <path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.95 12.65a4 4 0 0 0-5.93-4.13" />
        <path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
      </symbol>
      <symbol id="au-i-cloud" viewBox="0 0 24 24">
        <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
      </symbol>
      <symbol id="au-i-rain" viewBox="0 0 24 24">
        <path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.2" />
        <path d="M16 14v6M8 14v6M12 16v6" />
      </symbol>
      <symbol id="au-i-snow" viewBox="0 0 24 24">
        <path d="M2 12h20M12 2v20M20 16l-4-4 4-4M4 8l4 4-4 4M16 4l-4 4-4-4M8 20l4-4 4 4" />
      </symbol>
      <symbol id="au-i-bolt" viewBox="0 0 24 24">
        <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
      </symbol>
      <symbol id="au-i-wifi" viewBox="0 0 24 24">
        <path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01" />
      </symbol>
      <symbol id="au-i-power" viewBox="0 0 24 24">
        <path d="M12 2v10" />
        <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
      </symbol>
      <symbol id="au-i-gear" viewBox="0 0 24 24">
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </symbol>
      <symbol id="au-i-play" viewBox="0 0 24 24">
        <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" />
      </symbol>
      <symbol id="au-i-pause" viewBox="0 0 24 24">
        <rect x="5.5" y="4" width="4.5" height="16" rx="1.5" />
        <rect x="14" y="4" width="4.5" height="16" rx="1.5" />
      </symbol>
      <symbol id="au-i-prev" viewBox="0 0 24 24">
        <path d="M19 20 9 12l10-8z" />
        <path d="M5 19V5" />
      </symbol>
      <symbol id="au-i-next" viewBox="0 0 24 24">
        <path d="m5 4 10 8-10 8z" />
        <path d="M19 5v14" />
      </symbol>
      <symbol id="au-i-shuffle" viewBox="0 0 24 24">
        <path d="m18 14 4 4-4 4M18 2l4 4-4 4" />
        <path d="M2 18h1.97a4 4 0 0 0 3.3-1.7l5.45-8.6a4 4 0 0 1 3.3-1.7H22M2 6h1.97a4 4 0 0 1 3.6 2.2M22 18h-6.04a4 4 0 0 1-3.3-1.8l-.36-.45" />
      </symbol>
      <symbol id="au-i-repeat" viewBox="0 0 24 24">
        <path d="m17 2 4 4-4 4" />
        <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
        <path d="m7 22-4-4 4-4" />
        <path d="M21 13v1a4 4 0 0 1-4 4H3" />
      </symbol>
      <symbol id="au-i-vol" viewBox="0 0 24 24">
        <path d="M11 5 6 9H2v6h4l5 4V5z" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" />
      </symbol>
      <symbol id="au-i-sun" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </symbol>
      <symbol id="au-i-moon" viewBox="0 0 24 24">
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </symbol>
      <symbol id="au-i-search" viewBox="0 0 24 24">
        <circle cx="11" cy="11" r="7.5" />
        <path d="m21 21-4.3-4.3" />
      </symbol>
      <symbol id="au-i-heart" viewBox="0 0 24 24">
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      </symbol>
      <symbol id="au-i-terminal" viewBox="0 0 24 24">
        <path d="m4 17 6-6-6-6M12 19h8" />
      </symbol>
      <symbol id="au-i-folder" viewBox="0 0 24 24">
        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
      </symbol>
      <symbol id="au-i-cpu" viewBox="0 0 24 24">
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <rect x="9" y="9" width="6" height="6" rx="1" />
        <path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2" />
      </symbol>
      <symbol id="au-i-compass" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z" />
      </symbol>
      <symbol id="au-i-code" viewBox="0 0 24 24">
        <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
      </symbol>
      <symbol id="au-i-calc" viewBox="0 0 24 24">
        <rect x="4" y="2" width="16" height="20" rx="3" />
        <path d="M8 6h8M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
      </symbol>
      <symbol id="au-i-file" viewBox="0 0 24 24">
        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
        <path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8" />
      </symbol>
      <symbol id="au-i-palette" viewBox="0 0 24 24">
        <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z" />
        <circle cx="7.5" cy="11" r="1" />
        <circle cx="12" cy="7" r="1" />
        <circle cx="16.5" cy="10.5" r="1" />
      </symbol>
      <symbol id="au-i-scissors" viewBox="0 0 24 24">
        <circle cx="6" cy="6" r="3" />
        <path d="M8.12 8.12 12 12M20 4 8.12 15.88" />
        <circle cx="6" cy="18" r="3" />
        <path d="M14.8 14.8 20 20" />
      </symbol>
      <symbol id="au-i-bt" viewBox="0 0 24 24">
        <path d="m7 7 10 10-5 5V2l5 5L7 17" />
      </symbol>
      <symbol id="au-i-coffee" viewBox="0 0 24 24">
        <path d="M10 2v2M14 2v2M6 2v2M16 8h1a4 4 0 1 1 0 8h-1M3 8h13v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" />
      </symbol>
      <symbol id="au-i-lock" viewBox="0 0 24 24">
        <rect x="3" y="11" width="18" height="11" rx="3" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </symbol>
      <symbol id="au-i-restart" viewBox="0 0 24 24">
        <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
        <path d="M21 3v5h-5" />
      </symbol>
      <symbol id="au-i-logout" viewBox="0 0 24 24">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
      </symbol>
      <symbol id="au-i-down" viewBox="0 0 24 24">
        <path d="M12 5v14M19 12l-7 7-7-7" />
      </symbol>
      <symbol id="au-i-up" viewBox="0 0 24 24">
        <path d="M12 19V5M5 12l7-7 7 7" />
      </symbol>
      <symbol id="au-i-disk" viewBox="0 0 24 24">
        <path d="M22 12H2" />
        <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11zM6 16h.01" />
      </symbol>
      <symbol id="au-i-check" viewBox="0 0 24 24">
        <path d="M20 6 9 17l-5-5" />
      </symbol>
      <symbol id="au-i-mic" viewBox="0 0 24 24">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
      </symbol>
      <symbol id="au-i-chat" viewBox="0 0 24 24">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </symbol>
      <symbol id="au-i-bell" viewBox="0 0 24 24">
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </symbol>
      <symbol id="au-i-plane" viewBox="0 0 24 24">
        <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
      </symbol>
      <symbol id="au-i-cast" viewBox="0 0 24 24">
        <path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6M2 12a9 9 0 0 1 8 8M2 16a5 5 0 0 1 4 4M2 20h.01" />
      </symbol>
      <symbol id="au-i-shield" viewBox="0 0 24 24">
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      </symbol>
      <symbol id="au-i-battery" viewBox="0 0 24 24">
        <rect x="2" y="7" width="16" height="10" rx="3" />
        <path d="M22 11v2M6 11v2M10 11v2" />
      </symbol>
      <symbol id="au-i-plus" viewBox="0 0 24 24">
        <path d="M12 5v14M5 12h14" />
      </symbol>
      <symbol id="au-i-x" viewBox="0 0 24 24">
        <path d="M18 6 6 18M6 6l12 12" />
      </symbol>
      <symbol id="au-i-trash" viewBox="0 0 24 24">
        <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
      </symbol>
    </defs>
  </svg>
);
