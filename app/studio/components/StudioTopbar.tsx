"use client";

import type { Dispatch, SetStateAction } from "react";
import { defaultsForKind } from "../../../lib/studio/modules";
import type { StudioProject } from "../../../lib/studio/types";
import { Row, StudioButton } from "./panels/StudioPanels";
import type { CSSProperties } from "react";

export interface StudioTopbarProps {
  project: StudioProject;
  focusMode: boolean;
  setFocusMode: Dispatch<SetStateAction<boolean>>;
  showTimeline: boolean;
  setShowTimeline: Dispatch<SetStateAction<boolean>>;
  onBack: () => void;
}

const s: Record<string, CSSProperties> = {
  bar: {
    height: 54,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    padding: "8px 12px",
    boxSizing: "border-box",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "rgba(120, 96, 44, 0.12)",
    background: "rgba(255, 255, 255, 0.86)",
    backdropFilter: "blur(18px)",
    minWidth: 0,
  },
  left: {
    minWidth: 0,
    flex: "1 1 auto",
    overflow: "hidden",
  },
  titleWrap: {
    minWidth: 0,
    overflow: "hidden",
  },
  title: {
    margin: 0,
    fontSize: 14,
    fontWeight: 900,
    color: "#111827",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  sub: {
    marginTop: 2,
    fontSize: 11,
    color: "#8a7350",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  right: {
    flex: "0 0 auto",
    justifyContent: "flex-end",
  },
  pill: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    padding: "5px 8px",
    background: "#f9fafb",
    color: "#4b5563",
    fontSize: 10,
    fontWeight: 800,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    whiteSpace: "nowrap",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    background: "#22c55e",
  },
};

/**
 * Top navigation for the Studio workspace.
 *
 * Keep this component presentational. It should expose workspace controls such
 * as returning to projects, toggling focus mode and toggling the timeline, but
 * deeper editing actions belong in the inspector, panels or canvas components.
 */
export function StudioTopbar({
  project,
  focusMode,
  setFocusMode,
  showTimeline,
  setShowTimeline,
  onBack,
}: StudioTopbarProps) {
  const defaults = defaultsForKind(project.kind);
  const projectSize = `${project.width}×${project.height}`;
  const fps = Number.isFinite(project.fps) ? project.fps : defaults.fps;

  return (
    <header style={s.bar}>
      <Row style={s.left}>
        <StudioButton tone="mini" onClick={onBack} title="Return to projects">
          ← Projects
        </StudioButton>

        <div style={s.titleWrap}>
          <h2 style={s.title}>{project.name || "Untitled project"}</h2>
          <div style={s.sub}>
            {project.kind} · {projectSize} · {fps} fps
          </div>
        </div>
      </Row>

      <Row style={s.right}>
        <span style={s.pill} title="Project is stored locally in IndexedDB">
          <span style={s.dot} /> Local-first
        </span>

        <StudioButton
          tone={focusMode ? "dark" : "soft"}
          onClick={() => setFocusMode((value) => !value)}
          title={focusMode ? "Show Studio panels" : "Hide panels and focus on canvas"}
        >
          {focusMode ? "Panels" : "Focus"}
        </StudioButton>

        <StudioButton
          tone={showTimeline ? "dark" : "soft"}
          onClick={() => setShowTimeline((value) => !value)}
          title={showTimeline ? "Hide timeline" : "Show timeline"}
        >
          Timeline
        </StudioButton>
      </Row>
    </header>
  );
}

export default StudioTopbar;
