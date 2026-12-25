import { create } from "zustand";
import { db } from "../db/database";
import type { CanvasEdgeRecord, CanvasImageRecord, CanvasNodeRecord, CanvasViewportRecord } from "../types/canvas";

interface CanvasState {
  nodes: CanvasNodeRecord[];
  images: CanvasImageRecord[];
  edges: CanvasEdgeRecord[];
  viewport: CanvasViewportRecord | null;
  isLoading: boolean;
  error: string | null;
  loadCanvas: (projectId: string) => Promise<void>;
  addNode: (projectId: string) => Promise<void>;
  addPageNode: (projectId: string, pageNumber?: string, position?: { x: number; y: number }) => Promise<void>;
  updateNode: (node: CanvasNodeRecord) => Promise<void>;
  deleteNode: (projectId: string, nodeId: string) => Promise<void>;
  saveEdges: (projectId: string, edges: CanvasEdgeRecord[]) => Promise<void>;
  loadNodeImages: (projectId: string, nodeId: string) => Promise<void>;
  addNodeImages: (projectId: string, nodeId: string, files: File[]) => Promise<void>;
  deleteNodeImage: (imageId: string) => Promise<void>;
  reorderNodeImages: (projectId: string, nodeId: string, draggedId: string, targetId: string) => Promise<void>;
  saveNodePositions: (nodes: CanvasNodeRecord[]) => Promise<void>;
  saveViewport: (projectId: string, viewport: { x: number; y: number; zoom: number }) => Promise<void>;
  undo: (projectId: string) => Promise<boolean>;
  checkpoint: (projectId: string) => Promise<void>;
  restoreProjectBackup: (projectId: string) => Promise<boolean>;
}

const compressImageFile = async (file: File): Promise<{ blob: Blob; mimeType: string }> => {
  // Keep animated and vector formats intact.
  if (file.type === "image/gif" || file.type === "image/svg+xml" || !file.type.startsWith("image/")) {
    return { blob: file, mimeType: file.type };
  }
  try {
    const bitmap = await createImageBitmap(file);
    const maxDimension = 2000;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return { blob: file, mimeType: file.type };
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!compressed || compressed.size >= file.size) return { blob: file, mimeType: file.type };
    return { blob: compressed, mimeType: "image/webp" };
  } catch {
    return { blob: file, mimeType: file.type };
  }
};

const createNode = (projectId: string, position: { x: number; y: number }, title: string, description: string): CanvasNodeRecord => {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    projectId,
    position,
    title,
    description,
    kind: "temporary",
    createdAt: now,
    updatedAt: now,
  };
};

interface ProjectSnapshot {
  nodes: CanvasNodeRecord[];
  images: CanvasImageRecord[];
  edges: CanvasEdgeRecord[];
  viewport: CanvasViewportRecord | undefined;
}

export const useCanvasStore = create<CanvasState>((set, get) => {
  const history = new Map<string, ProjectSnapshot[]>();
  const captureSnapshot = async (projectId: string) => {
    const snapshot: ProjectSnapshot = {
      nodes: await db.canvasNodes.where("projectId").equals(projectId).toArray(),
      images: await db.canvasImages.where("projectId").equals(projectId).toArray(),
      edges: await db.canvasEdges.where("projectId").equals(projectId).toArray(),
      viewport: await db.canvasViewports.get(projectId),
    };
    await db.projectBackups.put({ projectId, createdAt: Date.now(), ...snapshot });
    const stack = history.get(projectId) ?? [];
    stack.push(snapshot);
    if (stack.length > 30) stack.shift();
    history.set(projectId, stack);
  };
  return ({
  nodes: [],
  images: [],
  edges: [],
  viewport: null,
  isLoading: false,
  error: null,

  loadCanvas: async (projectId) => {
    set({ isLoading: true, error: null, nodes: [], images: [], edges: [], viewport: null });
    try {
      const result = await db.transaction("rw", db.canvasNodes, db.canvasViewports, db.canvasImages, db.canvasEdges, async () => {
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
          const welcomeNode = createNode(
            projectId,
            { x: 120, y: 100 },
            "キャンバスへようこそ",
            "「ページカードを追加」からARGのページを登録できます。",
          );
          await db.canvasNodes.add(welcomeNode);
          nodes = [welcomeNode];
        }
        const viewport = await db.canvasViewports.get(projectId);
        const images = await db.canvasImages.where("projectId").equals(projectId).sortBy("order");
        const edges = await db.canvasEdges.where("projectId").equals(projectId).toArray();
        return { nodes, images, edges, viewport: viewport ?? null };
      });
      set({ ...result, isLoading: false });
    } catch {
      set({ isLoading: false, error: "キャンバスを読み込めませんでした。" });
    }
  },

  addNode: async (projectId) => {
    try {
      await captureSnapshot(projectId);
      const currentNodes = get().nodes.filter((node) => node.projectId === projectId);
      const node = createNode(
        projectId,
        { x: 150 + currentNodes.length * 34, y: 170 + currentNodes.length * 34 },
        "仮カード",
        "キャンバスの配置・移動を確認するためのカードです。",
      );
      await db.canvasNodes.add(node);
      set((state) => ({ nodes: [...state.nodes.filter((item) => item.projectId === projectId), node], error: null }));
    } catch {
      set({ error: "カードを追加できませんでした。" });
    }
  },

  addPageNode: async (projectId, requestedPageNumber, position) => {
    try {
      await captureSnapshot(projectId);
      const currentNodes = get().nodes.filter((node) => node.projectId === projectId);
      const existingPageNumbers = currentNodes
        .filter((node) => node.kind === "page")
        .map((node) => node.pageNumber?.trim() ?? "")
        .filter((value) => /^\d+$/.test(value))
        .map(Number);
      const nextPageNumber = Math.max(0, ...existingPageNumbers) + 1;
      const node: CanvasNodeRecord = {
        ...createNode(
          projectId,
          position ?? { x: 180 + currentNodes.length * 36, y: 140 + currentNodes.length * 36 },
          "新しいページ",
          "",
        ),
        kind: "page",
        pageNumber: requestedPageNumber ?? String(nextPageNumber),
        url: "",
        searchWords: [],
        status: "uninvestigated",
      };
      await db.canvasNodes.add(node);
      set((state) => ({ nodes: [...state.nodes.filter((item) => item.projectId === projectId), node], error: null }));
    } catch {
      set({ error: "ページカードを追加できませんでした。" });
    }
  },

  loadNodeImages: async (projectId, nodeId) => {
    try {
      const images = await db.canvasImages.where("projectId").equals(projectId).sortBy("order");
      set((state) => state.nodes.some((node) => node.id === nodeId && node.projectId === projectId)
        ? { images, error: null }
        : state);
    } catch {
      set({ error: "画像を読み込めませんでした。" });
    }
  },

  addNodeImages: async (projectId, nodeId, files) => {
    try {
      await captureSnapshot(projectId);
      const existing = await db.canvasImages.where("nodeId").equals(nodeId).toArray();
      const now = Date.now();
      const imageFiles = files.filter((file) => file.type.startsWith("image/"));
      const compressedFiles = await Promise.all(imageFiles.map(async (file) => ({
        file,
        compressed: await compressImageFile(file),
      })));
      const records: CanvasImageRecord[] = compressedFiles.map(({ file, compressed }, index) => ({
        id: crypto.randomUUID(),
        projectId,
        nodeId,
        name: file.name || "image",
        mimeType: compressed.mimeType,
        blob: compressed.blob,
        order: existing.length + index,
        createdAt: now + index,
      }));
      if (!records.length) return;
      await db.canvasImages.bulkAdd(records);
      const images = await db.canvasImages.where("projectId").equals(projectId).sortBy("order");
      set({ images, error: null });
    } catch {
      set({ error: "画像を保存できませんでした。ブラウザの保存容量を確認してください。" });
    }
  },

  deleteNodeImage: async (imageId) => {
    try {
      const imageBeforeDelete = await db.canvasImages.get(imageId);
      if (imageBeforeDelete) await captureSnapshot(imageBeforeDelete.projectId);
      await db.canvasImages.delete(imageId);
      set((state) => ({ images: state.images.filter((image) => image.id !== imageId), error: null }));
    } catch {
      set({ error: "画像を削除できませんでした。" });
    }
  },

  reorderNodeImages: async (projectId, nodeId, draggedId, targetId) => {
    try {
      await captureSnapshot(projectId);
      const records = await db.canvasImages.where("nodeId").equals(nodeId).sortBy("order");
      const fromIndex = records.findIndex((image) => image.id === draggedId);
      const toIndex = records.findIndex((image) => image.id === targetId);
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
      const [moved] = records.splice(fromIndex, 1);
      records.splice(toIndex, 0, moved);
      const reordered = records.map((image, index) => ({ ...image, order: index }));
      await db.canvasImages.bulkPut(reordered);
      const images = await db.canvasImages.where("projectId").equals(projectId).sortBy("order");
      set({ images, error: null });
    } catch {
      set({ error: "画像の並べ替えを保存できませんでした。" });
    }
  },

  updateNode: async (node) => {
    try {
      await captureSnapshot(node.projectId);
      const updated = { ...node, updatedAt: Date.now() };
      await db.canvasNodes.put(updated);
      set((state) => ({
        nodes: state.nodes.map((item) => item.id === updated.id ? updated : item),
        error: null,
      }));
    } catch {
      set({ error: "ページ情報を保存できませんでした。" });
    }
  },

  deleteNode: async (projectId, nodeId) => {
    try {
      await captureSnapshot(projectId);
      await db.transaction("rw", db.canvasNodes, db.canvasImages, db.canvasEdges, async () => {
        await db.canvasNodes.delete(nodeId);
        await db.canvasImages.where("nodeId").equals(nodeId).delete();
        await db.canvasEdges.where("projectId").equals(projectId).filter((edge) => edge.source === nodeId || edge.target === nodeId).delete();
      });
      set((state) => ({
        nodes: state.nodes.filter((node) => node.id !== nodeId),
        images: state.images.filter((image) => image.nodeId !== nodeId),
        edges: state.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
        error: null,
      }));
    } catch {
      set({ error: "カードを削除できませんでした。" });
    }
  },

  saveEdges: async (projectId, edges) => {
    try {
      await captureSnapshot(projectId);
      const projectEdges = edges.map((edge) => ({ ...edge, projectId }));
      await db.transaction("rw", db.canvasEdges, async () => {
        await db.canvasEdges.where("projectId").equals(projectId).delete();
        if (projectEdges.length) await db.canvasEdges.bulkPut(projectEdges);
      });
      set((state) => ({
        edges: [...state.edges.filter((edge) => edge.projectId !== projectId), ...projectEdges],
        error: null,
      }));
    } catch {
      set({ error: "接続線を保存できませんでした。" });
    }
  },

  saveNodePositions: async (nodes) => {
    try {
      const updatedAt = Date.now();
      const projectId = nodes[0]?.projectId;
      if (!projectId || nodes.length === 0) return;
      await captureSnapshot(projectId);
      const existing = await db.canvasNodes.where("projectId").equals(projectId).toArray();
      const updatesById = new Map(nodes.map((node) => [node.id, node]));
      const records = existing.map((current) => {
        const update = updatesById.get(current.id);
        return update ? { ...current, position: update.position, width: update.width ?? current.width, height: update.height ?? current.height, updatedAt } : current;
      });
      await db.canvasNodes.bulkPut(records);
      set((state) => ({
        nodes: state.nodes.map((item) => item.projectId === projectId
          ? records.find((record) => record.id === item.id) ?? item
          : item),
        error: null,
      }));
    } catch {
      set({ error: "カードの位置を保存できませんでした。" });
    }
  },

  checkpoint: async (projectId) => {
    await captureSnapshot(projectId);
  },

  restoreProjectBackup: async (projectId) => {
    const backup = await db.projectBackups.get(projectId);
    if (!backup) return false;
    try {
      const currentSnapshot: ProjectSnapshot = {
        nodes: await db.canvasNodes.where("projectId").equals(projectId).toArray(),
        images: await db.canvasImages.where("projectId").equals(projectId).toArray(),
        edges: await db.canvasEdges.where("projectId").equals(projectId).toArray(),
        viewport: await db.canvasViewports.get(projectId),
      };
      await db.transaction("rw", [db.canvasNodes, db.canvasImages, db.canvasEdges, db.canvasViewports], async () => {
        await db.canvasNodes.where("projectId").equals(projectId).delete();
        await db.canvasImages.where("projectId").equals(projectId).delete();
        await db.canvasEdges.where("projectId").equals(projectId).delete();
        await db.canvasViewports.delete(projectId);
        if (backup.nodes.length) await db.canvasNodes.bulkPut(backup.nodes);
        if (backup.images.length) await db.canvasImages.bulkPut(backup.images);
        if (backup.edges.length) await db.canvasEdges.bulkPut(backup.edges);
        if (backup.viewport) await db.canvasViewports.put(backup.viewport);
      });
      set((state) => ({
        nodes: [...state.nodes.filter((node) => node.projectId !== projectId), ...backup.nodes],
        images: [...state.images.filter((image) => image.projectId !== projectId), ...backup.images],
        edges: [...state.edges.filter((edge) => edge.projectId !== projectId), ...backup.edges],
        viewport: backup.viewport ?? null,
        error: null,
      }));
      await db.projectBackups.put({ projectId, createdAt: Date.now(), ...currentSnapshot });
      return true;
    } catch {
      set({ error: "自動バックアップを復元できませんでした。" });
      return false;
    }
  },

  undo: async (projectId) => {
    const stack = history.get(projectId) ?? [];
    const snapshot = stack.pop();
    if (!snapshot) return false;
    try {
      await db.transaction("rw", [db.canvasNodes, db.canvasImages, db.canvasEdges, db.canvasViewports], async () => {
        await db.canvasNodes.where("projectId").equals(projectId).delete();
        await db.canvasImages.where("projectId").equals(projectId).delete();
        await db.canvasEdges.where("projectId").equals(projectId).delete();
        await db.canvasViewports.delete(projectId);
        if (snapshot.nodes.length) await db.canvasNodes.bulkPut(snapshot.nodes);
        if (snapshot.images.length) await db.canvasImages.bulkPut(snapshot.images);
        if (snapshot.edges.length) await db.canvasEdges.bulkPut(snapshot.edges);
        if (snapshot.viewport) await db.canvasViewports.put(snapshot.viewport);
      });
      set((state) => ({
        nodes: [...state.nodes.filter((item) => item.projectId !== projectId), ...snapshot.nodes],
        images: [...state.images.filter((item) => item.projectId !== projectId), ...snapshot.images],
        edges: [...state.edges.filter((item) => item.projectId !== projectId), ...snapshot.edges],
        viewport: snapshot.viewport ?? null,
        error: null,
      }));
      return true;
    } catch {
      stack.push(snapshot);
      history.set(projectId, stack);
      set({ error: "元に戻せませんでした。" });
      return false;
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
  });
});
