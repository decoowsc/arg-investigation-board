import { create } from "zustand";
import { ACTIVE_PROJECT_KEY, db } from "../db/database";
import type { ArgProject } from "../types/project";

interface ProjectState {
  projects: ArgProject[];
  activeProjectId: string | null;
  isLoading: boolean;
  error: string | null;
  loadProjects: () => Promise<void>;
  createProject: (name: string) => Promise<void>;
  renameProject: (id: string, name: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  selectProject: (id: string) => Promise<void>;
}

const normalizeName = (name: string) => name.trim();

export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  activeProjectId: null,
  isLoading: true,
  error: null,

  loadProjects: async () => {
    set({ isLoading: true, error: null });
    try {
      const projects = await db.projects.orderBy("updatedAt").reverse().toArray();
      const savedSetting = await db.appSettings.get(ACTIVE_PROJECT_KEY);
      const savedId = savedSetting?.value ?? null;
      const activeProjectId = projects.some((project) => project.id === savedId)
        ? savedId
        : (projects[0]?.id ?? null);

      if (activeProjectId !== savedId) {
        if (activeProjectId) {
          await db.appSettings.put({ key: ACTIVE_PROJECT_KEY, value: activeProjectId });
        } else {
          await db.appSettings.delete(ACTIVE_PROJECT_KEY);
        }
      }

      set({ projects, activeProjectId, isLoading: false });
    } catch {
      set({ isLoading: false, error: "プロジェクトを読み込めませんでした。ブラウザの保存領域を確認してください。" });
    }
  },

  createProject: async (rawName) => {
    const requestedName = normalizeName(rawName);
    const existingNames = new Set(get().projects.map((project) => project.name));
    let name = requestedName || "新規プロジェクト";
    if (!requestedName) {
      let suffix = 1;
      while (existingNames.has(name)) {
        name = `新規プロジェクト (${suffix})`;
        suffix += 1;
      }
    }

    try {
      const now = Date.now();
      const project: ArgProject = {
        id: crypto.randomUUID(),
        name,
        createdAt: now,
        updatedAt: now,
      };

      await db.transaction("rw", db.projects, db.appSettings, async () => {
        await db.projects.add(project);
        await db.appSettings.put({ key: ACTIVE_PROJECT_KEY, value: project.id });
      });

      set((state) => ({
        projects: [project, ...state.projects],
        activeProjectId: project.id,
        error: null,
      }));
    } catch {
      set({ error: "プロジェクトを作成できませんでした。" });
    }
  },

  renameProject: async (id, rawName) => {
    const name = normalizeName(rawName);
    if (!name) {
      set({ error: "プロジェクト名を入力してください。" });
      return;
    }

    try {
      const updatedAt = Date.now();
      await db.projects.update(id, { name, updatedAt });
      set((state) => ({
        projects: state.projects
          .map((project) => project.id === id ? { ...project, name, updatedAt } : project)
          .sort((a, b) => b.updatedAt - a.updatedAt),
        error: null,
      }));
    } catch {
      set({ error: "プロジェクト名を変更できませんでした。" });
    }
  },

  deleteProject: async (id) => {
    const remaining = get().projects.filter((project) => project.id !== id);
    const nextActiveId = get().activeProjectId === id
      ? (remaining[0]?.id ?? null)
      : get().activeProjectId;

    try {
      await db.transaction("rw", [db.projects, db.appSettings, db.canvasNodes, db.canvasViewports, db.canvasImages, db.canvasEdges, db.projectBackups], async () => {
        await db.projects.delete(id);
        await db.canvasNodes.where("projectId").equals(id).delete();
        await db.canvasViewports.delete(id);
        await db.canvasImages.where("projectId").equals(id).delete();
        await db.canvasEdges.where("projectId").equals(id).delete();
        await db.projectBackups.delete(id);
        if (nextActiveId) {
          await db.appSettings.put({ key: ACTIVE_PROJECT_KEY, value: nextActiveId });
        } else {
          await db.appSettings.delete(ACTIVE_PROJECT_KEY);
        }
      });

      set({ projects: remaining, activeProjectId: nextActiveId, error: null });
    } catch {
      set({ error: "プロジェクトを削除できませんでした。" });
    }
  },

  selectProject: async (id) => {
    if (!get().projects.some((project) => project.id === id)) return;
    try {
      await db.appSettings.put({ key: ACTIVE_PROJECT_KEY, value: id });
      set({ activeProjectId: id, error: null });
    } catch {
      set({ error: "選択中のプロジェクトを保存できませんでした。" });
    }
  },
}));
