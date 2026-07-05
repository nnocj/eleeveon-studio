"use client";
import { STUDIO_MODULES } from "../../../../lib/studio/modules";
import type { StudioModule, StudioProject } from "../../../../lib/studio/types";
import { Panel, SmallText } from "./StudioPanels";
export interface StudioModulesPanelProps { project?: StudioProject|null; compact?: boolean; }
export function StudioModulesPanel({compact=false}:StudioModulesPanelProps){const modules=STUDIO_MODULES.filter(m=>m.enabled); return <Panel title="Modules" subtitle={`${modules.length} available`}><div style={{display:"grid",gap:7}}>{modules.slice(0,compact?10:30).map(m=><ModuleCard key={m.id} module={m}/>)}</div></Panel>}
function ModuleCard({module}:{module:StudioModule}){return <div style={{border:"1px solid #e5e7eb",background:"#fff",borderRadius:12,padding:8}}><div style={{fontSize:12,fontWeight:900}}>{module.label}</div><SmallText>{module.description}</SmallText></div>}
export default StudioModulesPanel;
