"use client";
import type { StudioProject, StudioScene } from "../../../lib/studio/types";
import { Panel, SmallText } from "./StudioPanels";
export interface StudioLayoutPanelProps { project: StudioProject; scene: StudioScene; }
export function StudioLayoutPanel({project,scene}:StudioLayoutPanelProps){return <Panel title="Layout" subtitle={project.kind}><SmallText>{scene.name}: {scene.width}×{scene.height}. Layout controls now live in Inspector to keep the workspace compact.</SmallText></Panel>}
export default StudioLayoutPanel;
