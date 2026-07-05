"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  createInteraction,
  duplicateInteraction,
  listInteractions,
  softDeleteInteraction,
  summarizeInteraction,
  updateInteraction,
} from "../../../../lib/studio/local";
import type {
  StudioCanvasObject,
  StudioInteraction,
  StudioInteractionAction,
  StudioInteractionTrigger,
  StudioScene,
} from "../../../../lib/studio/types";
import {
  NumberField,
  Panel,
  Row,
  SelectField,
  StudioButton,
  TextField,
} from "./StudioPanels";

export interface StudioInteractionPanelProps {
  projectId: string;
  scene: StudioScene;
  object: StudioCanvasObject | null;
  scenes: StudioScene[];
  objects: StudioCanvasObject[];
}

const TRIGGERS: StudioInteractionTrigger[] = [
  "click",
  "doubleClick",
  "hover",
  "focus",
  "blur",
  "change",
  "sceneStart",
  "sceneEnd",
  "time",
  "tick",
  "collision",
  "keyDown",
  "keyUp",
  "pointerDown",
  "pointerMove",
  "pointerUp",
  "drag",
  "drop",
  "variableChange",
  "cellChange",
  "formulaCalculated",
  "codeRun",
  "codePassed",
  "codeFailed",
];

const ACTIONS: StudioInteractionAction[] = [
  "goToScene",
  "showObject",
  "hideObject",
  "toggleObject",
  "moveObject",
  "rotateObject",
  "scaleObject",
  "playAnimation",
  "pauseAnimation",
  "playAudio",
  "pauseAudio",
  "setVariable",
  "incrementVariable",
  "decrementVariable",
  "submitQuiz",
  "openUrl",
  "downloadFile",
  "restartScene",
  "runCode",
  "resetCode",
  "showConsole",
  "hideConsole",
  "calculateSheet",
  "calculateTable",
  "filterTable",
  "sortTable",
  "updateChart",
  "spawnEntity",
  "destroyEntity",
  "setPhysics",
  "runCommand",
];

const s: Record<string, CSSProperties> = {
  grid: {
    display: "grid",
    gap: 10,
  },
  card: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 14,
    background: "#fff",
    padding: 10,
    display: "grid",
    gap: 8,
  },
  title: {
    fontSize: 12,
    fontWeight: 950,
    color: "#111827",
  },
  sub: {
    fontSize: 10,
    fontWeight: 800,
    color: "#94a3b8",
    lineHeight: 1.35,
  },
  textarea: {
    width: "100%",
    minHeight: 56,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#e5e7eb",
    borderRadius: 10,
    padding: 8,
    fontSize: 11,
    boxSizing: "border-box",
  },
  badge: {
    borderRadius: 999,
    padding: "3px 7px",
    background: "#f1f5f9",
    color: "#64748b",
    fontSize: 9,
    fontWeight: 950,
  },
};

export function StudioInteractionPanel({
  projectId,
  scene,
  object,
  scenes,
  objects,
}: StudioInteractionPanelProps) {
  const [scope, setScope] = useState<"object" | "scene">("object");
  const [trigger, setTrigger] = useState<StudioInteractionTrigger>("click");
  const [action, setAction] = useState<StudioInteractionAction>("goToScene");
  const [targetSceneId, setTargetSceneId] = useState<string>(
    scenes[0]?.localId ?? "",
  );
  const [targetObjectId, setTargetObjectId] = useState<string>(
    objects[0]?.localId ?? "",
  );
  const [variableName, setVariableName] = useState("score");
  const [value, setValue] = useState("1");
  const [url, setUrl] = useState("https://example.com");
  const [timeMs, setTimeMs] = useState(0);
  const [commandId, setCommandId] = useState("command");
  const [metadataText, setMetadataText] = useState("{}");

  const interactions =
    useLiveQuery<StudioInteraction[]>(
      () =>
        listInteractions({
          projectId,
          sceneId: scene.localId,
          objectId: scope === "object" ? object?.localId ?? null : null,
        }),
      [projectId, scene.localId, object?.localId, scope],
    ) ?? [];

  const actionNeeds = useMemo(() => actionRequirements(action), [action]);

  async function addInteraction() {
    await createInteraction({
      projectId,
      sceneId: scene.localId,
      objectId: scope === "object" ? object?.localId ?? null : null,
      trigger,
      action,
      targetSceneId: actionNeeds.scene ? targetSceneId || null : null,
      targetObjectId: actionNeeds.object ? targetObjectId || null : null,
      variableName: actionNeeds.variable ? variableName || null : null,
      value: actionNeeds.value ? parseValue(value) : null,
      url: actionNeeds.url ? url : null,
      timeMs: trigger === "time" || actionNeeds.time ? timeMs : null,
      commandId: actionNeeds.command ? commandId || null : null,
      metadata: parseMetadata(metadataText),
    });
  }

  async function change(
    interaction: StudioInteraction,
    updates: Partial<StudioInteraction>,
  ) {
    await updateInteraction(interaction.localId, updates);
  }

  return (
    <Panel
      title="Interactions"
      subtitle={object ? `Selected: ${object.name}` : "Scene-level actions"}
      bodyStyle={s.grid}
    >
      <section style={s.card}>
        <Row>
          <StudioButton
            tone={scope === "object" ? "dark" : "mini"}
            onClick={() => setScope("object")}
            disabled={!object}
          >
            Object
          </StudioButton>
          <StudioButton
            tone={scope === "scene" ? "dark" : "mini"}
            onClick={() => setScope("scene")}
          >
            Scene
          </StudioButton>
        </Row>

        <SelectField
          label="Trigger"
          value={trigger}
          onChange={(next) => setTrigger(next as StudioInteractionTrigger)}
          options={TRIGGERS.map((item) => ({ value: item, label: item }))}
        />

        <SelectField
          label="Action"
          value={action}
          onChange={(next) => setAction(next as StudioInteractionAction)}
          options={ACTIONS.map((item) => ({ value: item, label: item }))}
        />

        {actionNeeds.scene ? (
          <SelectField
            label="Target scene"
            value={targetSceneId}
            onChange={setTargetSceneId}
            options={scenes.map((item) => ({
              value: item.localId,
              label: item.name,
            }))}
          />
        ) : null}

        {actionNeeds.object ? (
          <SelectField
            label="Target object"
            value={targetObjectId}
            onChange={setTargetObjectId}
            options={objects.map((item) => ({
              value: item.localId,
              label: item.name || item.kind,
            }))}
          />
        ) : null}

        {actionNeeds.variable ? (
          <TextField
            label="Variable"
            value={variableName}
            onChange={setVariableName}
          />
        ) : null}

        {actionNeeds.value ? (
          <TextField label="Value" value={value} onChange={setValue} />
        ) : null}

        {actionNeeds.url ? (
          <TextField label="URL" value={url} onChange={setUrl} />
        ) : null}

        {trigger === "time" || actionNeeds.time ? (
          <NumberField label="Time ms" value={timeMs} onChange={setTimeMs} />
        ) : null}

        {actionNeeds.command ? (
          <TextField
            label="Command"
            value={commandId}
            onChange={setCommandId}
          />
        ) : null}

        <label
          style={{
            display: "grid",
            gap: 4,
            fontSize: 11,
            fontWeight: 800,
            color: "#64748b",
          }}
        >
          Metadata JSON
          <textarea
            value={metadataText}
            onChange={(event) => setMetadataText(event.currentTarget.value)}
            style={s.textarea}
          />
        </label>

        <StudioButton
          tone="dark"
          onClick={addInteraction}
          disabled={scope === "object" && !object}
        >
          Add interaction
        </StudioButton>
      </section>

      {interactions.map((interaction: StudioInteraction) => (
        <section key={interaction.localId} style={s.card}>
          <Row>
            <div>
              <div style={s.title}>{summarizeInteraction(interaction).label}</div>
              <div style={s.sub}>
                {interaction.objectId ? "Object" : "Scene"} ·{" "}
                {interaction.localId}
              </div>
            </div>
            <span style={s.badge}>{interaction.trigger}</span>
          </Row>

          <Row>
            <StudioButton
              tone="tiny"
              onClick={() =>
                change(interaction, {
                  trigger: nextOf(TRIGGERS, interaction.trigger),
                })
              }
            >
              Next trigger
            </StudioButton>

            <StudioButton
              tone="tiny"
              onClick={() =>
                change(interaction, {
                  action: nextOf(ACTIONS, interaction.action),
                })
              }
            >
              Next action
            </StudioButton>

            <StudioButton
              tone="tiny"
              onClick={() => duplicateInteraction(interaction.localId)}
            >
              Copy
            </StudioButton>

            <StudioButton
              tone="tiny"
              onClick={() => softDeleteInteraction(interaction.localId)}
            >
              Delete
            </StudioButton>
          </Row>
        </section>
      ))}
    </Panel>
  );
}

function actionRequirements(action: StudioInteractionAction) {
  return {
    scene: ["goToScene", "restartScene"].includes(action),
    object: [
      "showObject",
      "hideObject",
      "toggleObject",
      "moveObject",
      "rotateObject",
      "scaleObject",
      "playAnimation",
      "playAudio",
      "pauseAudio",
      "spawnEntity",
      "destroyEntity",
      "setPhysics",
      "updateChart",
    ].includes(action),
    variable: [
      "setVariable",
      "incrementVariable",
      "decrementVariable",
    ].includes(action),
    value: [
      "setVariable",
      "incrementVariable",
      "decrementVariable",
      "moveObject",
      "rotateObject",
      "scaleObject",
      "setPhysics",
    ].includes(action),
    url: ["openUrl", "downloadFile"].includes(action),
    time: ["playAnimation", "moveObject", "rotateObject"].includes(action),
    command: action === "runCommand",
  };
}

function parseValue(value: string) {
  const numeric = Number(value);

  if (Number.isFinite(numeric) && value.trim() !== "") return numeric;
  if (value === "true") return true;
  if (value === "false") return false;

  return value;
}

function parseMetadata(text: string) {
  try {
    const data = JSON.parse(text);

    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function nextOf<T extends string>(list: T[], current: T): T {
  const index = list.indexOf(current);
  return list[(index + 1) % list.length] ?? list[0];
}

export default StudioInteractionPanel;
