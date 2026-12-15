import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { useUiStore } from '../../stores/uiStore';
import { fireTactileFeedback } from '../../utils/tactileFeedback';

export interface CollapsibleSectionProps {
  id?: string;
  sectionKey: string;
  titleId?: string;
  title: ReactNode;
  headerRight?: ReactNode;
  hidden?: boolean;
  bodyClassName?: string;
  bodyGap?: number;
  children: ReactNode;
}

export function CollapsibleSection({
  id,
  sectionKey,
  titleId,
  title,
  headerRight,
  hidden = false,
  bodyClassName = 'stack',
  bodyGap,
  children,
}: CollapsibleSectionProps) {
  const collapsed = useUiStore((s) => Boolean(s.collapsedSections[sectionKey]));
  const toggleSectionCollapsed = useUiStore((s) => s.toggleSectionCollapsed);

  const handleToggle = (e: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, a')) return;
    fireTactileFeedback(null, 'key');
    toggleSectionCollapsed(sectionKey);
  };

  return (
    <section
      id={id}
      className={`panel-sec stack ${hidden ? 'hidden' : ''} ${collapsed ? 'is-collapsed' : ''}`.trim()}
      data-collapsible={sectionKey}
    >
      <div
        className="sec-head st-sec-toggle"
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggle(e);
          }
        }}
      >
        <span className="st-sec-head-l">
          <svg
            className="st-sec-chev"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
          <h2 id={titleId} className="sec-title">
            {title}
          </h2>
        </span>
        {headerRight}
      </div>
      <div className={`sec-body ${bodyClassName}`.trim()} style={bodyGap !== undefined ? { gap: bodyGap } : undefined}>
        {children}
      </div>
    </section>
  );
}
