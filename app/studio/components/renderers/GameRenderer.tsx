"use client";

import type { CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { studioDb } from "../../../../lib/studio/db";
import type {
  StudioCanvasObject,
  StudioInteraction,
  StudioVariable,
} from "../../../../lib/studio/types";

export interface GameRendererProps {
  object: StudioCanvasObject;
}

const s: Record<string, CSSProperties> = {
  shell: {
    width: "100%",
    height: "100%",
    overflow: "hidden",
    boxSizing: "border-box",
    background: "#ecfeff",
    color: "#155e75",
    display: "flex",
    flexDirection: "column",
    fontFamily:
      "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
  },
  stage: {
    flex: "1 1 auto",
    minHeight: 0,
    position: "relative",
    overflow: "hidden",
    display: "grid",
    placeItems: "center",
    background:
      "radial-gradient(circle at 50% 35%, rgba(34, 211, 238, 0.18), transparent 45%), linear-gradient(135deg, #ecfeff, #cffafe)",
  },
  footer: {
    flex: "0 0 auto",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: "6px 8px",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "rgba(8, 145, 178, 0.2)",
    background: "rgba(255, 255, 255, 0.72)",
    minWidth: 0,
  },
  title: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: 11,
    fontWeight: 950,
    color: "#164e63",
  },
  badge: {
    flex: "0 0 auto",
    borderRadius: 999,
    padding: "3px 7px",
    background: "rgba(8, 145, 178, 0.12)",
    color: "#0e7490",
    fontSize: 10,
    fontWeight: 950,
    whiteSpace: "nowrap",
  },
  iconWrap: {
    position: "relative",
    display: "grid",
    placeItems: "center",
    width: "48%",
    height: "48%",
    minWidth: 42,
    minHeight: 42,
    maxWidth: 150,
    maxHeight: 150,
  },
  entity: {
    width: "64%",
    height: "64%",
    borderRadius: 18,
    display: "grid",
    placeItems: "center",
    background: "#22d3ee",
    color: "#083344",
    boxShadow: "0 18px 40px rgba(8, 145, 178, 0.28)",
    fontWeight: 950,
  },
  physicsRing: {
    position: "absolute",
    inset: "8%",
    borderRadius: 999,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "rgba(8, 145, 178, 0.42)",
    pointerEvents: "none",
  },
  sensorZone: {
    position: "absolute",
    inset: "4%",
    borderRadius: 999,
    background: "rgba(59, 130, 246, 0.12)",
    borderWidth: 2,
    borderStyle: "solid",
    borderColor: "rgba(59, 130, 246, 0.34)",
    pointerEvents: "none",
  },
  controllerPad: {
    width: "78%",
    height: "78%",
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gridTemplateRows: "repeat(3, 1fr)",
    gap: 4,
  },
  controllerButton: {
    borderRadius: 10,
    background: "rgba(15, 23, 42, 0.12)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(15, 23, 42, 0.14)",
    display: "grid",
    placeItems: "center",
    color: "#164e63",
    fontSize: 12,
    fontWeight: 950,
  },
  particleDot: {
    position: "absolute",
    width: 7,
    height: 7,
    borderRadius: 999,
    background: "#f59e0b",
    boxShadow: "0 0 18px rgba(245, 158, 11, 0.65)",
  },
  details: {
    position: "absolute",
    left: 8,
    top: 8,
    right: 8,
    display: "flex",
    gap: 5,
    flexWrap: "wrap",
    pointerEvents: "none",
  },
  chip: {
    borderRadius: 999,
    padding: "3px 6px",
    background: "rgba(255, 255, 255, 0.78)",
    color: "#0e7490",
    fontSize: 9,
    fontWeight: 900,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "rgba(8, 145, 178, 0.14)",
    maxWidth: 130,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
};

export function GameRenderer({ object }: GameRendererProps) {
  if (object.kind === "particle") return <ParticleObject object={object} />;
  if (object.kind === "sensor") return <SensorObject object={object} />;
  if (object.kind === "controller") return <ControllerObject object={object} />;
  if (object.kind === "physicsBody") return <PhysicsBodyObject object={object} />;

  return <EntityObject object={object} />;
}

function EntityObject({ object }: { object: StudioCanvasObject }) {
  const interactions = useObjectInteractions(object);
  const variables = useSceneVariables(object);
  const data = object.gameData;

  return (
    <GameShell
      object={object}
      badge={data?.entityType ?? object.kind}
      chips={[
        data?.entityType ? `type: ${data.entityType}` : object.kind,
        data?.physics ? "physics" : null,
        object.metadata?.collidable ? "collidable" : null,
        object.metadata?.speed != null ? `speed: ${object.metadata.speed}` : null,
        interactions.length ? `${interactions.length} action${interactions.length === 1 ? "" : "s"}` : null,
        variables.length ? `${variables.length} var${variables.length === 1 ? "" : "s"}` : null,
      ]}
    >
      <div style={s.iconWrap}>
        {data?.physics ? <div style={s.physicsRing} /> : null}
        <div
          style={{
            ...s.entity,
            borderRadius: shapeRadius(object),
            background: object.fill ?? spriteColor(object),
            color: object.textStyle?.color ?? "#083344",
            borderWidth: object.stroke ? object.strokeWidth ?? 1 : 0,
            borderStyle: object.stroke ? "solid" : "none",
            borderColor: object.stroke ?? "transparent",
          }}
        >
          <span style={{ fontSize: object.kind === "sprite" ? 30 : 24 }}>
            {object.text || gameIcon(object.kind)}
          </span>
        </div>
      </div>
    </GameShell>
  );
}

function PhysicsBodyObject({ object }: { object: StudioCanvasObject }) {
  const data = object.gameData;
  const mass = object.metadata?.mass ?? object.metadata?.mass ?? 1;
  const gravity = object.metadata?.gravity ?? object.metadata?.gravity ?? true;
  const bodyType = object.metadata?.bodyType ?? object.metadata?.bodyType ?? "dynamic";

  return (
    <GameShell
      object={object}
      badge="physics"
      chips={[
        `mass: ${String(mass)}`,
        `body: ${String(bodyType)}`,
        gravity ? "gravity" : "no gravity",
        object.metadata?.collidable !== false ? "collidable" : "ghost",
      ]}
    >
      <div style={s.iconWrap}>
        <div style={s.physicsRing} />
        <div
          style={{
            ...s.entity,
            borderRadius: shapeRadius(object),
            background: object.fill ?? "#67e8f9",
          }}
        >
          ⬡
        </div>
      </div>
    </GameShell>
  );
}

function SensorObject({ object }: { object: StudioCanvasObject }) {
  const interactions = useObjectInteractions(object);
  const metadata = object.metadata ?? {};
  const range = metadata.range ?? object.metadata?.range ?? "auto";
  const trigger = metadata.trigger ?? "collision";

  return (
    <GameShell
      object={object}
      badge="sensor"
      chips={[`range: ${String(range)}`, `trigger: ${String(trigger)}`, interactions.length ? `${interactions.length} actions` : null]}
    >
      <div style={s.iconWrap}>
        <div style={s.sensorZone} />
        <div
          style={{
            ...s.entity,
            width: "42%",
            height: "42%",
            borderRadius: 999,
            background: object.fill ?? "#3b82f6",
            color: "#ffffff",
          }}
        >
          ⌁
        </div>
      </div>
    </GameShell>
  );
}

function ControllerObject({ object }: { object: StudioCanvasObject }) {
  const metadata = object.metadata ?? {};
  const scheme = metadata.scheme ?? object.metadata?.controllerKind ?? "keyboard";

  return (
    <GameShell
      object={object}
      badge="controller"
      chips={[`scheme: ${String(scheme)}`, metadata.active === false ? "disabled" : "active"]}
    >
      <div style={s.iconWrap}>
        <div style={s.controllerPad}>
          <span />
          <div style={s.controllerButton}>↑</div>
          <span />
          <div style={s.controllerButton}>←</div>
          <div style={{ ...s.controllerButton, background: "#22d3ee" }}>●</div>
          <div style={s.controllerButton}>→</div>
          <span />
          <div style={s.controllerButton}>↓</div>
          <span />
        </div>
      </div>
    </GameShell>
  );
}

function ParticleObject({ object }: { object: StudioCanvasObject }) {
  const count = numberFromUnknown(object.metadata?.count ?? object.metadata?.particleCount, 14);
  const spread = numberFromUnknown(object.metadata?.spread, 70);

  return (
    <GameShell
      object={object}
      badge="particles"
      chips={[`count: ${count}`, `spread: ${spread}`, object.metadata?.loop === false ? "once" : "loop"]}
    >
      <div style={s.iconWrap}>
        {Array.from({ length: Math.min(28, count) }).map((_, index) => {
          const angle = (index / Math.max(1, count)) * Math.PI * 2;
          const radius = 10 + ((index * 13) % spread) / 2;
          return (
            <span
              key={index}
              style={{
                ...s.particleDot,
                left: `calc(50% + ${Math.cos(angle) * radius}px)`,
                top: `calc(50% + ${Math.sin(angle) * radius}px)`,
                background: object.fill ?? palette(index),
              }}
            />
          );
        })}
        <div style={{ ...s.entity, width: 34, height: 34, borderRadius: 999, background: "#f59e0b" }}>
          ✹
        </div>
      </div>
    </GameShell>
  );
}

function GameShell({
  object,
  badge,
  chips,
  children,
}: {
  object: StudioCanvasObject;
  badge: string;
  chips?: Array<string | null | false | undefined>;
  children: React.ReactNode;
}) {
  const activeChips = (chips ?? []).filter(Boolean) as string[];

  return (
    <div style={s.shell}>
      <div style={s.stage}>
        {activeChips.length ? (
          <div style={s.details}>
            {activeChips.slice(0, 5).map((chip, index) => (
              <span key={`${chip}-${index}`} style={s.chip} title={chip}>
                {chip}
              </span>
            ))}
          </div>
        ) : null}

        {children}
      </div>

      <div style={s.footer}>
        <div style={s.title}>{object.name || object.kind}</div>
        <div style={s.badge}>{badge}</div>
      </div>
    </div>
  );
}

function useObjectInteractions(object: StudioCanvasObject) {
  return (
    useLiveQuery<StudioInteraction[]>(async () => {
      if (!object.localId) return [];
      const rows = await studioDb.interactions
        .where("objectId")
        .equals(object.localId)
        .toArray();

      return rows.filter((row) => !row.isDeleted);
    }, [object.localId]) ?? []
  );
}

function useSceneVariables(object: StudioCanvasObject) {
  return (
    useLiveQuery<StudioVariable[]>(async () => {
      if (!object.projectId) return [];
      const rows = await studioDb.variables
        .where("projectId")
        .equals(object.projectId)
        .toArray();

      return rows.filter(
        (row) =>
          !row.isDeleted &&
          (!row.sceneId || !object.sceneId || row.sceneId === object.sceneId),
      );
    }, [object.projectId, object.sceneId]) ?? []
  );
}

function shapeRadius(object: StudioCanvasObject) {
  if (object.kind === "sprite" || object.kind === "entity") return object.borderRadius ?? object.radius ?? 18;
  if (object.shapeData?.shapeKind === "circle" || object.shapeData?.shapeKind === "ellipse") return 999;
  return object.borderRadius ?? object.radius ?? 14;
}

function gameIcon(kind: StudioCanvasObject["kind"]) {
  if (kind === "sprite") return "●";
  if (kind === "entity") return "◆";
  if (kind === "physicsBody") return "⬡";
  if (kind === "sensor") return "⌁";
  if (kind === "controller") return "⌘";
  if (kind === "particle") return "✹";
  return "●";
}

function spriteColor(object: StudioCanvasObject) {
  if (object.kind === "sprite") return "#f59e0b";
  if (object.kind === "entity") return "#22d3ee";
  return "#67e8f9";
}

function numberFromUnknown(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function palette(index: number) {
  const colors = ["#f59e0b", "#22d3ee", "#3b82f6", "#10b981", "#ef4444", "#8b5cf6"];
  return colors[index % colors.length];
}

export default GameRenderer;
