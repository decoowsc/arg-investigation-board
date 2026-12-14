import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type ChangeEvent, type DragEvent as ReactDragEvent } from "react";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Handle,
  Position,
  ReactFlow,
  type Node,
  type NodeProps,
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
  images?: CanvasImageRecord[];
}

type BoardNode = Node<CardData, "board" | "page">;
type BoardEdge = Edge & CanvasEdgeRecord;

const statusLabels = {
  uninvestigated: "未調査",
  investigating: "調査中",
  completed: "調査済み",
} as const;

function renderMemoPreview(value: string): ReactNode {
  const pattern = /(\*\*[^*]+\*\*|~~[^~]+~~)/g;
  return value.split(pattern).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("~~") && part.endsWith("~~")) return <s key={index}>{part.slice(2, -2)}</s>;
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

function TemporaryCard({ data }: NodeProps<BoardNode>) {
  return (
    <article className="board-card">
      <Handle type="target" position={Position.Left} className="page-card-handle" />
      <Handle type="source" position={Position.Right} className="page-card-handle" />
      <span className="board-card-kicker">ARG BOARD · TEMPORARY CARD</span>
      <h3>{data.title}</h3>
      {data.description && <p>{data.description}</p>}
      <div className="board-card-grip">ドラッグして移動</div>
    </article>
  );
}

function PageCard({ data }: NodeProps<BoardNode>) {
  const status = data.status ?? "uninvestigated";
  const url = safeExternalUrl(data.url);
  return (
    <article className="page-card">
      <Handle type="target" position={Position.Left} className="page-card-handle" />
      <Handle type="source" position={Position.Right} className="page-card-handle" />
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
      <div className="page-card-grip">カードを選択して情報を編集 · ドラッグして移動</div>
    </article>
  );
}

const nodeTypes = { board: TemporaryCard, page: PageCard };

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
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [previewImage, setPreviewImage] = useState<CanvasImageRecord | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState("");
  const [memoSaveState, setMemoSaveState] = useState<"saved" | "saving">("saved");
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    void loadCanvas(projectId);
  }, [projectId, loadCanvas]);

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

  const convertedNodes = useMemo(
    () => storedNodes
      .filter((node) => node.projectId === projectId)
      .map((node): BoardNode => ({
        id: node.id,
        type: node.kind === "page" ? "page" : "board",
        position: node.position,
        data: {
          title: node.title,
          description: node.description,
          kind: node.kind,
          pageNumber: node.pageNumber,
          url: node.url,
          searchWords: node.searchWords,
          status: node.status,
          memo: node.memo,
          images: images.filter((image) => image.nodeId === node.id),
        },
      })),
    [storedNodes, images, projectId],
  );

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
    setMemoSaveState("saved");
  }, [selectedNode?.id, selectedNode?.updatedAt]);

  useEffect(() => {
    if (!selectedNode || memo === (selectedNode.memo ?? "")) return;
    setMemoSaveState("saving");
    const timer = window.setTimeout(() => {
      void updateNode({ ...selectedNode, memo }).then(() => setMemoSaveState("saved"));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [memo, selectedNode?.id, selectedNode?.memo, selectedNode?.updatedAt, updateNode]);

  const applyMemoFormat = (marker: "**" | "~~") => {
    const textarea = memoTextareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = memo.slice(start, end);
    const nextMemo = memo.slice(0, start) + marker + selected + marker + memo.slice(end);
    setMemo(nextMemo);
    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + marker.length, end + marker.length);
    }, 0);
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
    const next = applyEdgeChanges(changes, edges as BoardEdge[]);
    void saveEdges(projectId, next as BoardEdge[]);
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
      if (event.key !== "Delete" || !selectedNode) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (
        target.isContentEditable ||
        target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']")
      )) return;
      event.preventDefault();
      void handleDeleteSelectedNode();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedNode?.id, projectId, deleteNode]);

  const handleNodesChange = (changes: NodeChange<BoardNode>[]) => {
    setNodes((current) => applyNodeChanges<BoardNode>(changes, current));
  };

  const handleNodeDragStop = (_event: MouseEvent | TouchEvent, _node: BoardNode, flowNodes: BoardNode[]) => {
    const records: CanvasNodeRecord[] = flowNodes.map((node) => {
      const stored = storedNodes.find((item) => item.id === node.id);
      return stored ? { ...stored, position: node.position } : {
        id: node.id,
        projectId,
        position: node.position,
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

  const handleSavePage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedNode) return;
    void updateNode({
      ...selectedNode,
      pageNumber: pageNumber.trim(),
      title: title.trim() || "タイトル未設定",
      url: url.trim(),
      searchWords: searchWordsText.split(/[,，\n]/).map((word) => word.trim()).filter(Boolean),
      status,
    });
  };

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
          <button className="theme-toggle-button" type="button" onClick={toggleDarkMode}>{darkMode ? "☀ ライト" : "☾ ダーク"}</button>
          <button className="add-canvas-node" type="button" onClick={() => void addPageNode(projectId)}>＋ ページカードを追加</button>
        </div>
      </header>

      {error && <p className="error-message canvas-error" role="alert">{error}</p>}

      <div className="canvas-workspace-body">
        <section className="canvas-area" aria-label="調査キャンバス">
          <ReactFlow<BoardNode, BoardEdge>
            nodes={nodes}
            edges={edges as BoardEdge[]}
            nodeTypes={nodeTypes}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onNodeClick={(_event, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            onNodeDragStop={handleNodeDragStop}
            onMoveEnd={(_event, nextViewport) => void saveViewport(projectId, nextViewport)}
            defaultViewport={viewport ? { x: viewport.x, y: viewport.y, zoom: viewport.zoom } : undefined}
            fitView={!viewport}
            fitViewOptions={{ padding: 0.35 }}
            minZoom={0.2}
            maxZoom={2.5}
            nodesConnectable={true}
            elementsSelectable={true}
            panOnDrag={true}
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
          <form className="page-inspector" onSubmit={handleSavePage}>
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
              <label>検索ワード<input value={searchWordsText} onChange={(event) => setSearchWordsText(event.target.value)} placeholder="カンマ区切りで複数入力" /></label>
              <div className="page-inspector-memo">
                <label htmlFor="page-memo-textarea">調査メモ</label>
                <div className="memo-format-toolbar" aria-label="メモの文字装飾">
                  <button type="button" title="太字" aria-label="選択範囲を太字にする" onMouseDown={(event) => event.preventDefault()} onClick={() => applyMemoFormat("**")}><strong>B</strong></button>
                  <button type="button" title="取り消し線" aria-label="選択範囲に取り消し線を付ける" onMouseDown={(event) => event.preventDefault()} onClick={() => applyMemoFormat("~~")}><s>S</s></button>
                  <span>文字を選択してボタンを押すと装飾できます</span>
                </div>
                <textarea id="page-memo-textarea" ref={memoTextareaRef} value={memo} onChange={(event) => setMemo(event.target.value)} placeholder="調査で分かったこと、気になる点、次に確認することなど…" rows={9} />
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
                  {images.filter((image) => image.nodeId === selectedNode.id).map((image) =>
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
                      <span title={image.name}>{image.name}</span>
                    </div>
                  )}
                </div>
                <p className="page-images-hint">画像をここへドラッグ＆ドロップ、またはコピーした画像を Ctrl+V で貼り付けできます。画像はこのブラウザ内に保存されます。</p>
              </section>
              <div className="memo-save-status" aria-live="polite">{memoSaveState === "saving" ? "メモを保存中…" : "✓ メモは自動保存されます"}</div>
              <label>調査状態<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
                <option value="uninvestigated">未調査</option>
                <option value="investigating">調査中</option>
                <option value="completed">調査済み</option>
              </select></label>
              <button className="save-page-button" type="submit">変更を保存</button>
              <button className="delete-page-button" type="button" onClick={() => void handleDeleteSelectedNode()}>このカードを削除</button>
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
        <span>ドラッグ：カード移動</span>
        <span>背景ドラッグ：キャンバス移動</span>
        <span>ホイール / ピンチ：ズーム</span>
        <span>カード右の丸から別カード左の丸へドラッグ：接続</span>
        <a href="https://reactflow.dev" target="_blank" rel="noreferrer">Canvas powered by React Flow</a>
      </footer>
    </main>
  );
}

export default CanvasWorkspace;
