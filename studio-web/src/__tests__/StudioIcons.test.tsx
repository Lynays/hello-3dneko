import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PinRipple, StudioIcon, type StudioIconName } from '../components/icons/StudioIcons';

describe('StudioIcons (11 Lucide-Animated spring SVG icons + pin-ripple)', () => {
  const iconSpecs: Array<{ name: StudioIconName; rootClass: string; innerClasses: string[] }> = [
    { name: 'link', rootClass: 'ic-link', innerClasses: ['ll', 'lr', 'lb'] },
    { name: 'pin', rootClass: 'ic-pin', innerClasses: ['pb', 'pd'] },
    { name: 'send', rootClass: 'ic-send', innerClasses: ['sp'] },
    { name: 'copy', rootClass: 'ic-copy', innerClasses: ['cf', 'cb'] },
    { name: 'rot', rootClass: 'ic-rot', innerClasses: [] },
    { name: 'cube', rootClass: 'ic-cube', innerClasses: [] },
    { name: 'shield', rootClass: 'ic-shield', innerClasses: ['sb'] },
    { name: 'layers', rootClass: 'ic-layers', innerClasses: ['lt', 'lb2'] },
    { name: 'play', rootClass: 'ic-play', innerClasses: ['pt'] },
    { name: 'chev', rootClass: 'ic-chev', innerClasses: [] },
    { name: 'check', rootClass: 'ic-check', innerClasses: [] },
  ];

  it.each(iconSpecs)('renders $name with exact viewBox and animated classes', ({ name, rootClass, innerClasses }) => {
    const { container } = render(<StudioIcon name={name} />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveClass('ic', rootClass);
    for (const cls of innerClasses) {
      expect(svg!.querySelector(`.${cls}`)).not.toBeNull();
    }
  });

  it('toggles .is-open on chevron, replays check key, and renders pin-ripple', () => {
    const { container, rerender } = render(<StudioIcon name="chev" open={false} />);
    expect(container.querySelector('.ic-chev')).not.toHaveClass('is-open');
    rerender(<StudioIcon name="chev" open={true} />);
    expect(container.querySelector('.ic-chev')).toHaveClass('is-open');

    const { container: checkBox } = render(<StudioIcon name="check" replayKey={2} />);
    expect(checkBox.querySelector('.ic-check')).toHaveClass('ok-text');

    const { container: rippleBox } = render(<PinRipple />);
    expect(rippleBox.querySelector('.pin-ripple')).not.toBeNull();
  });
});
