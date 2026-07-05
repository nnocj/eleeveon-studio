
"use client";

/**This renderer is designed as the foundation for your simulation engine and already includes:

Simulation parameters panel
Live project variable viewer (from Dexie)
Runtime preview panel
Support for simulation metadata stored on object.metadata
A clean layout that can later be extended with:
Physics simulations
Mechanical simulations
Electronic circuit simulations
Fluid dynamics
Traffic simulations
AI agent simulations
Robotics simulations
Process flow simulations
Educational science simulations
Engineering visualizations

This fits the direction of your lib architecture without assuming fields that may not exist in your current types. */

import type { CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type {
  StudioCanvasObject,
  StudioVariable,
} from "../../../../lib/studio/types";

export interface SimulationRendererProps {
  object: StudioCanvasObject;
}

const s: Record<string, CSSProperties> = {
  shell: {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    boxSizing: "border-box",
    background: "#f8fafc",
    fontFamily: "Inter, system-ui, sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 10px",
    borderBottom: "1px solid #e2e8f0",
    background: "#fff",
  },
  title: {fontSize:12,fontWeight:900,color:"#0f172a"},
  badge: {
    padding:"3px 8px",
    borderRadius:999,
    background:"#dbeafe",
    color:"#1d4ed8",
    fontSize:10,
    fontWeight:900,
  },
  body:{
    flex:1,
    display:"grid",
    gridTemplateColumns:"1fr 1fr",
    gap:8,
    padding:8,
    overflow:"hidden",
    boxSizing:"border-box",
  },
  panel:{
    border:"1px solid #e2e8f0",
    borderRadius:10,
    background:"#fff",
    overflow:"hidden",
  },
  panelTitle:{
    padding:"6px 8px",
    background:"#f8fafc",
    borderBottom:"1px solid #e2e8f0",
    fontSize:10,
    fontWeight:900,
    color:"#64748b",
    textTransform:"uppercase",
  },
  panelBody:{
    padding:8,
    fontSize:11,
    overflow:"auto",
    height:"calc(100% - 30px)",
    boxSizing:"border-box",
  },
  row:{
    display:"flex",
    justifyContent:"space-between",
    gap:8,
    marginBottom:6,
    borderBottom:"1px dashed #e5e7eb",
    paddingBottom:4,
  },
  sim:{
    display:"grid",
    placeItems:"center",
    height:"100%",
    background:"linear-gradient(135deg,#ecfeff,#dbeafe)",
    color:"#0f172a",
    fontWeight:900,
    fontSize:14,
    textAlign:"center",
    padding:12,
    boxSizing:"border-box",
  }
};

export function SimulationRenderer({object}:SimulationRendererProps){

  const variables = useLiveQuery<StudioVariable[]>(async()=>{
    if(!object.projectId) return [];
    const rows = await studioDb.variables.where("projectId").equals(object.projectId).toArray();
    return rows.filter(v=>!v.isDeleted);
  },[object.projectId]) ?? [];

  const meta = object.metadata ?? {};

  return (
    <div style={s.shell}>
      <div style={s.header}>
        <div style={s.title}>{object.name || "Simulation"}</div>
        <div style={s.badge}>Simulation</div>
      </div>

      <div style={s.body}>
        <section style={s.panel}>
          <div style={s.panelTitle}>Parameters</div>
          <div style={s.panelBody}>
            <Row k="Mode" v={String(meta.mode ?? "standard")} />
            <Row k="Time Step" v={String(meta.timeStep ?? "16 ms")} />
            <Row k="Speed" v={String(meta.speed ?? "1x")} />
            <Row k="Iterations" v={String(meta.iterations ?? 60)} />
            <Row k="Paused" v={String(meta.paused ?? false)} />
          </div>
        </section>

        <section style={s.panel}>
          <div style={s.panelTitle}>Variables</div>
          <div style={s.panelBody}>
            {variables.length===0 ? "No simulation variables." :
              variables.slice(0,10).map(v=>(
                <Row key={v.localId} k={v.name} v={String(v.value ?? "—")} />
              ))
            }
          </div>
        </section>

        <section style={{...s.panel,gridColumn:"1 / -1"}}>
          <div style={s.panelTitle}>Simulation Preview</div>
          <div style={s.sim}>
            <div>
              <div style={{fontSize:42}}>⚙️</div>
              <div>Simulation Runtime Preview</div>
              <div style={{marginTop:8,fontSize:11,fontWeight:700,color:"#475569"}}>
                Connect this object to your physics, game, AI or engineering runtime.
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function Row({k,v}:{k:string;v:string}){
  return(
    <div style={s.row}>
      <strong>{k}</strong>
      <span>{v}</span>
    </div>
  );
}

export default SimulationRenderer;
