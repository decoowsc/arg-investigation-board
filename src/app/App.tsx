import { useEffect, useState, type FormEvent } from "react";
import { db } from "../db/database";
import { useProjectStore } from "../stores/projectStore";
import CanvasWorkspace from "./CanvasWorkspace";

function App() {
  const {
    projects, activeProjectId, isLoading, error, loadProjects,
    createProject, renameProject, deleteProject, selectProject,
  } = useProjectStore();
  const [newProjectName, setNewProjectName] = useState("");
  const [showCanvas, setShowCanvas] = useState(false);
  const [canvasRouteLoaded, setCanvasRouteLoaded] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const activeProject = projects.find((project) => project.id === activeProjectId);

  useEffect(() => {
    void loadProjects();
    void db.appSettings.get("darkMode").then((setting) => setDarkMode(setting?.value === "true"));
  }, [loadProjects]);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    void db.appSettings.put({ key: "darkMode", value: String(next) });
  };

  useEffect(() => {
    if (isLoading || canvasRouteLoaded || !activeProjectId) return;
    let cancelled = false;
    void (async () => {
      try {
        const savedRoute = await db.appSettings.get("activeCanvasProjectId");
        if (!cancelled && savedRoute?.value === activeProjectId) setShowCanvas(true);
      } finally {
        if (!cancelled) setCanvasRouteLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [isLoading, activeProjectId, canvasRouteLoaded]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await createProject(newProjectName);
    if (!useProjectStore.getState().error) setNewProjectName("");
    setShowCanvas(false);
  };

  const handleOpenSample = async () => {
    try {
      let sampleId = (await db.appSettings.get("sampleProjectId"))?.value;
      let sampleProject = sampleId ? useProjectStore.getState().projects.find((project) => project.id === sampleId) : undefined;

      if (!sampleProject) {
        await createProject("サンプル");
        sampleId = useProjectStore.getState().activeProjectId ?? undefined;
        if (!sampleId) throw new Error("サンプルプロジェクトを作成できませんでした。");

        const now = Date.now();
        const topId = crypto.randomUUID();
        const newsId = crypto.randomUUID();
        const contactId = crypto.randomUUID();
        const nodes = [
          {
            id: topId, projectId: sampleId, position: { x: -185.26089364759207, y: 19.403735272099553 },
            title: "TOP", description: "", kind: "page" as const, createdAt: now, updatedAt: now,
            pageNumber: "1", url: "https://x.com/deco_otaku", searchWords: [], status: "completed" as const,
            width: 314, height: 156, memo: "", cardColor: "default" as const,
          },
          {
            id: newsId, projectId: sampleId, position: { x: 210.4862478960143, y: -56.496547051399915 },
            title: "ニュース", description: "", kind: "page" as const, createdAt: now + 1, updatedAt: now + 1,
            pageNumber: "2", url: "https://x.com/deco_otaku", searchWords: ["事件", "警察"], status: "investigating" as const,
            width: 330, height: 141, memo: "", cardColor: "blue" as const,
          },
          {
            id: contactId, projectId: sampleId, position: { x: 209.29461427778847, y: 130.5656710055152 },
            title: "問い合わせ", description: "", kind: "page" as const, createdAt: now + 2, updatedAt: now + 2,
            pageNumber: "3", url: "https://x.com/deco_otaku", searchWords: ["メール"], status: "uninvestigated" as const,
            width: 328, height: 139, memo: "", cardColor: "yellow" as const,
          },
        ];
        const edges = [
          { id: crypto.randomUUID(), projectId: sampleId, source: topId, target: newsId, type: "smoothstep" },
          { id: crypto.randomUUID(), projectId: sampleId, source: topId, target: contactId, type: "smoothstep" },
        ];
        await db.transaction("rw", [db.canvasNodes, db.canvasEdges, db.canvasViewports, db.appSettings], async () => {
          await db.canvasNodes.bulkAdd(nodes);
          await db.canvasEdges.bulkAdd(edges);
          await db.canvasViewports.put({
            projectId: sampleId!, x: 399.04257629712356, y: 249.4893428854196,
            zoom: 1.088188204120155, updatedAt: now,
          });
          await db.appSettings.put({ key: "sampleProjectId", value: sampleId! });
        });
        await loadProjects();
      }

      if (!sampleId) throw new Error("サンプルプロジェクトを開けませんでした。");
      await selectProject(sampleId);
      openCanvas(sampleId);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "サンプルを開けませんでした。");
    }
  };

  const handleRename = async (id: string, currentName: string) => {
    const nextName = window.prompt("新しいプロジェクト名を入力してください。", currentName);
    if (nextName === null) return;
    await renameProject(id, nextName);
  };

  const handleDelete = async (id: string, name: string) => {
    const confirmed = window.confirm(`「${name}」を削除しますか？\nこの操作は取り消せません。`);
    if (confirmed) {
      await deleteProject(id);
      if (id === activeProjectId) await db.appSettings.delete("activeCanvasProjectId");
      setShowCanvas(false);
    }
  };

  const openCanvas = (projectId: string) => {
    void db.appSettings.put({ key: "activeCanvasProjectId", value: projectId });
    setShowCanvas(true);
  };

  if (showCanvas && activeProject) {
    return <CanvasWorkspace projectId={activeProject.id} projectName={activeProject.name} onBack={() => {
      void db.appSettings.delete("activeCanvasProjectId");
      setShowCanvas(false);
    }} />;
  }

  return (
    <main className={`app-shell dashboard-shell${darkMode ? " theme-dark" : ""}`}>
      <header className="app-header dashboard-header">
        <a className="brand" href="#home" aria-label="ARG Investigation Board ホーム">
          <div className="brand-mark" aria-hidden="true">A</div>
          <div><h1>ARG Investigation Board</h1><p>ARG調査を、ひとつのキャンバスに。</p></div>
        </a>
        <div className="app-header-actions">
          <span className="version-label">LOCAL WORKSPACE</span>
          <button className="theme-toggle-button" type="button" onClick={toggleDarkMode}>{darkMode ? "☀ ライト" : "☾ ダーク"}</button>
        </div>
      </header>

      <section className="workspace dashboard-workspace">
        <div className="dashboard-intro">
          <div>
            <p className="eyebrow">YOUR INVESTIGATIONS</p>
            <h2>調査プロジェクト</h2>
            <p className="section-description">ARGごとに情報を整理して、発見や仮説をひとつの場所に。</p>
          </div>
          <div className="dashboard-project-total"><strong>{projects.length.toString().padStart(2, "0")}</strong><span>PROJECTS</span></div>
        </div>

        <form className="create-project dashboard-create" onSubmit={handleCreate}>
          <label className="sr-only" htmlFor="new-project-name">新しいプロジェクト名</label>
          <span className="create-project-symbol" aria-hidden="true">＋</span>
          <input id="new-project-name" value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} placeholder="新しいARGプロジェクト名" maxLength={80} />
          <button type="submit" disabled={!newProjectName.trim()}>プロジェクトを作成 <span aria-hidden="true">→</span></button>
        </form>

        <div className="sample-project-callout">
          <div>
            <strong>はじめての方へ</strong>
            <span>サンプルの調査ボードを開いて、カードや接続線の使い方を確認できます。</span>
          </div>
          <button type="button" onClick={() => void handleOpenSample()}>サンプルを見る <span aria-hidden="true">↗</span></button>
        </div>

        {error && <p className="error-message" role="alert">{error}</p>}
        {isLoading ? (
          <div className="empty-state"><p>プロジェクトを読み込んでいます…</p></div>
        ) : projects.length === 0 ? (
          <div className="empty-state dashboard-empty">
            <div className="empty-icon" aria-hidden="true">＋</div>
            <h3>最初の調査プロジェクトを作成しましょう</h3>
            <p>プロジェクトを作成すると、専用の調査キャンバスとデータ領域が用意されます。</p>
          </div>
        ) : (
          <div className="project-grid dashboard-project-grid">
            {projects.map((project, index) => {
              const isActive = project.id === activeProjectId;
              return (
                <article className={`project-card dashboard-project-card${isActive ? " is-active" : ""}`} key={project.id}>
                  <button className="project-main dashboard-project-main" type="button" onClick={() => void selectProject(project.id)} aria-pressed={isActive}>
                    <span className="project-card-icon" aria-hidden="true">⌘</span>
                    <span className="project-card-copy">
                      <small className="project-index-label">INVESTIGATION {String(index + 1).padStart(2, "0")}</small>
                      <strong>{project.name}</strong>
                      <small>作成日 · {new Date(project.createdAt).toLocaleDateString("ja-JP")}</small>
                    </span>
                    {isActive && <span className="active-label"><span aria-hidden="true">●</span> 選択中</span>}
                  </button>
                  <div className="dashboard-project-bottom">
                    <div className="project-actions">
                      <button type="button" onClick={() => void handleRename(project.id, project.name)}>名前を変更</button>
                      <button className="delete-button" type="button" onClick={() => void handleDelete(project.id, project.name)}>削除</button>
                    </div>
                    <button className="open-canvas-button" type="button" onClick={() => { if (activeProjectId !== project.id) void selectProject(project.id).then(() => openCanvas(project.id)); else openCanvas(project.id); }}>
                      調査を開く <span aria-hidden="true">↗</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <div className="dashboard-privacy"><span aria-hidden="true">▣</span> データはこのブラウザ内に保存されます。外部サーバーには送信されません。</div>
      </section>

      <footer className="app-footer dashboard-footer">
        <span>ARG INVESTIGATION BOARD</span><span>LOCAL-FIRST · PRIVATE BY DESIGN</span>
        <nav className="feedback-links" aria-label="お問い合わせ・フィードバック">
          <strong>不具合報告・ご要望</strong>
          <a href="https://x.com/deco_otaku" target="_blank" rel="noreferrer">X</a>
          <a href="https://discord.gg/D4YZn4ARP" target="_blank" rel="noreferrer">Discord</a>
          <a href="mailto:hello.from.deco@gmail.com">メール</a>
        </nav>

      </footer>
    </main>
  );
}

export default App;
