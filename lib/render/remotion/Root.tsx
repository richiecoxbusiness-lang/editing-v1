import React from "react";
import { Composition } from "remotion";
import { DEFAULT_CAPTION_STYLE, OUTPUT_HEIGHT, OUTPUT_WIDTH, editDuration } from "../../editList";
import { EditVideo, type EditVideoProps } from "./EditVideo";

const placeholder: EditVideoProps = {
  edit: {
    version: 1,
    aspect: "9:16",
    fps: 30,
    clips: [{ sourceId: "demo", start: 0, end: 3 }],
    captions: [{ start: 0, end: 3, text: "preview" }],
    captionStyle: DEFAULT_CAPTION_STYLE,
    zooms: [],
    overlays: [],
    music: null,
    hook: null,
  },
  sources: {},
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Edit"
    component={EditVideo}
    width={OUTPUT_WIDTH}
    height={OUTPUT_HEIGHT}
    fps={30}
    durationInFrames={90}
    defaultProps={placeholder}
    calculateMetadata={({ props }) => ({
      fps: props.edit.fps,
      durationInFrames: Math.max(1, Math.round(editDuration(props.edit) * props.edit.fps)),
    })}
  />
);
