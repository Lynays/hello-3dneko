import type { CSSProperties } from 'react';

export type StudioIconName =
  | 'link'
  | 'pin'
  | 'send'
  | 'copy'
  | 'rot'
  | 'cube'
  | 'shield'
  | 'layers'
  | 'play'
  | 'chev'
  | 'check';

export interface StudioIconProps {
  name?: StudioIconName;
  className?: string;
  style?: CSSProperties;
  open?: boolean;
  replayKey?: number | string;
  sizeClass?: 'sm' | 'md';
}

export function LinkIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-link ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path className="ll" d="M9 17H7A5 5 0 0 1 7 7h2" />
      <path className="lr" d="M15 7h2a5 5 0 1 1 0 10h-2" />
      <line className="lb" x1="8" x2="16" y1="12" y2="12" />
    </svg>
  );
}

export function PinIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-sm ic-pin ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path className="pb" d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle className="pd" cx="12" cy="10" r="2.5" />
    </svg>
  );
}

export function SendIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-sm ic-send ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <g className="sp">
        <path d="m22 2-7 20-4-9-9-4Z" />
        <path d="M22 2 11 13" />
      </g>
    </svg>
  );
}

export function CopyIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-sm ic-copy ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <rect className="cf" width="14" height="14" x="8" y="8" rx="2" />
      <path className="cb" d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

export function RotateIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-sm ic-rot ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function CubeIcon({
  className = '',
  style,
  sizeClass = 'sm',
}: Pick<StudioIconProps, 'className' | 'style' | 'sizeClass'>) {
  const sizeCls = sizeClass === 'sm' ? 'ic-sm' : '';
  return (
    <svg className={`ic ${sizeCls} ic-cube ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <polyline points="3.29 7 12 12 20.71 7" />
      <line x1="12" y1="22" x2="12" y2="12" />
    </svg>
  );
}

export function ShieldIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-sm ic-shield ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path className="sb" d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export function LayersIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-sm ic-layers ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <polygon className="lt" points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 12 12 17 22 12" />
      <polyline className="lb2" points="2 17 12 22 22 17" />
    </svg>
  );
}

export function PlayIcon({ className = '', style }: Pick<StudioIconProps, 'className' | 'style'>) {
  return (
    <svg className={`ic ic-sm ic-play ${className}`.trim()} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <polygon className="pt" points="6 4 20 12 6 20 6 4" />
    </svg>
  );
}

export function ChevronIcon({ className = '', style, open = false }: Pick<StudioIconProps, 'className' | 'style' | 'open'>) {
  return (
    <svg
      className={`ic ic-sm ic-chev ${open ? 'is-open' : ''} ${className}`.trim()}
      style={style}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CheckIcon({
  className = '',
  style,
  replayKey,
}: Pick<StudioIconProps, 'className' | 'style' | 'replayKey'>) {
  return (
    <svg
      key={replayKey}
      className={`ic ic-sm ic-check ok-text ${className}`.trim()}
      style={style}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function PinRipple() {
  return (
    <span
      className="pin-ripple"
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: 26,
        height: 26,
        borderRadius: 999,
        border: '2px solid var(--primary)',
        pointerEvents: 'none',
      }}
    />
  );
}

export function StudioIcon({ name, ...rest }: StudioIconProps & { name: StudioIconName }) {
  switch (name) {
    case 'link':
      return <LinkIcon {...rest} />;
    case 'pin':
      return <PinIcon {...rest} />;
    case 'send':
      return <SendIcon {...rest} />;
    case 'copy':
      return <CopyIcon {...rest} />;
    case 'rot':
      return <RotateIcon {...rest} />;
    case 'cube':
      return <CubeIcon {...rest} />;
    case 'shield':
      return <ShieldIcon {...rest} />;
    case 'layers':
      return <LayersIcon {...rest} />;
    case 'play':
      return <PlayIcon {...rest} />;
    case 'chev':
      return <ChevronIcon {...rest} />;
    case 'check':
      return <CheckIcon {...rest} />;
  }
}
