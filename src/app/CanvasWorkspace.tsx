import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type Node,
  type NodeProps,
  type NodeChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCanvasStore } from "../stores/canvasStore";
import type { CanvasNodeRecord } from "../types/canvas";

type BoardNode = Node<{ title: string; description: string }, "board">;

function BoardCard({ data }: NodeProps<BoardNode>) {
  return (
    <article className="board-card">
      <span className="board-card-kicker">ARG BOARD · TEMPORARY CARD</span>
      <h3>{data.title}</h3>
      <p>{data.description}</p>
      <div className="board-card-grip">ドラッグして移動</div>
    </article>
  );
}

const nodeTypes = { board: BoardCard };

interface CanvasWorkspaceProps {
  projectId: string;
  projectName: string;
  onBack: () => void;
}

function CanvasWorkspace({ projectId, projectName, onBack }: CanvasWorkspaceProps) {
  const {
    nodes: storedNodes,
    viewport,
    isLoading,
    error,
    loadCanvas,
    addNode,
    saveNodePositions,
    saveViewport,
  } = useCanvasStore();
  const [nodes, setNodes] = useState<BoardNode[]>([]);

  useEffect(() => {
    void loadCanvas(projectId);
  }, [projectId, loadCanvas]);

  const convertedNodes = useMemo(
    () => storedNodes.map((node): BoardNode => ({
      id: node.id,
      type: "board",
      position: node.position,
      data: { title: node.title, description: node.description },
    })),
    [storedNodes],
  );

  useEffect(() => {
    setNodes(convertedNodes);
  }, [convertedNodes]);

  const handleNodesChange = (changes: NodeChange<BoardNode>[]) => {
    setNodes((current) => applyNodeChanges(changes, current));
  };

  const handleNodeDragStop = (_event: ReactMouseEvent | TouchEvent, _node: BoardNode) => {
    const records: CanvasNodeRecord[] = nodes.map((node) => {
      const stored = storedNodes.find((item) => item.id === node.id);
      return stored ? { ...stored, position: node.position } : {
        id: node.id,
        projectId,
        position: node.position,
        title: node.data.title,
        description: node.data.description,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    });
    void saveNodePositions(records);
  };

  if (isLoading) {
    return <main className="canvas-loading">キャンバスを読み込んでいます…</main>;
  }

  return (
    <main className="canvas-shell">
      <header className="canvas-toolbar">
        <div className="canvas-toolbar-left">
          <button className="back-button" type="button" onClick={onBack}>← プロジェクト一覧</button>
          <div className="canvas-project-heading">
            <span className="eyebrow">CURRENT INVESTIGATION</span>
            <h1>{projectName}</h1>
          </div>
        </div>
        <div className="canvas-toolbar-actions">
          <button className="add-canvas-node" type="button" onClick={() => void addNode(projectId)}>＋ 仮カードを追加</button>
        </div>
      </header>

      {error && <p className="error-message canvas-error" role="alert">{error}</p>}

      <section className="canvas-area" aria-label="調査キャンバス">
        <ReactFlow
          nodes={nodes}
          edges={[]}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onNodeDragStop={handleNodeDragStop}
          onMoveEnd={(_event, nextViewport) => void saveViewport(projectId, nextViewport)}
          defaultViewport={viewport ? { x: viewport.x, y: viewport.y, zoom: viewport.zoom } : undefined}
          fitView={!viewport}
          fitViewOptions={{ padding: 0.35 }}
          minZoom={0.2}
          maxZoom={2.5}
          nodesConnectable={false}
          elementsSelectable={true}
          panOnDrag={true}
          zoomOnScroll={true}
          zoomOnPinch={true}
          preventScrolling={true}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
          <Controls position="bottom-left" />
          <MiniMap position="bottom-right" pannable zoomable />
        </ReactFlow>
      </section>
      <footer className="canvas-footer">
        <span>ドラッグ：カード移動</span>
        <span>背景ドラッグ：キャンバス移動</span>
        <span>ホイール / ピンチ：ズーム</span>
      </footer>
    </main>
  );
}

export default CanvasWorkspace;
