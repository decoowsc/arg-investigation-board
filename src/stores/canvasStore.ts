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
      let nodes = await db.canvasNodes.where("projectId").equals(projectId).toArray();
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
      set({ nodes, viewport: viewport ?? null, isLoading: false });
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
      const currentById = new Map(get().nodes.map((node) => [node.id, node]));
      const records = nodes.map((node) => {
        const current = currentById.get(node.id);
        return current ? { ...current, position: node.position, updatedAt } : node;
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
