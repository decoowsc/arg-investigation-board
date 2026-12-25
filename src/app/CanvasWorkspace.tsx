import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties, type ChangeEvent, type DragEvent as ReactDragEvent } from "react";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  NodeResizer,
  Handle,
  Position,
  ReactFlow,
  SelectionMode,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
  type NodeChange,
  type Edge,
  type EdgeChange,
  type Connection,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { db } from "../db/database";
import { useCanvasStore } from "../stores/canvasStore";
import type { CanvasEdgeRecord, CanvasImageRecord, CanvasNodeRecord } from "../types/canvas";

interface CardData extends Record<string, unknown> {
  title: string;
  description: string;
  kind?: "page" | "temporary";
  pageNumber?: string;
  url?: string;
  searchWords?: string[];
  status?: "uninvestigated" | "investigating" | "completed";
  memo?: string;
  cardColor?: CanvasNodeRecord["cardColor"];
  images?: CanvasImageRecord[];
  groupId?: string;
  groupName?: string;
  groupColor?: string;
  memberIds?: string[];
  onOpenGroupEditor?: (memberIds: string[]) => void;
}

type BoardNode = Node<CardData, "board" | "page" | "group">;
type BoardEdge = Edge & CanvasEdgeRecord;

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const statusLabels = {
  uninvestigated: "未調査",
  investigating: "調査中",
  completed: "調査済み",
} as const;

function renderMemoPreview(value: string): ReactNode {
  const pattern = /(\*\*[^*]+\*\*|~~[^~]+~~|\[\[color:#[0-9a-fA-F]{6}\]\][\s\S]*?\[\[\/color\]\])/g;
  return value.split(pattern).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("~~") && part.endsWith("~~")) return <s key={index}>{part.slice(2, -2)}</s>;
    if (part.startsWith("[[color:") && part.endsWith("[[/color]]")) {
      const markerEnd = part.indexOf("]]");
      const color = part.slice(8, markerEnd);
      return <span key={index} style={{ color }}>{part.slice(markerEnd + 2, -9)}</span>;
    }
    return <span key={index}>{part}</span>;
  });
}

function StoredImageThumbnail({ image, onClick }: { image: CanvasImageRecord; onClick: () => void }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(image.blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  return <button type="button" className="page-image-thumb" onClick={onClick} title={image.name}>
    {src && <img src={src} alt={image.name} draggable={false} />}
  </button>;
}

function safeExternalUrl(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function CardImagePreview({ image }: { image: CanvasImageRecord }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(image.blob);
    setSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [image]);
  return src ? <img src={src} alt={image.name} /> : null;
}

function TemporaryCard({ data, selected, id }: NodeProps<BoardNode>) {
  return (
    <>
      <NodeResizer isVisible={!!selected} minWidth={180} minHeight={100} color="#8293aa" lineClassName="card-resize-line" handleClassName="card-resize-handle" onResizeEnd={(_, params) => {
        const current = useCanvasStore.getState().nodes.find((node) => node.id === id);
        if (current) void useCanvasStore.getState().saveNodePositions([{ ...current, position: { x: params.x, y: params.y }, width: params.width, height: params.height }]);
      }} />
      <Handle type="target" position={Position.Left} className="page-card-handle" />
      <Handle type="source" position={Position.Right} className="page-card-handle" />
      <article className="board-card">
      <span className="board-card-kicker">ARG BOARD · TEMPORARY CARD</span>
      <h3>{data.title}</h3>
      {data.description && <p>{data.description}</p>}
    </article>
    </>
  );
}

function PageCard({ data, selected, id }: NodeProps<BoardNode>) {
  const status = data.status ?? "uninvestigated";
  const url = safeExternalUrl(data.url);
  return (
    <>
      <NodeResizer isVisible={!!selected} minWidth={210} minHeight={130} color="#8293aa" lineClassName="card-resize-line" handleClassName="card-resize-handle" onResizeEnd={(_, params) => {
        const current = useCanvasStore.getState().nodes.find((node) => node.id === id);
        if (current) void useCanvasStore.getState().saveNodePositions([{ ...current, position: { x: params.x, y: params.y }, width: params.width, height: params.height }]);
      }} />
      <Handle type="target" position={Position.Left} className="page-card-handle" />
      <Handle type="source" position={Position.Right} className="page-card-handle" />
      <article className={`page-card page-card-color-${data.cardColor ?? "default"}`}>
      <div className="page-card-topline">
        <span className="page-card-number">PAGE {data.pageNumber || "—"}</span>
        <span className={`page-status page-status-${status}`}>{statusLabels[status]}</span>
      </div>
      <h3>{data.title || "タイトル未設定"}</h3>
      {url ? (
        <a className="page-card-url nodrag nopan" href={url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
          <span aria-hidden="true">↗</span> ページを開く
        </a>
      ) : (
        <span className="page-card-no-url">URL未登録</span>
      )}
      {data.memo?.trim() && <p className="page-card-memo-preview">{renderMemoPreview(data.memo)}</p>}
      {data.images && data.images.length > 0 && (
        <div className="page-card-image-preview nodrag nopan">
          {data.images.slice(0, 4).map((image) => (
            <div className="page-card-image" key={image.id}><CardImagePreview image={image} /></div>
          ))}
          {data.images.length > 4 && <span className="page-card-image-more">+{data.images.length - 4}</span>}
        </div>
      )}
      {data.searchWords && data.searchWords.length > 0 && (
        <div className="page-card-tags nodrag nopan" onPointerDown={(event) => event.stopPropagation()} onMouseDown={(event) => event.stopPropagation()}>
          {data.searchWords.slice(0, 5).map((word, index) => <span key={`${word}-${index}`}>{word}</span>)}
          {data.searchWords.length > 5 && <small>+{data.searchWords.length - 5}</small>}
        </div>
      )}
    </article>
    </>
  );
}

function GroupFrame({ data }: NodeProps<BoardNode>) {
  return (
    <div className="group-frame-content" style={{ "--group-color": data.groupColor ?? "#dce9f7" } as CSSProperties}>
      <span
        className="group-frame-title nodrag nopan"
        title="ダブルクリックでグループを編集"
        onDoubleClick={(event) => {
          event.stopPropagation();
          if (data.memberIds?.length) data.onOpenGroupEditor?.(data.memberIds);
        }}
      >{data.groupName || "グループ"}</span>
    </div>
  );
}

const nodeTypes = { board: TemporaryCard, page: PageCard, group: GroupFrame };
const FIT_VIEW_OPTIONS = { padding: 0.35 };

interface CanvasWorkspaceProps {
  projectId: string;
  projectName: string;
  onBack: () => void;
}

function CanvasWorkspace({ projectId, projectName, onBack }: CanvasWorkspaceProps) {
  const {
    nodes: storedNodes,
    images,
    loadNodeImages,
    addNodeImages,
    deleteNodeImage,
    reorderNodeImages,
    deleteNode,
    saveEdges,
    edges,
    viewport,
    isLoading,
    error,
    loadCanvas,
    addPageNode,
    updateNode,
    saveNodePositions,
    saveViewport,
    undo,
    checkpoint,
  } = useCanvasStore();
  const [nodes, setNodes] = useState<BoardNode[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [pageNumber, setPageNumber] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [searchWordsText, setSearchWordsText] = useState("");
  const [status, setStatus] = useState<NonNullable<CanvasNodeRecord["status"]>>("uninvestigated");
  const [memo, setMemo] = useState("");
  const memoTextareaRef = useRef<HTMLTextAreaElement>(null);
  const memoSelectionRef = useRef({ start: 0, end: 0 });
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([]);
  const [groupEditorOpen, setGroupEditorOpen] = useState(false);
  const [groupColor, setGroupColor] = useState("#dce9f7");
  const imageInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [previewImage, setPreviewImage] = useState<CanvasImageRecord | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState("");
  const [memoSaveState, setMemoSaveState] = useState<"saved" | "saving">("saved");
  const [darkMode, setDarkMode] = useState(false);
  const [pageListOpen, setPageListOpen] = useState(true);
  const [pageSearch, setPageSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "uninvestigated" | "investigating" | "completed">("all");
  const [storageInfo, setStorageInfo] = useState<{ projectBytes: number; usage?: number; quota?: number } | null>(null);
  const [cardColor, setCardColor] = useState<NonNullable<CanvasNodeRecord["cardColor"]>>("default");
  const flowInstanceRef = useRef<ReactFlowInstance<BoardNode, BoardEdge> | null>(null);
  const canvasAreaRef = useRef<HTMLElement | null>(null);
  const addPageNodeAtCenter = (requestedPageNumber?: string) => {
    const area = canvasAreaRef.current;
    const rect = area?.getBoundingClientRect();
    const position = rect && flowInstanceRef.current
      ? flowInstanceRef.current.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
      : undefined;
    void addPageNode(projectId, requestedPageNumber, position);
  };

  const defaultViewport = useMemo(
    () => viewport ? { x: viewport.x, y: viewport.y, zoom: viewport.zoom } : undefined,
    [viewport?.x, viewport?.y, viewport?.zoom],
  );

  useEffect(() => {
    void loadCanvas(projectId);
  }, [projectId, loadCanvas]);

  useEffect(() => {
    let cancelled = false;
    const refreshStorageInfo = async () => {
      const [projectNodes, projectImages, projectEdges, projectViewport, estimate] = await Promise.all([
        db.canvasNodes.where("projectId").equals(projectId).toArray(),
        db.canvasImages.where("projectId").equals(projectId).toArray(),
        db.canvasEdges.where("projectId").equals(projectId).toArray(),
        db.canvasViewports.get(projectId),
        navigator.storage?.estimate ? navigator.storage.estimate() : Promise.resolve(undefined),
      ]);
      const nodeBytes = new Blob([JSON.stringify(projectNodes)]).size;
      const imageBytes = projectImages.reduce((total, image) => total + image.blob.size, 0);
      const otherBytes = new Blob([JSON.stringify(projectEdges), JSON.stringify(projectViewport ?? null)]).size;
      if (!cancelled) setStorageInfo({
        projectBytes: nodeBytes + imageBytes + otherBytes,
        usage: estimate?.usage,
        quota: estimate?.quota,
      });
    };
    void refreshStorageInfo();
    const onStorageChange = () => { void refreshStorageInfo(); };
    window.addEventListener("focus", onStorageChange);
    return () => { cancelled = true; window.removeEventListener("focus", onStorageChange); };
  }, [projectId, storedNodes, images, edges]);

  useEffect(() => {
    let cancelled = false;
    void db.appSettings.get("darkMode").then((setting) => {
      if (!cancelled) setDarkMode(setting?.value === "true");
    });
    return () => { cancelled = true; };
  }, []);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    void db.appSettings.put({ key: "darkMode", value: String(next) });
  };

  const convertedNodes = useMemo(() => {
    const projectNodes = storedNodes.filter((node) => node.projectId === projectId);
    const cards: BoardNode[] = projectNodes.map((node) => ({
      id: node.id,
      type: node.kind === "page" ? "page" : "board",
      position: node.position,
      width: node.width,
      height: node.height,
      style: { width: node.width ?? (node.kind === "page" ? 270 : 250), height: node.height },
      data: {
        title: node.title,
        description: node.description,
        kind: node.kind,
        pageNumber: node.pageNumber,
        url: node.url,
        searchWords: node.searchWords,
        status: node.status,
        memo: node.memo,
        cardColor: node.id === selectedNodeId ? cardColor : node.cardColor,
        groupId: node.groupId,
        groupName: node.groupName,
        groupColor: node.groupColor,
        images: images.filter((image) => image.nodeId === node.id),
      },
    }));
    const groups = new Map<string, CanvasNodeRecord[]>();
    projectNodes.forEach((node) => {
      if (!node.groupId) return;
      const members = groups.get(node.groupId) ?? [];
      members.push(node);
      groups.set(node.groupId, members);
    });
    const frames: BoardNode[] = Array.from(groups.entries()).map(([groupId, members]) => {
      const left = Math.min(...members.map((node) => node.position.x));
      const top = Math.min(...members.map((node) => node.position.y));
      const right = Math.max(...members.map((node) => node.position.x + (node.width ?? (node.kind === "page" ? 270 : 250))));
      const bottom = Math.max(...members.map((node) => node.position.y + (node.height ?? (node.kind === "page" ? 170 : 130))));
      const paddingX = 22;
      const paddingTop = 38;
      const paddingBottom = 22;
      const first = members[0];
      return {
        id: `group-frame-${groupId}`,
        type: "group",
        position: { x: left - paddingX, y: top - paddingTop },
        width: right - left + paddingX * 2,
        height: bottom - top + paddingTop + paddingBottom,
        // Keep the group frame behind React Flow edges and member cards.
        zIndex: -1,
        draggable: true,
        dragHandle: ".group-frame-content",
        selectable: false,
        connectable: false,
        focusable: false,
        style: { width: right - left + paddingX * 2, height: bottom - top + paddingTop + paddingBottom },
        data: {
          title: "", description: "", groupName: first.groupName, groupColor: first.groupColor,
          memberIds: members.map((member) => member.id),
          onOpenGroupEditor: (memberIds: string[]) => {
            setSelectedNodeId(null);
            setSelectedNodeIds(memberIds);
            setGroupEditorOpen(true);
          },
        },
      };
    });
    return [...frames, ...cards];
  }, [storedNodes, images, projectId, selectedNodeId, cardColor]);

  useEffect(() => {
    setNodes(convertedNodes);
  }, [convertedNodes]);

  const selectedNode = storedNodes.find((node) => node.id === selectedNodeId && node.projectId === projectId);

  useEffect(() => {
    if (!selectedNode) return;
    void loadNodeImages(projectId, selectedNode.id);
    setPageNumber(selectedNode.pageNumber ?? "");
    setTitle(selectedNode.title);
    setUrl(selectedNode.url ?? "");
    setSearchWordsText((selectedNode.searchWords ?? []).join(", "));
    setStatus(selectedNode.status ?? "uninvestigated");
    setMemo(selectedNode.memo ?? "");
    setCardColor(selectedNode.cardColor ?? "default");
    setMemoSaveState("saved");
  }, [selectedNode?.id]);

  useEffect(() => {
    if (!selectedNode) return;
    const nextSearchWords = searchWordsText.split(/[,，\n]/).map((word) => word.trim()).filter(Boolean);
    const currentSearchWords = selectedNode.searchWords ?? [];
    const changed =
      pageNumber !== (selectedNode.pageNumber ?? "") ||
      (title.trim() || "タイトル未設定") !== selectedNode.title ||
      url !== (selectedNode.url ?? "") ||
      JSON.stringify(nextSearchWords) !== JSON.stringify(currentSearchWords) ||
      status !== (selectedNode.status ?? "uninvestigated") ||
      memo !== (selectedNode.memo ?? "") ||
      cardColor !== (selectedNode.cardColor ?? "default");
    if (!changed) return;

    setMemoSaveState("saving");
    const timer = window.setTimeout(() => {
      void updateNode({
        ...selectedNode,
        pageNumber: pageNumber.trim(),
        title: title.trim() || "タイトル未設定",
        url: url.trim(),
        searchWords: nextSearchWords,
        status,
        memo,
        cardColor,
      }).then(() => { setMemoSaveState("saved"); });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [selectedNode?.id, selectedNode?.updatedAt, pageNumber, title, url, searchWordsText, status, memo, cardColor, updateNode]);

  const applyMemoFormat = (marker: "**" | "~~") => {
    const textarea = memoTextareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start === end) return;
    const selected = memo.slice(start, end);
    const nextMemo = memo.slice(0, start) + marker + selected + marker + memo.slice(end);
    setMemo(nextMemo);
    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + marker.length, end + marker.length);
      memoSelectionRef.current = { start: start + marker.length, end: end + marker.length };
    }, 0);
  };

  const applyMemoColor = (color: string) => {
    const textarea = memoTextareaRef.current;
    const { start, end } = memoSelectionRef.current;
    if (!textarea || start === end) return;
    const selected = memo.slice(start, end);
    const opening = `[[color:${color}]]`;
    const closing = "[[/color]]";
    setMemo(memo.slice(0, start) + opening + selected + closing + memo.slice(end));
    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + opening.length, end + opening.length);
      memoSelectionRef.current = { start: start + opening.length, end: end + opening.length };
    }, 0);
  };

  const selectedStoredNodes = storedNodes.filter((node) => node.projectId === projectId && selectedNodeIds.includes(node.id));
  const handleDeleteMultiple = async () => {
    if (selectedStoredNodes.length < 2) return;
    if (!window.confirm(`${selectedStoredNodes.length} 件のカードを削除しますか？\\n画像と接続線も削除されます。`)) return;
    const ids = selectedStoredNodes.map((node) => node.id);
    await checkpoint(projectId);
    await db.transaction("rw", [db.canvasNodes, db.canvasImages, db.canvasEdges], async () => {
      await db.canvasNodes.bulkDelete(ids);
      await db.canvasImages.where("nodeId").anyOf(ids).delete();
      await db.canvasEdges.where("projectId").equals(projectId)
        .filter((edge) => ids.includes(edge.source) || ids.includes(edge.target)).delete();
    });
    setSelectedNodeIds([]);
    setSelectedNodeId(null);
    setPreviewImage(null);
    await loadCanvas(projectId);
  };

  const handleGroupSelected = async () => {
    if (selectedStoredNodes.length < 2) return;
    const name = window.prompt("グループ名を入力してください。", "新しいグループ");
    if (!name?.trim()) return;
    await checkpoint(projectId);
    const groupId = crypto.randomUUID();
    const now = Date.now();
    await db.canvasNodes.bulkPut(storedNodes.map((node) => selectedNodeIds.includes(node.id)
      ? { ...node, groupId, groupName: name.trim(), groupColor, updatedAt: now }
      : node));
    await loadCanvas(projectId);
  };

  const handleUpdateSelectedGroups = async (field: "name" | "color") => {
    const groupIds = new Set(selectedStoredNodes.map((node) => node.groupId).filter((value): value is string => !!value));
    if (groupIds.size === 0) return;
    const name = field === "name" ? window.prompt("新しいグループ名を入力してください。", selectedStoredNodes.find((node) => node.groupId)?.groupName ?? "グループ") : null;
    if (field === "name" && !name?.trim()) return;
    await checkpoint(projectId);
    const now = Date.now();
    await db.canvasNodes.bulkPut(storedNodes.map((node) => {
      if (!node.groupId || !groupIds.has(node.groupId)) return node;
      return {
        ...node,
        ...(field === "name" ? { groupName: name!.trim() } : { groupColor }),
        updatedAt: now,
      };
    }));
    await loadCanvas(projectId);
  };

  const handleUngroupSelected = async () => {
    if (selectedStoredNodes.length < 1) return;
    const selectedGroupIds = new Set(selectedStoredNodes.map((node) => node.groupId).filter(Boolean));
    if (selectedGroupIds.size === 0) return;
    await checkpoint(projectId);
    const now = Date.now();
    await db.canvasNodes.bulkPut(storedNodes.map((node) => selectedNodeIds.includes(node.id) && selectedGroupIds.has(node.groupId ?? "")
      ? { ...node, groupId: undefined, groupName: undefined, groupColor: undefined, updatedAt: now }
      : node));
    await loadCanvas(projectId);
  };

  const alignSelectedNodes = async (mode: "left" | "right" | "top" | "bottom" | "center-x" | "center-y" | "distribute-x" | "distribute-y") => {
    if (selectedStoredNodes.length < 2) return;
    const items = selectedStoredNodes.map((node) => ({
      node,
      width: node.width ?? (node.kind === "page" ? 270 : 250),
      height: node.height ?? (node.kind === "page" ? 170 : 130),
    }));
    const minX = Math.min(...items.map((item) => item.node.position.x));
    const minY = Math.min(...items.map((item) => item.node.position.y));
    const maxRight = Math.max(...items.map((item) => item.node.position.x + item.width));
    const maxBottom = Math.max(...items.map((item) => item.node.position.y + item.height));
    let updates: CanvasNodeRecord[];
    if (mode === "distribute-x" || mode === "distribute-y") {
      const horizontal = mode === "distribute-x";
      const sorted = [...items].sort((a, b) => horizontal ? a.node.position.x - b.node.position.x : a.node.position.y - b.node.position.y);
      if (sorted.length < 3) return;
      const totalSize = sorted.reduce((sum, item) => sum + (horizontal ? item.width : item.height), 0);
      const available = (horizontal ? maxRight - minX : maxBottom - minY) - totalSize;
      const gap = available / (sorted.length - 1);
      let cursor = horizontal ? minX : minY;
      updates = sorted.map((item) => {
        const position = horizontal ? { ...item.node.position, x: cursor } : { ...item.node.position, y: cursor };
        cursor += (horizontal ? item.width : item.height) + gap;
        return { ...item.node, position };
      });
    } else {
      updates = items.map(({ node, width, height }) => {
        let position = node.position;
        if (mode === "left") position = { ...position, x: minX };
        if (mode === "right") position = { ...position, x: maxRight - width };
        if (mode === "top") position = { ...position, y: minY };
        if (mode === "bottom") position = { ...position, y: maxBottom - height };
        if (mode === "center-x") position = { ...position, x: (minX + maxRight) / 2 - width / 2 };
        if (mode === "center-y") position = { ...position, y: (minY + maxBottom) / 2 - height / 2 };
        return { ...node, position };
      });
    }
    await saveNodePositions(updates);
  };

  const addImageFiles = (files: File[]) => {
    if (!selectedNode || files.length === 0) return;
    void addNodeImages(projectId, selectedNode.id, files.filter((file) => file.type.startsWith("image/")));
  };

  const handleImageFiles = (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files) return;
    addImageFiles(Array.from(event.target.files));
    event.target.value = "";
  };

  const handleImageDrop = (event: ReactDragEvent<HTMLElement>) => {
    event.preventDefault();
    if (!selectedNode) return;
    addImageFiles(Array.from(event.dataTransfer.files));
  };

  useEffect(() => {
    if (!selectedNode) return;
    const handlePaste = (event: ClipboardEvent) => {
      const imageFiles = Array.from(event.clipboardData?.items ?? [])
        .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      if (imageFiles.length === 0) return;
      event.preventDefault();
      addImageFiles(imageFiles);
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [selectedNode?.id, projectId]);

  useEffect(() => {
    if (!previewImage) {
      setPreviewImageUrl("");
      return;
    }
    const url = URL.createObjectURL(previewImage.blob);
    setPreviewImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [previewImage]);

  const handleConnect = (connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    const next = addEdge({ ...connection, id: crypto.randomUUID(), type: "smoothstep" }, edges as BoardEdge[])
      .map((edge) => ({ ...edge, projectId }));
    void saveEdges(projectId, next);
  };

  const handleEdgesChange = (changes: EdgeChange<BoardEdge>[]) => {
    // Edge selection is transient UI state; only persist actual graph changes.
    const persistentChanges = changes.filter((change) => change.type !== "select");
    if (persistentChanges.length === 0) return;
    const next = applyEdgeChanges(persistentChanges, edges as BoardEdge[]);
    void saveEdges(projectId, next as BoardEdge[]);
  };

  const handleDeleteSelectedEdges = async () => {
    if (selectedEdgeIds.length === 0) return;
    await checkpoint(projectId);
    const selected = new Set(selectedEdgeIds);
    const nextEdges = (edges as BoardEdge[]).filter((edge) => !selected.has(edge.id));
    await saveEdges(projectId, nextEdges);
    setSelectedEdgeIds([]);
  };

  const handleDeleteSelectedNode = async () => {
    if (!selectedNode) return;
    if (!window.confirm(`「${selectedNode.title}」を削除しますか？\\nこのカードの画像と接続線も削除されます。`)) return;
    await deleteNode(projectId, selectedNode.id);
    setSelectedNodeId(null);
    setPreviewImage(null);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Delete" || (!selectedNode && selectedNodeIds.length < 2 && selectedEdgeIds.length === 0)) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (
        target.isContentEditable ||
        target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']")
      )) return;
      event.preventDefault();
      if (selectedEdgeIds.length > 0) void handleDeleteSelectedEdges();
      else if (selectedNodeIds.length >= 2) void handleDeleteMultiple();
      else void handleDeleteSelectedNode();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedNode?.id, selectedNodeIds, selectedEdgeIds, edges, storedNodes, projectId, deleteNode, checkpoint, loadCanvas, saveEdges]);

  const handleNodesChange = (changes: NodeChange<BoardNode>[]) => {
    setNodes((current) => applyNodeChanges<BoardNode>(changes, current));
  };

  const handleNodeDragStop = (_event: MouseEvent | TouchEvent, _node: BoardNode, flowNodes: BoardNode[]) => {
    if (_node.type === "group" && _node.id.startsWith("group-frame-")) {
      const originalFrame = convertedNodes.find((node) => node.id === _node.id);
      if (!originalFrame) return;
      const deltaX = _node.position.x - originalFrame.position.x;
      const deltaY = _node.position.y - originalFrame.position.y;
      if (deltaX === 0 && deltaY === 0) return;
      const groupId = _node.id.slice("group-frame-".length);
      const members = storedNodes.filter((node) => node.projectId === projectId && node.groupId === groupId);
      void saveNodePositions(members.map((node) => ({
        ...node,
        position: { x: node.position.x + deltaX, y: node.position.y + deltaY },
      })));
      return;
    }
    const records: CanvasNodeRecord[] = flowNodes.map((node) => {
      const stored = storedNodes.find((item) => item.id === node.id);
      return stored ? { ...stored, position: node.position, width: node.width ?? stored.width, height: node.height ?? stored.height } : {
        id: node.id,
        projectId,
        position: node.position,
        width: node.width,
        height: node.height,
        title: node.data.title,
        description: node.data.description,
        kind: node.data.kind,
        pageNumber: node.data.pageNumber,
        url: node.data.url,
        searchWords: node.data.searchWords,
        status: node.data.status,
        memo: node.data.memo,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    });
    void saveNodePositions(records);
  };

  const handleExportProject = async () => {
    const [project, projectNodes, projectImages, projectEdges, projectViewport] = await Promise.all([
      db.projects.get(projectId),
      db.canvasNodes.where("projectId").equals(projectId).toArray(),
      db.canvasImages.where("projectId").equals(projectId).toArray(),
      db.canvasEdges.where("projectId").equals(projectId).toArray(),
      db.canvasViewports.get(projectId),
    ]);
    if (!project) return;
    const imageData = await Promise.all(projectImages.map(async (image) => {
      const bytes = new Uint8Array(await image.blob.arrayBuffer());
      let binary = "";
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      return { ...image, blob: { type: image.blob.type, base64: btoa(binary) } };
    }));
    const payload = {
      format: "arg-investigation-board",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      project: { name: project.name },
      nodes: projectNodes,
      images: imageData,
      edges: projectEdges,
      viewport: projectViewport ?? null,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `${project.name.replace(/[\\/:*?"<>|]/g, "_") || "arg-project"}.json`;
    anchor.click();
    URL.revokeObjectURL(objectUrl);
  };

  const handleImportProject = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text()) as {
        format?: string; schemaVersion?: number;
        nodes?: CanvasNodeRecord[];
        images?: Array<Omit<CanvasImageRecord, "blob"> & { blob: { type?: string; base64: string } }>;
        edges?: CanvasEdgeRecord[];
        viewport?: { projectId?: string; x: number; y: number; zoom: number } | null;
      };
      if (raw.format !== "arg-investigation-board" || raw.schemaVersion !== 1 ||
          !Array.isArray(raw.nodes) || !Array.isArray(raw.images) || !Array.isArray(raw.edges)) {
        throw new Error("このファイルは対応しているARGボードのバックアップではありません。");
      }
      const nodeIds = new Set(raw.nodes.map((node) => node.id));
      if (raw.nodes.some((node) => !node || typeof node.id !== "string" || !nodeIds.has(node.id) ||
          typeof node.title !== "string" || !node.position || !Number.isFinite(node.position.x) || !Number.isFinite(node.position.y))) {
        throw new Error("カード情報が正しくありません。");
      }
      const restoredImages: CanvasImageRecord[] = raw.images.map((image) => {
        if (!image || typeof image.id !== "string" || !nodeIds.has(image.nodeId) || typeof image.blob?.base64 !== "string") {
          throw new Error("画像情報が正しくありません。");
        }
        const binary = atob(image.blob.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return { ...image, projectId, blob: new Blob([bytes], { type: image.blob.type || image.mimeType || "application/octet-stream" }) };
      });
      const restoredNodes = raw.nodes.map((node) => ({ ...node, projectId }));
      const restoredEdges = raw.edges.map((edge) => ({ ...edge, projectId }));
      if (restoredEdges.some((edge) => !nodeIds.has(edge.source) || !nodeIds.has(edge.target))) {
        throw new Error("接続線の参照先カードがありません。");
      }
      if (!window.confirm("現在のプロジェクトのカード・画像・接続線をバックアップの内容に置き換えます。\n現在のデータは上書きされます。先にエクスポートしておくことをおすすめします。\n\nインポートを続けますか？")) return;
      await checkpoint(projectId);
      await db.transaction("rw", [db.canvasNodes, db.canvasImages, db.canvasEdges, db.canvasViewports], async () => {
        await db.canvasNodes.where("projectId").equals(projectId).delete();
        await db.canvasImages.where("projectId").equals(projectId).delete();
        await db.canvasEdges.where("projectId").equals(projectId).delete();
        if (restoredNodes.length) await db.canvasNodes.bulkPut(restoredNodes);
        if (restoredImages.length) await db.canvasImages.bulkPut(restoredImages);
        if (restoredEdges.length) await db.canvasEdges.bulkPut(restoredEdges);
        if (raw.viewport && [raw.viewport.x, raw.viewport.y, raw.viewport.zoom].every(Number.isFinite)) {
          await db.canvasViewports.put({ projectId, x: raw.viewport.x, y: raw.viewport.y, zoom: raw.viewport.zoom, updatedAt: Date.now() });
        } else {
          await db.canvasViewports.delete(projectId);
        }
      });
      setSelectedNodeId(null);
      await loadCanvas(projectId);
      window.alert("バックアップをインポートしました。");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "バックアップを読み込めませんでした。");
    }
  };

  const handleUndo = async () => {
    const restored = await undo(projectId);
    if (restored) {
      const restoredState = useCanvasStore.getState();
      const restoredNodes = restoredState.nodes.filter((node) => node.projectId === projectId);
      if (selectedNodeId && !restoredNodes.some((node) => node.id === selectedNodeId)) {
        setSelectedNodeId(null);
      }
      if (previewImage) {
        const restoredImage = restoredState.images.find((image) => image.id === previewImage.id);
        setPreviewImage(restoredImage ?? null);
      }
    } else {
      window.alert("これ以上元に戻せる操作がありません。");
    }
  };


  useEffect(() => {
    const handleUndoShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== "z") return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']")) return;
      event.preventDefault();
      void handleUndo();
    };
    window.addEventListener("keydown", handleUndoShortcut);
    return () => window.removeEventListener("keydown", handleUndoShortcut);
  }, [projectId, undo]);

  const saveCurrentPage = () => {
    if (!selectedNode) return;
    void updateNode({
      ...selectedNode,
      pageNumber: pageNumber.trim(),
      title: title.trim() || "タイトル未設定",
      url: url.trim(),
      searchWords: searchWordsText.split(/[,，\n]/).map((word) => word.trim()).filter(Boolean),
      status,
      memo,
      cardColor,
    });
  };


  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      saveCurrentPage();
    };
    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  }, [selectedNode, pageNumber, title, url, searchWordsText, status, memo, cardColor]);

  if (isLoading) {
    return <main className="canvas-loading">キャンバスを読み込んでいます…</main>;
  }

  return (
    <main className={`canvas-shell${darkMode ? " theme-dark" : ""}`}>
      <header className="canvas-toolbar">
        <div className="canvas-toolbar-left">
          <button className="back-button" type="button" onClick={onBack}>← プロジェクト一覧</button>
          <div className="canvas-project-heading">
            <span className="eyebrow">CURRENT INVESTIGATION</span>
            <h1>{projectName}</h1>
          </div>
        </div>
        <div className="canvas-toolbar-actions">
          {storageInfo && <div className="storage-usage-indicator" title="このプロジェクトのおおよその保存容量">
        このプロジェクト：{formatBytes(storageInfo.projectBytes)}
        {storageInfo.usage !== undefined && storageInfo.quota ? <>
          {" "}／ ブラウザ全体：{formatBytes(storageInfo.usage)} / {formatBytes(storageInfo.quota)}
          {storageInfo.usage / storageInfo.quota >= 0.8 && <strong className="storage-warning"> 保存容量が残り少なくなっています</strong>}
        </> : null}
      </div>}
          <button className="theme-toggle-button" type="button" onClick={toggleDarkMode}>{darkMode ? "☀ ライト" : "☾ ダーク"}</button>
          <button className="theme-toggle-button" type="button" onClick={() => void handleUndo()} title="Ctrl+Z">↶ 元に戻す</button>
          <button className="theme-toggle-button" type="button" onClick={() => void handleExportProject()}>JSON書き出し</button>
          <button className="theme-toggle-button" type="button" onClick={() => importInputRef.current?.click()}>JSON読み込み</button>
          <input ref={importInputRef} className="sr-only" type="file" accept="application/json,.json" onChange={handleImportProject} />
          <button className="add-canvas-node" type="button" onClick={() => addPageNodeAtCenter()}>＋ ページカードを追加</button>
        </div>
      </header>

      {error && <p className="error-message canvas-error" role="alert">{error}</p>}
      {(selectedNodeIds.length >= 2 || groupEditorOpen) && (
        <div className="selection-toolbar" role="toolbar" aria-label="複数カード操作">
          <strong>{selectedNodeIds.length} 件選択中</strong>
          <button type="button" onClick={() => void handleDeleteMultiple()}>一括削除</button>
          <select aria-label="グループ背景色" value={groupColor} onChange={(event) => setGroupColor(event.target.value)}>
            <option value="#dce9f7">ブルー</option><option value="#bfe8d3">ミント</option><option value="#f6df9b">イエロー</option><option value="#efbfd0">ピンク</option><option value="#d3c1f0">パープル</option>
          </select>
          <button type="button" onClick={() => void handleGroupSelected()}>グループ化</button>
          {selectedStoredNodes.some((node) => node.groupId) && <>
            <button type="button" onClick={() => void handleUpdateSelectedGroups("name")}>グループ名を変更</button>
            <button type="button" onClick={() => void handleUpdateSelectedGroups("color")}>色を変更</button>
          </>}
          <button type="button" onClick={() => void handleUngroupSelected()}>グループ解除</button>
          <span className="selection-toolbar-divider" />
          <button type="button" onClick={() => void alignSelectedNodes("left")}>左揃え</button>
          <button type="button" onClick={() => void alignSelectedNodes("center-x")}>左右中央</button>
          <button type="button" onClick={() => void alignSelectedNodes("right")}>右揃え</button>
          <button type="button" onClick={() => void alignSelectedNodes("top")}>上揃え</button>
          <button type="button" onClick={() => void alignSelectedNodes("center-y")}>上下中央</button>
          <button type="button" onClick={() => void alignSelectedNodes("bottom")}>下揃え</button>
          <button type="button" onClick={() => void alignSelectedNodes("distribute-x")}>横等間隔</button>
          <button type="button" onClick={() => void alignSelectedNodes("distribute-y")}>縦等間隔</button>
        </div>
      )}

      <div className="canvas-workspace-body">
        <aside className={`page-index-sidebar${pageListOpen ? " is-open" : " is-closed"}`}>
          <button type="button" className="page-index-tab" onClick={() => setPageListOpen((open) => !open)} aria-expanded={pageListOpen}>
            <span>一覧</span>
            <span aria-hidden="true">{pageListOpen ? "‹" : "›"}</span>
          </button>
          {pageListOpen && <div className="page-index-panel">
            <div className="page-index-heading">
              <strong>ページ一覧</strong>
              <span>{storedNodes.filter((node) => node.projectId === projectId && node.kind === "page").length} 件</span>
            </div>
            <div className="page-index-tools">
              <input aria-label="ページ検索" value={pageSearch} onChange={(event) => setPageSearch(event.target.value)} placeholder="番号・タイトル・メモ・検索語…" />
              <select aria-label="調査状態で絞り込み" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
                <option value="all">すべての状態</option>
                <option value="uninvestigated">未調査</option>
                <option value="investigating">調査中</option>
                <option value="completed">調査済み</option>
              </select>
            </div>
            <div className="page-index-missing">
              {(() => {
                const pageNodes = storedNodes.filter((node) => node.projectId === projectId && node.kind === "page");
                const used = new Set(pageNodes.map((node) => node.pageNumber?.trim() ?? "").filter((value) => /^\d+$/.test(value)).map(Number));
                const max = Math.max(0, ...used);
                const missing = Array.from({ length: Math.max(0, Math.min(max, 10000) - 1) }, (_, index) => index + 1).filter((number) => !used.has(number));
                return missing.length > 0 ? <>
                  <span>未登録：</span>
                  {missing.slice(0, 12).map((number) => <button type="button" key={number} onClick={() => addPageNodeAtCenter(String(number))}>{number}</button>)}
                  {missing.length > 12 && <small>ほか {missing.length - 12} 件</small>}
                </> : <span>欠番なし</span>;
              })()}
            </div>
            <div className="page-index-items">
              {[...storedNodes]
                .filter((node) => {
                  if (node.projectId !== projectId || node.kind !== "page") return false;
                  if (statusFilter !== "all" && (node.status ?? "uninvestigated") !== statusFilter) return false;
                  const query = pageSearch.trim().toLocaleLowerCase();
                  if (!query) return true;
                  return [node.pageNumber, node.title, node.memo, node.url, ...(node.searchWords ?? [])]
                    .some((value) => (value ?? "").toLocaleLowerCase().includes(query));
                })
                .sort((a, b) => {
                  const an = Number(a.pageNumber); const bn = Number(b.pageNumber);
                  if (Number.isFinite(an) && Number.isFinite(bn) && an !== bn) return an - bn;
                  return (a.pageNumber ?? "").localeCompare(b.pageNumber ?? "", "ja", { numeric: true });
                })
                .map((node) => {
                  const firstLine = (node.memo ?? node.description ?? "").split(/\r?\n/).find((line) => line.trim()) ?? "";
                  const firstImage = images.find((image) => image.nodeId === node.id);
                  return <button type="button" key={node.id} className={`page-index-item${selectedNodeId === node.id ? " is-active" : ""}`} onClick={() => {
                    setSelectedNodeId(node.id);
                    flowInstanceRef.current?.fitView({ nodes: [{ id: node.id }], duration: 350, padding: 0.55 });
                  }}>
                    <span className="page-index-number">{node.pageNumber || "—"}</span>
                    <span className="page-index-main">
                      <strong>{node.title || "タイトル未設定"}</strong>
                      {firstLine && <small>{firstLine}</small>}
                    </span>
                    {firstImage && <span className="page-index-image"><CardImagePreview image={firstImage} /></span>}
                  </button>;
                })}
            </div>
          </div>}
        </aside>
        <section ref={canvasAreaRef} className="canvas-area" aria-label="調査キャンバス">
          <ReactFlow<BoardNode, BoardEdge>
            nodes={nodes}
            edges={edges as BoardEdge[]}
            nodeTypes={nodeTypes}
            onInit={(instance) => { flowInstanceRef.current = instance; }}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onNodeClick={(_event, node) => {
              if (node.type !== "group") setSelectedNodeId(node.id);
            }}
            onEdgeClick={(_event, edge) => {
              setSelectedEdgeIds([edge.id]);
              setSelectedNodeId(null);
              setSelectedNodeIds([]);
              setGroupEditorOpen(false);
            }}
            onPaneClick={() => { setSelectedNodeId(null); setSelectedNodeIds([]); setSelectedEdgeIds([]); setGroupEditorOpen(false); }}
            onSelectionChange={({ nodes: selected, edges: selectedEdges }) => {
              const edgeIds = selectedEdges.map((edge) => edge.id);
              // React Flow can briefly report an empty selection after an edge
              // click while its controlled edge state is updating. Do not clear
              // the explicit edge-click selection here; pane clicks clear it.
              if (edgeIds.length > 0) {
                setSelectedEdgeIds((current) => current.length === edgeIds.length && current.every((id) => edgeIds.includes(id)) ? current : edgeIds);
              }
              const ids = selected.map((node) => node.id);
              if (ids.length > 0) {
                // React Flow may emit the same selection repeatedly. Avoid
                // replacing state with a fresh array and triggering a render loop.
                setSelectedNodeIds((current) =>
                  current.length === ids.length && current.every((id) => ids.includes(id)) ? current : ids
                );
                setGroupEditorOpen((current) => current ? false : current);
              } else if (!groupEditorOpen) {
                setSelectedNodeIds((current) => current.length === 0 ? current : []);
              }
            }}
            onNodeDragStop={handleNodeDragStop}
            onMoveEnd={(_event, nextViewport) => void saveViewport(projectId, nextViewport)}
            defaultViewport={defaultViewport}
            fitView={!viewport}
            fitViewOptions={FIT_VIEW_OPTIONS}
            minZoom={0.2}
            maxZoom={2.5}
            nodesConnectable={true}
            elementsSelectable={true}
            panOnDrag={true}
            selectionOnDrag={true}
            selectionMode={SelectionMode.Partial}
            selectionKeyCode="Shift"
            multiSelectionKeyCode="Shift"
            zoomOnScroll={true}
            zoomOnPinch={true}
            preventScrolling={true}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
            <Controls position="bottom-left" />
            <MiniMap position="bottom-right" pannable zoomable />
          </ReactFlow>
        </section>
        {selectedNode && (
          <form className="page-inspector" onSubmit={(event) => event.preventDefault()}>
            <div className="page-inspector-heading">
              <div>
                <span className="eyebrow">PAGE CARD EDITOR</span>
                <strong>ページ情報</strong>
              </div>
              <button type="button" className="inspector-close" onClick={() => setSelectedNodeId(null)} aria-label="編集パネルを閉じる">×</button>
            </div>
            <div className="page-inspector-fields">
              <label>ページ番号<input value={pageNumber} onChange={(event) => setPageNumber(event.target.value)} placeholder="例：0" /></label>
              <label>ページタイトル<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="ページ名" /></label>
              <label className="page-inspector-url">URL<input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" /></label>
              <label>検索ワード<input className="page-search-words-input" value={searchWordsText} onChange={(event) => setSearchWordsText(event.target.value)} placeholder="カンマ区切りで複数入力" /></label>
              <label>カードの色
                <select value={cardColor} onChange={(event) => setCardColor(event.target.value as typeof cardColor)}>
                  <option value="default">標準</option>
                  <option value="blue">ブルー</option>
                  <option value="mint">ミント</option>
                  <option value="yellow">イエロー</option>
                  <option value="pink">ピンク</option>
                  <option value="purple">パープル</option>
                </select>
              </label>
              <div className="page-inspector-memo">
                <label htmlFor="page-memo-textarea">調査メモ</label>
                <div className="memo-format-toolbar" aria-label="メモの文字装飾">
                  <button type="button" title="太字" aria-label="選択範囲を太字にする" onMouseDown={(event) => event.preventDefault()} onClick={() => applyMemoFormat("**")}><strong>B</strong></button>
                  <button type="button" title="取り消し線" aria-label="選択範囲に取り消し線を付ける" onMouseDown={(event) => event.preventDefault()} onClick={() => applyMemoFormat("~~")}><s>S</s></button>
                  <select aria-label="選択範囲の文字色" defaultValue="" onChange={(event) => { if (event.target.value) applyMemoColor(event.target.value); event.target.value = ""; }}>
                    <option value="">文字色</option><option value="#263b59">ネイビー</option><option value="#2563eb">ブルー</option><option value="#16845b">グリーン</option><option value="#b7791f">オレンジ</option><option value="#d1436f">ピンク</option><option value="#805ad5">パープル</option><option value="#d14343">レッド</option>
                  </select>
                  <span>文字を選択して装飾・色を変更</span>
                </div>
                <textarea id="page-memo-textarea" ref={memoTextareaRef} value={memo} onSelect={(event) => { memoSelectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }} onChange={(event) => setMemo(event.target.value)} placeholder="調査で分かったこと、気になる点、次に確認することなど…" rows={9} />
              </div>
              <section
                className="page-images-section"
                aria-label="ページ画像"
                onDragOver={(event) => {
                  event.preventDefault();
                  if (event.dataTransfer.types.includes("application/x-arg-image-id")) {
                    event.dataTransfer.dropEffect = "move";
                  }
                }}
                onDrop={(event) => {
                  if (event.dataTransfer.types.includes("application/x-arg-image-id")) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                  handleImageDrop(event);
                }}
              >
                <div className="page-images-heading">
                  <strong>画像資料</strong>
                  <span>{images.filter((image) => image.nodeId === selectedNode.id).length} 枚</span>
                </div>
                <input ref={imageInputRef} className="sr-only" type="file" accept="image/*" multiple onChange={handleImageFiles} />
                <button type="button" className="add-page-images" onClick={() => imageInputRef.current?.click()}>＋ 画像を追加</button>
                <div className="page-images-grid">
                  {images.filter((image) => image.nodeId === selectedNode.id).map((image, imageIndex, imageList) =>
                    <div
                      className="page-image-item"
                      key={image.id}
                      draggable
                      onDragStart={(event) => {
                        event.stopPropagation();
                        event.dataTransfer.setData("application/x-arg-image-id", image.id);
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        const draggedId = event.dataTransfer.getData("application/x-arg-image-id");
                        if (draggedId && draggedId !== image.id) void reorderNodeImages(projectId, selectedNode.id, draggedId, image.id);
                      }}
                    >
                      <StoredImageThumbnail image={image} onClick={() => setPreviewImage(image)} />
                      <button type="button" className="delete-page-image" aria-label={image.name + "を削除"} onClick={() => void deleteNodeImage(image.id)}>×</button>
                      <div className="mobile-image-order-controls">
                        <button type="button" disabled={imageIndex === 0} aria-label="画像を前へ" onClick={() => void reorderNodeImages(projectId, selectedNode.id, image.id, imageList[imageIndex - 1].id)}>←</button>
                        <button type="button" disabled={imageIndex === imageList.length - 1} aria-label="画像を後ろへ" onClick={() => void reorderNodeImages(projectId, selectedNode.id, image.id, imageList[imageIndex + 1].id)}>→</button>
                      </div>
                      <span title={image.name}>{image.name}</span>
                    </div>
                  )}
                </div>
                <p className="page-images-hint">画像をここへドラッグ＆ドロップ、またはコピーした画像を Ctrl+V で貼り付けできます。画像はこのブラウザ内に保存されます。</p>
              </section>
              <div className="page-inspector-actions">
                <div className="memo-save-status" aria-live="polite">{memoSaveState === "saving" ? "メモを保存中…" : "✓ メモは自動保存されます"}</div>
                <label>調査状態<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
                  <option value="uninvestigated">未調査</option>
                  <option value="investigating">調査中</option>
                  <option value="completed">調査済み</option>
                </select></label>
                <button className="delete-page-button" type="button" onClick={() => void handleDeleteSelectedNode()}>このカードを削除</button>
              </div>
            </div>
          </form>
        )}
      </div>
      {previewImage && (
        <div className="image-preview-backdrop" role="presentation" onClick={() => setPreviewImage(null)}>
          <div className="image-preview-dialog" role="dialog" aria-modal="true" aria-label={previewImage.name} onClick={(event) => event.stopPropagation()}>
            <button type="button" className="image-preview-close" onClick={() => setPreviewImage(null)} aria-label="閉じる">×</button>
            {previewImageUrl && <img src={previewImageUrl} alt={previewImage.name} />}
            <span>{previewImage.name}</span>
          </div>
        </div>
      )}
      <footer className="canvas-footer">
        <span>クリック：カード情報を編集</span>
        <span>ドラッグ：カード移動</span>
        <span>四隅：カードサイズ変更</span>
        <span>Ctrl+Z：元に戻す</span>
        <span>Shift＋ドラッグ：複数カードを範囲選択</span>
        <span>ホイール回転／ピンチ：ズーム</span>
        <span>カード右の丸から別カード左の丸へドラッグ：接続</span>
        <span>接続線をクリックして選択 → Delete：線を削除</span>
        <a href="https://reactflow.dev" target="_blank" rel="noreferrer">Canvas powered by React Flow</a>

      </footer>
    </main>
  );
}

export default CanvasWorkspace;
