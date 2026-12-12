import React from "react";
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { CaptionStyle, EditList } from "../../editList";
import { useCaptionFont } from "./fonts";

export type EditVideoProps = {
  edit: EditList;
  /** sourceId -> URL of the 1080x1920 proxy for that source */
  sources: Record<string, string>;
};

export const EditVideo: React.FC<EditVideoProps> = ({ edit, sources }) => {
  const { fps } = useVideoConfig();
  // Output start time of each clip.
  const offsets = edit.clips.reduce<number[]>(
    (acc, c, i) => [...acc, i === 0 ? 0 : acc[i - 1] + (edit.clips[i - 1].end - edit.clips[i - 1].start)],
    [],
  );
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <ZoomLayer edit={edit}>
        {edit.clips.map((clip, i) => {
          const from = Math.round(offsets[i] * fps);
          const to = Math.round((offsets[i] + clip.end - clip.start) * fps);
          const src = sources[clip.sourceId];
          if (!src || to <= from) return null;
          return (
            <Sequence key={i} from={from} durationInFrames={to - from} layout="none">
              <OffthreadVideo
                src={src}
                trimBefore={Math.round(clip.start * fps)}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </Sequence>
          );
        })}
      </ZoomLayer>
      <Captions edit={edit} />
      {edit.hook ? <HookText edit={edit} /> : null}
    </AbsoluteFill>
  );
};

const ZoomLayer: React.FC<{ edit: EditList; children: React.ReactNode }> = ({ edit, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const ramp = 0.12; // seconds to punch in / out
  let scale = 1;
  for (const z of edit.zooms) {
    if (t < z.start - 0.001 || t > z.end) continue;
    const dur = Math.max(z.end - z.start, ramp * 2);
    scale = interpolate(t, [z.start, z.start + ramp, z.start + dur - ramp, z.start + dur], [1, z.scale, z.scale, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    break;
  }
  return (
    <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: "50% 40%" }}>
      {children}
    </AbsoluteFill>
  );
};

const POSITION_Y: Record<CaptionStyle["position"], string> = {
  top: "22%",
  center: "50%",
  lower: "70%",
  bottom: "80%",
};

function textStyle(style: CaptionStyle, fontFamily: string, weight: string, size: number): React.CSSProperties {
  return {
    fontFamily,
    fontWeight: weight as React.CSSProperties["fontWeight"],
    fontSize: size,
    lineHeight: 1.1,
    color: style.color,
    textAlign: "center",
    WebkitTextStroke: style.outline ? `${style.outline.width}px ${style.outline.color}` : undefined,
    paintOrder: "stroke fill",
    textShadow: "0 6px 18px rgba(0,0,0,0.35)",
    letterSpacing: "0.01em",
  };
}

const Captions: React.FC<{ edit: EditList }> = ({ edit }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const style = edit.captionStyle;
  const font = useCaptionFont(style.font);
  const t = frame / fps;
  const caption = edit.captions.find((c) => t >= c.start && t < c.end);
  if (!caption) return null;
  const since = t - caption.start;
  const pop = interpolate(since, [0, 0.08], [0.88, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: "7%",
          right: "7%",
          top: POSITION_Y[style.position],
          transform: `translateY(-50%) scale(${pop})`,
          ...textStyle(style, font.fontFamily, font.weight, style.size),
        }}
      >
        {caption.text}
      </div>
    </AbsoluteFill>
  );
};

const HookText: React.FC<{ edit: EditList }> = ({ edit }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const hook = edit.hook!;
  const style = edit.captionStyle;
  const font = useCaptionFont(style.font);
  const t = frame / fps;
  if (t < hook.start || t >= hook.end) return null;
  const opacity = interpolate(t, [hook.end - 0.15, hook.end], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const y = style.position === "top" ? "45%" : "16%";
  const text = style.uppercase ? hook.text.toUpperCase() : hook.text;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: "8%",
          right: "8%",
          top: y,
          transform: "translateY(-50%)",
          opacity,
          ...textStyle(style, font.fontFamily, font.weight, Math.round(style.size * 1.05)),
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
