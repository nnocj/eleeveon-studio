"use client";

import type { CSSProperties, ReactNode } from "react";

export type StudioButtonTone = "primary" | "dark" | "ghost" | "soft" | "tiny" | "mini" | "tool" | "toolCompact";

const s = {
  panel: { border: "1px solid rgba(120, 96, 44, 0.16)", borderRadius: 16, background: "rgba(255,255,255,0.92)", boxShadow: "0 10px 30px rgba(17,24,39,0.06)", padding: 12 } as CSSProperties,
  panelHeader: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 10 } as CSSProperties,
  panelTitle: { margin: 0, fontSize: 13, fontWeight: 800, color: "#1f2937" } as CSSProperties,
  panelSubtitle: { marginTop: 2, fontSize: 11, color: "#8a7350" } as CSSProperties,
  row: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } as CSSProperties,
  toolGrid: { display: "grid", gap: 7 } as CSSProperties,
  input: { width: "100%", boxSizing: "border-box", border: "1px solid rgba(120,96,44,.2)", borderRadius: 10, padding: "7px 9px", fontSize: 12, background: "#fff", color: "#111827", outline: "none" } as CSSProperties,
  label: { display: "grid", gap: 4, fontSize: 11, fontWeight: 700, color: "#6b5b3b" } as CSSProperties,
  twoCols: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 8 } as CSSProperties,
  small: { margin: 0, fontSize: 11, color: "#6b7280", lineHeight: 1.45 } as CSSProperties,
  hint: { margin: 0, fontSize: 12, color: "#7c6d55", lineHeight: 1.5 } as CSSProperties,
};

export interface PanelProps { title: string; children: ReactNode; actions?: ReactNode; subtitle?: ReactNode; style?: CSSProperties; bodyStyle?: CSSProperties; }
export function Panel({ title, children, actions, subtitle, style, bodyStyle }: PanelProps) {
  return <section style={{...s.panel, ...style}}><div style={s.panelHeader}><div><h3 style={s.panelTitle}>{title}</h3>{subtitle ? <div style={s.panelSubtitle}>{subtitle}</div> : null}</div>{actions ? <div style={s.row}>{actions}</div> : null}</div><div style={bodyStyle}>{children}</div></section>;
}
export function SectionHeader({ title, count, actions, style }: { title: ReactNode; count?: ReactNode; actions?: ReactNode; style?: CSSProperties }) { return <div style={{...s.panelHeader, marginBottom: 8, ...style}}><h3 style={s.panelTitle}>{title}</h3><div style={s.row}>{actions ?? count}</div></div>; }
export function ToolGrid({ children, columns=2, style }: { children: ReactNode; columns?: number; style?: CSSProperties }) { return <div style={{...s.toolGrid, gridTemplateColumns:`repeat(${columns}, minmax(0,1fr))`, ...style}}>{children}</div>; }
export function ToolButton({ label, onClick, disabled, title, style }: { label: ReactNode; onClick?:()=>void; disabled?: boolean; title?: string; style?: CSSProperties }) { return <button type="button" title={title} disabled={disabled} style={{...buttonStyleForTone('toolCompact'), opacity:disabled ? 0.55 : 1, cursor:disabled?'not-allowed':'pointer', ...style}} onClick={onClick}>+ {label}</button>; }
export function StudioButton({ children, tone='soft', onClick, disabled, title, type='button', style }: { children: ReactNode; tone?: StudioButtonTone; onClick?:()=>void; disabled?:boolean; title?:string; type?:"button"|"submit"|"reset"; style?:CSSProperties }) { return <button type={type} title={title} disabled={disabled} onClick={onClick} style={{...buttonStyleForTone(tone), opacity:disabled ? 0.55 : 1, cursor:disabled?'not-allowed':'pointer', ...style}}>{children}</button>; }
export function FieldLabel({ children, style }: { children: ReactNode; style?: CSSProperties }) { return <label style={{...s.label, ...style}}>{children}</label>; }
export function TextField({ label, value, onChange, placeholder, type='text', disabled }: { label:string; value:string; onChange:(value:string)=>void; placeholder?:string; type?:string; disabled?:boolean }) { return <FieldLabel>{label}<input style={s.input} type={type} value={value} placeholder={placeholder} disabled={disabled} onChange={(e)=>onChange(e.currentTarget.value)} /></FieldLabel>; }
export function TextAreaField({ label, value, onChange, placeholder, minHeight=64, disabled }: { label:string; value:string; onChange:(value:string)=>void; placeholder?:string; minHeight?:number; disabled?:boolean }) { return <FieldLabel>{label}<textarea style={{...s.input,minHeight,resize:'vertical'}} value={value} placeholder={placeholder} disabled={disabled} onChange={(e)=>onChange(e.currentTarget.value)} /></FieldLabel>; }
export function NumberField({ label, value, step=1, min, max, disabled, onChange }: { label:string; value:number; step?:number; min?:number; max?:number; disabled?:boolean; onChange:(value:number)=>void }) { return <FieldLabel>{label}<input style={s.input} type="number" step={step} min={min} max={max} value={Number.isFinite(value)?value:0} disabled={disabled} onChange={(e)=>onChange(Number(e.currentTarget.value))} /></FieldLabel>; }
export function SelectField<TValue extends string>({ label, value, options, disabled, onChange }: { label:string; value:TValue; options:Array<{value:TValue; label:ReactNode}>; disabled?:boolean; onChange:(value:TValue)=>void }) { return <FieldLabel>{label}<select style={s.input} value={value} disabled={disabled} onChange={(e)=>onChange(e.currentTarget.value as TValue)}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></FieldLabel>; }
export function TwoColumnFields({ children, style }: { children:ReactNode; style?:CSSProperties }) { return <div style={{...s.twoCols,...style}}>{children}</div>; }
export function Row({ children, style }: { children:ReactNode; style?:CSSProperties }) { return <div style={{...s.row,...style}}>{children}</div>; }
export function SmallText({ children, style }: { children:ReactNode; style?:CSSProperties }) { return <p style={{...s.small,...style}}>{children}</p>; }
export function HintText({ children, style }: { children:ReactNode; style?:CSSProperties }) { return <p style={{...s.hint,...style}}>{children}</p>; }
function buttonStyleForTone(tone: StudioButtonTone): CSSProperties {
 const base:CSSProperties={border:0,borderRadius:999,padding:"7px 10px",fontSize:11,fontWeight:800,whiteSpace:"nowrap"};
 if(tone==='primary') return {...base,background:"#f59e0b",color:"#111827"};
 if(tone==='dark') return {...base,background:"#111827",color:"#fff"};
 if(tone==='ghost') return {...base,background:"transparent",color:"#7c2d12",border:"1px solid rgba(124,45,18,.18)"};
 if(tone==='tiny') return {...base,padding:"4px 7px",fontSize:10,background:"#f3f4f6",color:"#374151"};
 if(tone==='mini') return {...base,padding:"5px 8px",fontSize:10,background:"#f9fafb",color:"#4b5563",border:"1px solid #e5e7eb"};
 if(tone==='tool'||tone==='toolCompact') return {...base,width:"100%",borderRadius:12,textAlign:"left",background:"#fff7ed",color:"#7c2d12",border:"1px solid rgba(245,158,11,.18)",padding:tone==='tool'?"10px":"8px"};
 return {...base,background:"#f6f2ea",color:"#4b3b22"};
}
export const studioPanelStyles = s;
