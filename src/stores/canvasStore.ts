import { create } from "zustand";
import { db } from "../db/database";
import type { CanvasNodeRecord, CanvasViewportRecord } from "../types/canvas";

interface CanvasState {
  nodes: CanvasNodeRecord[];
  viewport: CanvasViewportRecord | null;
  isLoading: boolean;
  error: string | null;
  loadCanvas: (projectId: string) => Promise<void>;
  addNode: (projectId: string) => Promise<void>;
  saveNodePositions: (nodes: CanvasNodeRecord[]) => Promise<void>;
  saveViewport: (projectId: string, viewport: { x: number; y: number; zoom: number }) => Promise<void>;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  nodes: [],
  viewport: null,
  isLoading: false,
  error: null,

  loadCanvas: async (projectId) => {
    set({ isLoading: true, error: null, nodes: [], viewport: null });
    try {
      const result = await db.transaction("rw", db.canvasNodes, db.canvasViewports, async () => {
        let nodes = await db.canvasNodes.where("projectId").equals(projectId).toArray();
        const welcomeNodes = nodes
          .filter((node) => node.title === "キャンバスへようこそ")
          .sort((a, b) => a.createdAt - b.createdAt);
        if (welcomeNodes.length > 1) {
          const duplicateIds = welcomeNodes.slice(1).map((node) => node.id);
          await db.canvasNodes.bulkDelete(duplicateIds);
          nodes = nodes.filter((node) => !duplicateIds.includes(node.id));
        }
        if (nodes.length === 0) {
        const now = Date.now();
        const welcomeNode: CanvasNodeRecord = {
          id: crypto.randomUUID(),
          projectId,
          position: { x: 120, y: 100 },
          title: "キャンバスへようこそ",
          description: "カードをドラッグして自由に配置できます。背景をドラッグすると移動、ホイールやピンチ操作で拡大・縮小できます。",
          createdAt: now,
          updatedAt: now,
        };
          await db.canvasNodes.add(welcomeNode);
          nodes = [welcomeNode];
        }
        const viewport = await db.canvasViewports.get(projectId);
        return { nodes, viewport: viewport ?? null };
      });
      set({ ...result, isLoading: false });
    } catch {
      set({ isLoading: false, error: "キャンバスを読み込めませんでした。" });
    }
  },

  addNode: async (projectId) => {
    try {
      const now = Date.now();
      const node: CanvasNodeRecord = {
        id: crypto.randomUUID(),
        projectId,
        position: { x: 150 + get().nodes.length * 34, y: 170 + get().nodes.length * 34 },
        title: "仮カード",
        description: "キャンバスの配置・移動を確認するためのカードです。",
        createdAt: now,
        updatedAt: now,
      };
      await db.canvasNodes.add(node);
      set((state) => ({ nodes: [...state.nodes, node], error: null }));
    } catch {
      set({ error: "カードを追加できませんでした。" });
    }
  },

  saveNodePositions: async (nodes) => {
    try {
      const updatedAt = Date.now();
      const projectId = nodes[0]?.projectId;
      if (!projectId || nodes.length === 0) return;
      const existing = await db.canvasNodes.where("projectId").equals(projectId).toArray();
      const updatesById = new Map(nodes.map((node) => [node.id, node]));
      const records = existing.map((current) => {
        const update = updatesById.get(current.id);
        return update ? { ...current, position: update.position, updatedAt } : current;
      });
      await db.canvasNodes.bulkPut(records);
      set({ nodes: records, error: null });
    } catch {
      set({ error: "カードの位置を保存できませんでした。" });
    }
  },

  saveViewport: async (projectId, nextViewport) => {
    try {
      const record: CanvasViewportRecord = {
        projectId,
        ...nextViewport,
        updatedAt: Date.now(),
      };
      await db.canvasViewports.put(record);
      set({ viewport: record, error: null });
    } catch {
      set({ error: "キャンバスの表示位置を保存できませんでした。" });
    }
  },
}));
