import { z } from "zod";

/**
 * The edit list is the single source of truth for an edit.
 * Claude never touches video: it produces (or revises) an edit list, and the
 * renderer turns the edit list into an MP4.
 *
 * Timeline conventions (all values in seconds):
 * - clips[].start/end are SOURCE times (inside the source file).
 * - captions, zooms, overlays and hook are OUTPUT times (on the final video),
 *   where output time 0 is the first frame of clips[0].
 */

export const CaptionPosition = z.enum(["top", "center", "lower", "bottom"]);

export const CaptionStyle = z.object({
  font: z.string(), // Google font family, e.g. "Montserrat"
  size: z.number(), // px on a 1080x1920 canvas
  color: z.string(), // CSS color
  outline: z.object({ color: z.string(), width: z.number() }).nullable(),
  position: CaptionPosition,
  punctuation: z.boolean(), // false = strip punctuation
  uppercase: z.boolean(),
  wordsPerLine: z.number().int().min(1).max(5),
});
export type CaptionStyle = z.infer<typeof CaptionStyle>;

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  font: "Montserrat",
  size: 78,
  color: "#FFFFFF",
  outline: { color: "#000000", width: 10 },
  position: "lower",
  punctuation: false,
  uppercase: false,
  wordsPerLine: 3,
};

export const Clip = z.object({
  sourceId: z.string(), // assets.id of the footage
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
});

export const Caption = z.object({
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  text: z.string(),
});

export const Zoom = z.object({
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  scale: z.number().min(1).max(2),
});

export const OverlayPosition = z.enum(["full", "top", "center", "bottom"]);

// Exactly one of assetId / stockUrl / generated is set (Phase 4 fills these).
export const Overlay = z.object({
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  assetId: z.string().optional(),
  stockUrl: z.string().url().optional(),
  generated: z
    .object({ kind: z.enum(["text_popup", "callout"]), text: z.string() })
    .optional(),
  position: OverlayPosition,
  source: z.enum(["user_asset", "pexels", "pixabay", "giphy", "generated"]).optional(),
});

export const Music = z.object({
  assetId: z.string().optional(),
  stockUrl: z.string().url().optional(),
  volume: z.number().min(0).max(1),
  duckUnderVoice: z.boolean(),
});

export const Hook = z.object({
  text: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
});

export const EditList = z.object({
  version: z.number().int().positive(),
  aspect: z.literal("9:16"),
  fps: z.number().int().default(30),
  clips: z.array(Clip).min(1),
  captions: z.array(Caption),
  captionStyle: CaptionStyle,
  zooms: z.array(Zoom),
  overlays: z.array(Overlay),
  music: Music.nullable(),
  hook: Hook.nullable(),
});
export type EditList = z.infer<typeof EditList>;
export type Clip = z.infer<typeof Clip>;
export type Caption = z.infer<typeof Caption>;
export type Zoom = z.infer<typeof Zoom>;

export const OUTPUT_WIDTH = 1080;
export const OUTPUT_HEIGHT = 1920;

/** Total output duration in seconds. */
export function editDuration(edit: Pick<EditList, "clips">): number {
  return edit.clips.reduce((sum, c) => sum + (c.end - c.start), 0);
}
