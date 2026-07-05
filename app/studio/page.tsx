"use client";

import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getProject, listProjects } from "../../lib/studio/local";
import type { StudioProject } from "../../lib/studio/types";
import { StudioDashboard } from "./components/StudioDashboard";
import { StudioWorkspace } from "./components/StudioWorkspace";

/**
 * Eleeveon Studio page shell.
 *
 * This page should stay small:
 * - restore the last opened local project
 * - load the project dashboard from Dexie
 * - open the full StudioWorkspace when a project is selected
 * - recover safely if a saved project was deleted/missing
 *
 * Scenes, artboards, layers, objects, panels, assets, timeline and IDE state
 * are handled inside StudioWorkspace and the panel components.
 */
const ACTIVE_PROJECT_STORAGE_KEY = "eleeveon-studio.activeProjectId";

type PageStatus = "booting" | "ready" | "recovering";

const shellStyle: CSSProperties = {
  minHeight: "100vh",
  color: "#111827",
  overflowX: "hidden",
  overflowY: "hidden",
  backgroundColor: "#f8fafc",
  backgroundImage:
    "linear-gradient(135deg, #fffaf0 0%, #f8fafc 45%, #eef2ff 100%)",
};

const centerStyle: CSSProperties = {
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  padding: 24,
  boxSizing: "border-box",
};

const noticeStyle: CSSProperties = {
  width: "min(480px, 100%)",
  borderWidth: 1,
  borderStyle: "solid",
  borderColor: "rgba(148, 163, 184, 0.35)",
  borderRadius: 24,
  backgroundColor: "rgba(255, 255, 255, 0.9)",
  boxShadow: "0 24px 80px rgba(15, 23, 42, 0.12)",
  padding: 22,
  textAlign: "center",
  backdropFilter: "blur(18px)",
};

const titleStyle: CSSProperties = {
  margin: "0 0 8px",
  fontSize: 18,
  lineHeight: 1.2,
  fontWeight: 950,
};

const textStyle: CSSProperties = {
  margin: 0,
  color: "#64748b",
  fontSize: 13,
  lineHeight: 1.55,
};

const buttonRowStyle: CSSProperties = {
  marginTop: 14,
  display: "flex",
  justifyContent: "center",
  gap: 8,
  flexWrap: "wrap",
};

const buttonStyle: CSSProperties = {
  borderWidth: 0,
  borderRadius: 999,
  padding: "9px 13px",
  background: "#111827",
  color: "#ffffff",
  fontSize: 12,
  fontWeight: 900,
  cursor: "pointer",
};

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readSavedProjectId() {
  if (!canUseStorage()) return null;

  try {
    return window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveActiveProjectId(projectId: string | null) {
  if (!canUseStorage()) return;

  try {
    if (projectId) {
      window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
    } else {
      window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    }
  } catch {
    // Storage can fail in private browsing or restricted WebViews.
    // Studio should still work; it just will not remember the last project.
  }
}

function LoadingNotice({
  status,
  onBack,
}: {
  status: PageStatus;
  onBack?: () => void;
}) {
  const message =
    status === "recovering"
      ? "The last opened project could not be found, so Studio is returning to your project dashboard."
      : "Opening your local-first creative workspace.";

  return (
    <section style={centerStyle} aria-live="polite">
      <div style={noticeStyle}>
        <h1 style={titleStyle}>Eleeveon Studio</h1>
        <p style={textStyle}>{message}</p>

        {status === "recovering" && onBack ? (
          <div style={buttonRowStyle}>
            <button type="button" onClick={onBack} style={buttonStyle}>
              Go to dashboard
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default function StudioPage() {
  const [status, setStatus] = useState<PageStatus>("booting");
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const projects =
  useLiveQuery<StudioProject[]>(async () => listProjects(), []) ?? [];

  const activeProject =
    useLiveQuery<StudioProject | null>(async () => {
      if (!activeProjectId) return null;
      return getProject(activeProjectId);
    }, [activeProjectId]) ?? null;

  const projectIds = useMemo(
    () => new Set((projects ?? []).map((project) => project.localId)),
    [projects],
  );

  const openedProject =
    activeProject && !activeProject.isDeleted ? activeProject : null;

  const handleOpenProject = useCallback((projectId: string) => {
    setActiveProjectId(projectId);
    setStatus("ready");
  }, []);

  const handleBackToDashboard = useCallback(() => {
    setActiveProjectId(null);
    setStatus("ready");
  }, []);

  useEffect(() => {
    const savedProjectId = readSavedProjectId();

    setActiveProjectId(savedProjectId);
    setStatus("ready");
  }, []);

  useEffect(() => {
    if (status === "booting") return;
    saveActiveProjectId(activeProjectId);
  }, [activeProjectId, status]);

  useEffect(() => {
    if (status !== "ready") return;
    if (!activeProjectId) return;
    if (!projects) return;

    if (!projectIds.has(activeProjectId)) {
      setStatus("recovering");
      setActiveProjectId(null);

      window.setTimeout(() => {
        setStatus("ready");
      }, 0);
    }
  }, [activeProjectId, projectIds, projects, status]);

  return (
    <main style={shellStyle}>
      {status !== "ready" ? (
        <LoadingNotice status={status} onBack={handleBackToDashboard} />
      ) : openedProject ? (
        <StudioWorkspace
          project={openedProject}
          onBack={handleBackToDashboard}
        />
      ) : (
        <StudioDashboard
          projects={projects ?? []}
          onOpen={handleOpenProject}
        />
      )}
    </main>
  );
}
