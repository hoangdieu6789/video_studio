import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';

const MONO = "'Roboto Mono', ui-monospace, monospace";

/** Fixed start time so renders are repeatable (no Date.now()). */
const BASE = Date.UTC(2026, 9, 8, 22, 34, 0);

export function securityTimestamp(frame: number, fps: number): string {
  const d = new Date(BASE + Math.floor((frame / fps) * 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

export function SecurityOverlay() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const blinkOn = Math.floor(frame / (fps / 2)) % 2 === 0;
  const text: React.CSSProperties = { fontFamily: MONO, fontWeight: 500, color: 'white', fontSize: 40, textShadow: '0 0 6px rgba(0,0,0,0.9)' };
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{ background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0px, rgba(0,0,0,0.18) 2px, transparent 2px, transparent 5px)' }}
      />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)' }} />
      <div style={{ ...text, position: 'absolute', top: 60, left: 50, display: 'flex', alignItems: 'center', gap: 14 }}>
        <span style={{ width: 26, height: 26, borderRadius: 13, background: '#EF4444', opacity: blinkOn ? 1 : 0.15 }} />
        REC
      </div>
      <div style={{ ...text, position: 'absolute', top: 60, right: 50 }}>CAM 01</div>
      <div style={{ ...text, position: 'absolute', bottom: 70, left: 50, fontSize: 36 }}>{securityTimestamp(frame, fps)}</div>
    </AbsoluteFill>
  );
}

export function Vignette() {
  return <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.6) 100%)' }} />;
}
