"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  createKeyframe,
  createSimpleObjectAnimation,
  createTimelineItem,
  createTimelineTrack,
  getSceneAnimationSummary,
  listAnimations,
  listKeyframes,
  listTimelineItems,
  listTimelineTracks,
  sampleSceneAnimations,
  softDeleteKeyframe,
  softDeleteTimelineItem,
  softDeleteTimelineTrack,
  updateKeyframe,
  updateTimelineItem,
  updateTimelineTrack,
} from "../../../lib/studio/local";
import type {
  StudioCanvasObject,
  StudioKeyframe,
  StudioScene,
  StudioTimelineItem,
  StudioTimelineTrack,
} from "../../../lib/studio/types";
import {
  NumberField,
  Panel,
  Row,
  SelectField,
  StudioButton,
  TextField,
} from "./panels/StudioPanels";

export interface StudioTimelineProps {
  projectId: string;
  scene: StudioScene;
  objects: StudioCanvasObject[];
  selectedObject: StudioCanvasObject | null;
  artboardId?: string | null;
  onChange?: () => void | Promise<void>;
}

type Property = NonNullable<StudioTimelineItem["property"]>;
type Easing = NonNullable<StudioTimelineItem["easing"]>;
type AnimationValue = string | number;

const PROPERTIES: Property[] = [
  "x",
  "y",
  "width",
  "height",
  "opacity",
  "scale",
  "rotation",
  "fill",
  "stroke",
  "fontSize",
  "shadow",
  "path",
  "camera",
  "velocity",
  "chartData",
  "sheetRange",
];

const EASINGS: Easing[] = ["linear", "easeIn", "easeOut", "easeInOut"];

const s: Record<string, CSSProperties> = {
  shell: {
    height: "100%",
    minHeight: 0,
    display: "grid",
    gridTemplateColumns: "260px minmax(0,1fr)",
    gap: 8,
  },
  left: {
    minHeight: 0,
    overflow: "auto",
    display: "grid",
    gap: 8,
    alignContent: "start",
  },
  right: {
    minHeight: 0,
    overflow: "auto",
    display: "grid",
    gap: 8,
    alignContent: "start",
  },
  card: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    background: "#fff",
    padding: 8,
    display: "grid",
    gap: 7,
  },
  title: {
    fontSize: 11,
    fontWeight: 950,
    color: "#111827",
  },
  sub: {
    fontSize: 10,
    fontWeight: 800,
    color: "#94a3b8",
  },
  track: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    background: "#fff",
    overflow: "hidden",
  },
  trackHead: {
    display: "flex",
    justifyContent: "space-between",
    gap: 8,
    padding: "6px 8px",
    background: "#f8fafc",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "#e5e7eb",
  },
  lane: {
    position: "relative",
    height: 42,
    background:
      "repeating-linear-gradient(to right,#fff 0,#fff 39px,#f1f5f9 40px)",
    overflow: "hidden",
  },
  item: {
    position: "absolute",
    top: 8,
    height: 26,
    borderRadius: 8,
    background: "#f59e0b",
    color: "#111827",
    fontSize: 10,
    fontWeight: 900,
    display: "grid",
    placeItems: "center",
    overflow: "hidden",
    padding: "0 6px",
    boxSizing: "border-box",
    cursor: "pointer",
    borderWidth: 0,
  },
  key: {
    width: 10,
    height: 10,
    transform: "rotate(45deg)",
    background: "#2563eb",
    position: "absolute",
    top: 16,
    borderRadius: 2,
    borderWidth: 0,
    cursor: "pointer",
  },
  empty: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
    background: "#f8fafc",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 900,
    textAlign: "center",
  },
};

export function StudioTimeline({
  projectId,
  scene,
  objects,
  selectedObject,
  artboardId,
  onChange,
}: StudioTimelineProps) {
  const [trackName, setTrackName] = useState("Track");
  const [property, setProperty] = useState<Property>("x");
  const [startMs, setStartMs] = useState(0);
  const [durationMs, setDurationMs] = useState(1000);
  const [fromValue, setFromValue] = useState("0");
  const [toValue, setToValue] = useState("100");
  const [easing, setEasing] = useState<Easing>("linear");
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

  const tracks =
    useLiveQuery(
      () => listTimelineTracks(scene.localId, artboardId ?? null),
      [scene.localId, artboardId],
    ) ?? [];

  const items =
    useLiveQuery(
      () => listTimelineItems({ sceneId: scene.localId }),
      [scene.localId],
    ) ?? [];

  const animations =
    useLiveQuery(
      () =>
        listAnimations({
          sceneId: scene.localId,
          objectId: selectedObject?.localId ?? null,
        }),
      [scene.localId, selectedObject?.localId],
    ) ?? [];

  const keyframes =
    useLiveQuery(
      () =>
        selectedObject
          ? listKeyframes({
              sceneId: scene.localId,
              objectId: selectedObject.localId,
            })
          : Promise.resolve([]),
      [scene.localId, selectedObject?.localId],
    ) ?? [];

  const summary = useLiveQuery(
    () => getSceneAnimationSummary(scene.localId),
    [scene.localId],
  );

  const scopedItems = useMemo(() => {
    if (!artboardId) return items;
    const trackIds = new Set(tracks.map((track) => track.localId));
    return items.filter((item) => trackIds.has(item.trackId));
  }, [artboardId, items, tracks]);

  const duration = Math.max(
    scene.durationMs ?? 5000,
    ...scopedItems.map((item) => item.startMs + item.durationMs),
    ...keyframes.map((key) => key.timeMs),
    1000,
  );

  const itemsByTrack = useMemo(
    () =>
      scopedItems.reduce<Record<string, StudioTimelineItem[]>>((acc, item) => {
        (acc[item.trackId] ??= []).push(item);
        return acc;
      }, {}),
    [scopedItems],
  );

  async function changed() {
    await onChange?.();
  }

  async function addTrack() {
    const track = await createTimelineTrack({
      projectId,
      sceneId: scene.localId,
      artboardId: artboardId ?? null,
      name: trackName || `Track ${tracks.length + 1}`,
    });

    setSelectedTrackId(track.localId);
    await changed();
  }

  async function addItem() {
    const trackId = selectedTrackId ?? tracks[0]?.localId;
    if (!trackId) return;

    await createTimelineItem({
      projectId,
      sceneId: scene.localId,
      trackId,
      objectId: selectedObject?.localId ?? null,
      label: selectedObject?.name ?? property,
      startMs,
      durationMs,
      property,
      fromValue: parseAnimationValue(fromValue),
      toValue: parseAnimationValue(toValue),
      easing,
    });

    await changed();
  }

  async function addKeyframe(timeMs: number, value: string) {
    if (!selectedObject) return;

    await createKeyframe({
      projectId,
      sceneId: scene.localId,
      objectId: selectedObject.localId,
      property,
      timeMs,
      value: parseAnimationValue(value),
      easing,
    });

    await changed();
  }

  async function quickAnimation() {
    if (!selectedObject) return;

    await createSimpleObjectAnimation({
      projectId,
      sceneId: scene.localId,
      objectId: selectedObject.localId,
      property,
      fromValue: parseAnimationValue(fromValue),
      toValue: parseAnimationValue(toValue),
      durationMs,
      easing,
    });

    await changed();
  }

  async function previewSamples() {
    const samples = await sampleSceneAnimations({
      sceneId: scene.localId,
      timeMs: startMs,
    });

    console.log("Animation samples", samples);
  }

  return (
    <div style={s.shell}>
      <aside style={s.left}>
        <Panel
          title="Timeline"
          subtitle={`${tracks.length} tracks · ${scopedItems.length} items`}
        >
          <div style={s.card}>
            <TextField
              label="Track name"
              value={trackName}
              onChange={setTrackName}
            />
            <StudioButton tone="dark" onClick={addTrack}>
              Add track
            </StudioButton>
          </div>

          <div style={s.card}>
            <SelectField
              label="Property"
              value={property}
              onChange={(value) => setProperty(value as Property)}
              options={PROPERTIES.map((p) => ({ value: p, label: p }))}
            />
            <NumberField label="Start ms" value={startMs} onChange={setStartMs} />
            <NumberField
              label="Duration ms"
              value={durationMs}
              onChange={setDurationMs}
            />
            <TextField label="From" value={fromValue} onChange={setFromValue} />
            <TextField label="To" value={toValue} onChange={setToValue} />
            <SelectField
              label="Easing"
              value={easing}
              onChange={(value) => setEasing(value as Easing)}
              options={EASINGS.map((item) => ({ value: item, label: item }))}
            />
            <Row>
              <StudioButton tone="tiny" onClick={addItem} disabled={!tracks.length}>
                Add item
              </StudioButton>
              <StudioButton
                tone="tiny"
                onClick={quickAnimation}
                disabled={!selectedObject}
              >
                Quick anim
              </StudioButton>
              <StudioButton tone="tiny" onClick={previewSamples}>
                Sample
              </StudioButton>
            </Row>
          </div>

          <div style={s.card}>
            <div style={s.title}>Summary</div>
            <div style={s.sub}>
              {summary
                ? `${summary.tracks} tracks · ${summary.timelineItems} items · ${summary.animations} animations · ${summary.keyframes} keyframes`
                : "Loading summary..."}
            </div>
            <div style={s.sub}>
              {objects.length} objects · {summary?.animatedObjects ?? 0} animated
            </div>
          </div>
        </Panel>
      </aside>

      <main style={s.right}>
        {tracks.length ? (
          tracks.map((track) => (
            <TrackRow
              key={track.localId}
              track={track}
              items={itemsByTrack[track.localId] ?? []}
              duration={duration}
              selected={selectedTrackId === track.localId}
              onSelect={() => setSelectedTrackId(track.localId)}
              onDelete={async () => {
                await softDeleteTimelineTrack(track.localId);
                await changed();
              }}
              onUpdate={async (updates) => {
                await updateTimelineTrack(track.localId, updates);
                await changed();
              }}
              onDeleteItem={async (item) => {
                await softDeleteTimelineItem(item.localId);
                await changed();
              }}
              onUpdateItem={async (item, updates) => {
                await updateTimelineItem(item.localId, updates);
                await changed();
              }}
            />
          ))
        ) : (
          <div style={s.empty}>No tracks yet. Add a track to begin animating.</div>
        )}

        {selectedObject ? (
          <section style={s.card}>
            <div style={s.title}>Keyframes for {selectedObject.name}</div>
            <Row>
              <StudioButton
                tone="tiny"
                onClick={() => addKeyframe(startMs, fromValue)}
              >
                Add keyframe
              </StudioButton>
            </Row>

            {keyframes.map((keyframe) => (
              <KeyframeRow
                key={keyframe.localId}
                keyframe={keyframe}
                duration={duration}
                onDelete={async () => {
                  await softDeleteKeyframe(keyframe.localId);
                  await changed();
                }}
                onUpdate={async (updates) => {
                  await updateKeyframe(keyframe.localId, updates);
                  await changed();
                }}
              />
            ))}
          </section>
        ) : null}

        {animations.map((animation) => (
          <section key={animation.localId} style={s.card}>
            <Row>
              <div>
                <div style={s.title}>{animation.name}</div>
                <div style={s.sub}>
                  {animation.durationMs}ms · {animation.loop ? "loop" : "once"}
                </div>
              </div>
            </Row>
          </section>
        ))}
      </main>
    </div>
  );
}

function TrackRow({
  track,
  items,
  duration,
  selected,
  onSelect,
  onDelete,
  onUpdate,
  onDeleteItem,
  onUpdateItem,
}: {
  track: StudioTimelineTrack;
  items: StudioTimelineItem[];
  duration: number;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onUpdate: (updates: Partial<StudioTimelineTrack>) => void;
  onDeleteItem: (item: StudioTimelineItem) => void;
  onUpdateItem: (
    item: StudioTimelineItem,
    updates: Partial<StudioTimelineItem>,
  ) => void;
}) {
  return (
    <section
      style={{
        ...s.track,
        borderColor: selected ? "#f59e0b" : "#e5e7eb",
      }}
    >
      <button
        type="button"
        onClick={onSelect}
        style={{
          ...s.trackHead,
          width: "100%",
          borderWidth: 0,
          textAlign: "left",
          cursor: "pointer",
        }}
      >
        <strong style={s.title}>{track.name}</strong>
        <span style={s.sub}>
          {track.muted ? "muted" : "active"} ·{" "}
          {track.locked ? "locked" : "unlocked"}
        </span>
      </button>

      <div style={s.lane}>
        {items.map((item) => (
          <button
            key={item.localId}
            type="button"
            title={item.label}
            style={{
              ...s.item,
              left: `${(item.startMs / duration) * 100}%`,
              width: `${Math.max(3, (item.durationMs / duration) * 100)}%`,
            }}
            onClick={() =>
              onUpdateItem(item, {
                startMs: Math.max(0, item.startMs + 100),
              })
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      <Row style={{ padding: 6 }}>
        <StudioButton tone="tiny" onClick={() => onUpdate({ muted: !track.muted })}>
          {track.muted ? "Unmute" : "Mute"}
        </StudioButton>
        <StudioButton tone="tiny" onClick={() => onUpdate({ locked: !track.locked })}>
          {track.locked ? "Unlock" : "Lock"}
        </StudioButton>
        <StudioButton tone="tiny" onClick={onDelete}>
          Delete
        </StudioButton>
        {items[0] ? (
          <StudioButton tone="tiny" onClick={() => onDeleteItem(items[0])}>
            Delete first item
          </StudioButton>
        ) : null}
      </Row>
    </section>
  );
}

function KeyframeRow({
  keyframe,
  duration,
  onDelete,
  onUpdate,
}: {
  keyframe: StudioKeyframe;
  duration: number;
  onDelete: () => void;
  onUpdate: (updates: Partial<StudioKeyframe>) => void;
}) {
  return (
    <div style={{ ...s.lane, height: 34 }}>
      <button
        type="button"
        style={{
          ...s.key,
          left: `${(keyframe.timeMs / duration) * 100}%`,
        }}
        onClick={() => onUpdate({ timeMs: keyframe.timeMs + 100 })}
        title={`${keyframe.property}: ${String(keyframe.value)}`}
      />
      <Row style={{ padding: 6, marginLeft: 20 }}>
        <span style={s.sub}>
          {keyframe.timeMs}ms · {keyframe.property}
        </span>
        <StudioButton tone="tiny" onClick={onDelete}>
          Delete
        </StudioButton>
      </Row>
    </div>
  );
}

function parseAnimationValue(value: string): AnimationValue {
  const trimmed = value.trim();
  const numeric = Number(trimmed);

  if (trimmed !== "" && Number.isFinite(numeric)) return numeric;

  return trimmed;
}

export default StudioTimeline;
