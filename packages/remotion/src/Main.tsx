import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { narrationFrames, speechFrames, type Project, type TextItem, type VisualItem } from '@vs/timeline';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/800.css';
import '@fontsource/be-vietnam-pro/900.css';
import '@fontsource/roboto-mono/500.css';
import { audioVolume, coverObjectPosition, duckFactor, loopSegments, gradeFor, playbackRate, textBox, transitionStyle, visualTransform } from './effects.ts';
import { Captions } from './Captions.tsx';
import { SecurityOverlay, Vignette } from './overlays.tsx';
import type { RenderProps } from './props.ts';

export const FONT = "'Be Vietnam Pro', system-ui, sans-serif";

function Visual({ item, src, duck }: { item: VisualItem; src: string; duck: [number, number][] }) {
  const f = useCurrentFrame();
  const { width } = useVideoConfig();
  const t = visualTransform(item, f);
  const tr = transitionStyle(item.transitionIn, f, width);
  const style: React.CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: item.fit,
    objectPosition: coverObjectPosition(item.focusX),
  };
  return (
    <AbsoluteFill
      style={{
        opacity: tr.opacity,
        transform: `translateX(${tr.translateX}px)`,
        filter: tr.blur ? `blur(${tr.blur}px)` : undefined,
        backgroundColor: 'black',
      }}
    >
      <AbsoluteFill style={{ transform: `translate(${t.x}%, ${t.y}%) scale(${t.scale}) rotate(${t.rotate}deg)` }}>
        {item.type === 'video' ? (
          <OffthreadVideo
            src={src}
            trimBefore={item.trimInFrame}
            playbackRate={playbackRate(item)}
            volume={duck.length ? (fr) => item.volume * duckFactor(item.startFrame + fr, duck) : item.volume}
            style={style}
          />
        ) : (
          <Img src={src} style={style} />
        )}
      </AbsoluteFill>
      {tr.flash > 0 ? <AbsoluteFill style={{ backgroundColor: 'white', opacity: tr.flash }} /> : null}
    </AbsoluteFill>
  );
}

function TextOverlay({ item }: { item: TextItem }) {
  const f = useCurrentFrame();
  // Fully visible on frame 0 (platforms often use the first frame as the cover), with a small pop.
  const appear = Math.min(1, 0.5 + f / 12);
  const box = textBox(item);
  const isHook = item.variant === 'hook';
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: box.left,
          top: box.top,
          width: 'max-content',
          maxWidth: '86%',
          padding: isHook ? '18px 30px' : '10px 20px',
          borderRadius: 18,
          background: isHook ? 'white' : 'rgba(0,0,0,0.55)',
          color: isHook ? '#111' : 'white',
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: isHook ? 64 : 44,
          lineHeight: 1.15,
          textAlign: 'center',
          transform: `translate(-50%, ${box.shiftY}) scale(${0.85 + 0.15 * appear})`,
          boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
        }}
      >
        {item.text}
      </div>
    </AbsoluteFill>
  );
}

export function Main({ project, assets }: RenderProps) {
  const grade = gradeFor(project.style);
  const visualTracks = project.tracks.filter((t) => t.kind === 'video');
  const overlayTracks = project.tracks.filter((t) => t.kind === 'overlay');
  const audioTracks = project.tracks.filter((t) => t.kind === 'audio');
  const speech = speechFrames(project);
  const narration = narrationFrames(project);
  return (
    <AbsoluteFill style={{ backgroundColor: 'black', fontFamily: FONT }}>
      <AbsoluteFill style={{ filter: grade.filter === 'none' ? undefined : grade.filter }}>
        {visualTracks.flatMap((t) =>
          t.items.map((i) =>
            i.type === 'video' || i.type === 'image' ? (
              <Sequence key={i.id} from={i.startFrame} durationInFrames={i.durationFrames} name={i.id}>
                <Visual item={i} src={assets[i.assetId]!.url} duck={narration} />
              </Sequence>
            ) : null,
          ),
        )}
      </AbsoluteFill>
      {grade.overlay === 'vignette' ? <Vignette /> : null}
      {grade.overlay === 'security' ? <SecurityOverlay /> : null}
      {overlayTracks.flatMap((t) =>
        t.items.map((i) =>
          i.type === 'text' ? (
            <Sequence key={i.id} from={i.startFrame} durationInFrames={i.durationFrames} name={i.id}>
              <TextOverlay item={i} />
            </Sequence>
          ) : null,
        ),
      )}
      {audioTracks.flatMap((t) =>
        t.items.map((i) =>
          // The editor may show a new voice-over a moment before its asset list updates.
          i.type === 'audio' && assets[i.assetId] ? (
            <Sequence key={i.id} from={i.startFrame} durationInFrames={i.durationFrames} name={i.id}>
              {loopSegments(i).map((seg) => (
                <Sequence key={seg.offset} from={seg.from} durationInFrames={seg.durationFrames} name={`${i.id}-${seg.offset}`}>
                  <Audio src={assets[i.assetId]!.url} trimBefore={seg.offset ? 0 : i.trimInFrame} volume={(f) => audioVolume(i, seg.offset + f, speech)} />
                </Sequence>
              ))}
            </Sequence>
          ) : null,
        ),
      )}
      {project.captions?.words.length ? <Captions captions={project.captions} /> : null}
    </AbsoluteFill>
  );
}

export type { Project };
