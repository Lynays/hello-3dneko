import type { CSSProperties } from 'react';
import { GLYPH_FADE_MS } from './useOnboardingChoreography';

export function guideDuration(title: string, body: string, pace: number) {
  return (Array.from(title + body).length + 1) * pace + GLYPH_FADE_MS;
}

export function GuideText({ title, body, pace }: { title: string; body: string; pace: number }) {
  let index = 0;
  // Keep Latin words together and attach Chinese closing punctuation to the previous glyph.
  const glyphs = (line: string) => line.match(/[A-Za-z0-9/-]+|\s+|.[，。！？、；：）]?/gu)?.map((word, i) =>
    <span className="ob-word" key={i}>{Array.from(word).map(char =>
      <span className="ob-glyph" key={index} style={{ '--delay': `${index++ * pace}ms` } as CSSProperties}>{char}</span>
    )}</span>);
  return <aside className="ob-guide">
    <h2 aria-label={title}><span aria-hidden="true">{glyphs(title)}</span></h2>
    <p aria-label={body}><span aria-hidden="true">{glyphs(body)}</span></p>
  </aside>;
}
