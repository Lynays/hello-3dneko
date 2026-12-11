import { useI18n } from '../../i18n/useI18n';
import { useSplashStore } from '../../stores/splashStore';

export function SplashStage() {
  const { t } = useI18n();
  const phase = useSplashStore((s) => s.phase);
  const replayKey = useSplashStore((s) => s.replayKey);
  const sparking = useSplashStore((s) => s.sparking);
  const horizonState = useSplashStore((s) => s.horizonState);
  const wordState = useSplashStore((s) => s.wordState);
  const auraLit = useSplashStore((s) => s.auraLit);
  const auraParting = useSplashStore((s) => s.auraParting);
  const bloomed = useSplashStore((s) => s.bloomed);
  const skipVisible = useSplashStore((s) => s.skipVisible);
  const quickSkip = useSplashStore((s) => s.quickSkip);
  const skip = useSplashStore((s) => s.skip);

  const isHidden = phase === 'hidden';
  const isExiting = phase === 'act5_exit' || phase === 'act5_quick_skip';

  const overlayClasses = [
    'splash-overlay',
    isHidden ? 'hidden' : '',
    isExiting ? 'is-exiting' : '',
    quickSkip ? 'is-quick-skip' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const auraClasses = ['splash-aura', auraLit ? 'is-lit' : '', auraParting ? 'is-parting' : '']
    .filter(Boolean)
    .join(' ');

  const horizonClasses = [
    'splash-horizon',
    horizonState === 'expanding' ? 'is-expanding' : '',
    horizonState === 'vanishing' ? 'is-vanishing' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const sparkClasses = ['splash-spark', sparking ? 'is-sparking' : ''].filter(Boolean).join(' ');
  const wordGroupClasses = ['splash-wordmark-group', bloomed ? 'is-bloomed' : ''].filter(Boolean).join(' ');

  const wordModifier =
    wordState === 'rising'
      ? 'is-rising'
      : wordState === 'settled'
        ? 'is-settled'
        : wordState === 'parting'
          ? 'is-settled is-parting'
          : '';

  return (
    <div
      key={replayKey}
      id="splash-screen"
      className={overlayClasses}
      role="dialog"
      aria-label="Hello Neko"
      onClick={skip}
    >
      <div className="splash-backdrop" aria-hidden="true" />
      <div id="splash-aura" className={auraClasses} aria-hidden="true">
        <div className="splash-aura-core" />
      </div>

      <div className="splash-center">
        <div id="splash-horizon" className={horizonClasses}>
          <div id="splash-spark" className={sparkClasses} aria-hidden="true" />
          <div className="splash-horizon-mist" aria-hidden="true" />
          <div className="splash-horizon-core" aria-hidden="true" />

          <div className="splash-wordmark-anchor">
            <h1 id="splash-word-group" className={wordGroupClasses}>
              <span id="splash-word-hello" className={`splash-word splash-word-hello ${wordModifier}`.trim()}>
                Hello
              </span>
              <span id="splash-word-neko" className={`splash-word splash-word-neko ${wordModifier}`.trim()}>
                Neko
              </span>
            </h1>
          </div>
        </div>
      </div>

      <div id="splash-skip-text" className={`splash-skip ${skipVisible ? 'is-visible' : ''}`.trim()}>
        {t('splashSkip')}
      </div>
    </div>
  );
}
