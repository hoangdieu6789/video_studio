import React, { useMemo } from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { activeWordIndex, paginateWords, type CaptionPage, type CaptionTrack } from '@vs/timeline';

const FONT = "'Be Vietnam Pro', system-ui, sans-serif";
const LINGER_MS = 400;

/** The page to show at `ms`, or null between pages. */
export function pageAt(pages: CaptionPage[], ms: number): CaptionPage | null {
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]!;
    const next = pages[i + 1];
    const end = next ? Math.min(next.startMs, p.endMs + LINGER_MS) : p.endMs + LINGER_MS;
    if (ms >= p.startMs && ms < end) return p;
  }
  return null;
}

export function Captions({ captions }: { captions: CaptionTrack }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const pages = useMemo(() => paginateWords(captions.words, { maxWords: captions.maxWordsPerPage }), [captions]);
  const page = pageAt(pages, ms);
  if (!page) return null;
  const active = activeWordIndex(page.words, ms);
  const pageFrame = frame - Math.round((page.startMs / 1000) * fps);

  const wrap: React.CSSProperties = {
    position: 'absolute',
    top: `${captions.y}%`,
    left: '6%',
    right: '6%',
    transform: 'translateY(-50%)',
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: '0 0.28em',
    fontFamily: FONT,
    textAlign: 'center',
  };

  switch (captions.styleId) {
    case 'karaoke':
      return (
        <AbsoluteFill>
          <div style={{ ...wrap, fontSize: 84, fontWeight: 900, textTransform: 'uppercase', lineHeight: 1.1 }}>
            {page.words.map((w, i) => (
              <span
                key={i}
                style={{
                  color: i === active ? '#F1FA8C' : 'white',
                  WebkitTextStroke: '10px black',
                  paintOrder: 'stroke fill',
                  transform: i === active ? 'scale(1.08)' : undefined,
                  display: 'inline-block',
                  textShadow: '0 6px 18px rgba(0,0,0,0.5)',
                }}
              >
                {w.text}
              </span>
            ))}
          </div>
        </AbsoluteFill>
      );
    case 'pop':
      return (
        <AbsoluteFill>
          <div style={{ ...wrap, fontSize: 80, fontWeight: 900, lineHeight: 1.2 }}>
            {page.words.map((w, i) => {
              const startF = Math.round(((w.startMs - page.startMs) / 1000) * fps);
              const s = spring({ frame: pageFrame - startF, fps, config: { damping: 12, stiffness: 200 } });
              const shown = i <= active;
              return (
                <span
                  key={i}
                  style={{
                    display: 'inline-block',
                    padding: '0 0.18em',
                    borderRadius: 14,
                    color: 'white',
                    background: i === active ? '#BD93F9' : 'transparent',
                    WebkitTextStroke: i === active ? undefined : '8px black',
                    paintOrder: 'stroke fill',
                    transform: `scale(${shown ? 0.6 + 0.4 * s : 0.6})`,
                    opacity: shown ? 1 : 0,
                  }}
                >
                  {w.text}
                </span>
              );
            })}
          </div>
        </AbsoluteFill>
      );
    case 'minimal':
      return (
        <AbsoluteFill>
          <div style={{ ...wrap, fontSize: 64, fontWeight: 600, lineHeight: 1.25 }}>
            {page.words.map((w, i) => (
              <span
                key={i}
                style={{ color: 'white', fontWeight: i === active ? 800 : 600, textShadow: '0 2px 12px rgba(0,0,0,0.8)' }}
              >
                {w.text}
              </span>
            ))}
          </div>
        </AbsoluteFill>
      );
    case 'news':
      return (
        <AbsoluteFill>
          <div style={{ position: 'absolute', left: 0, right: 0, top: `${captions.y}%`, display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                alignSelf: 'flex-start',
                marginLeft: '5%',
                padding: '6px 18px',
                background: '#E11D48',
                color: 'white',
                fontFamily: FONT,
                fontWeight: 900,
                fontSize: 34,
                letterSpacing: 2,
              }}
            >
              LIVE
            </div>
            <div
              style={{
                margin: '0 5%',
                padding: '14px 22px',
                background: 'rgba(10,10,20,0.85)',
                color: 'white',
                fontFamily: FONT,
                fontWeight: 800,
                fontSize: 52,
                lineHeight: 1.2,
              }}
            >
              {page.words.map((w, i) => (
                <span key={i} style={{ color: i === active ? '#FDE047' : 'white' }}>
                  {w.text}{' '}
                </span>
              ))}
            </div>
          </div>
        </AbsoluteFill>
      );
  }
}
