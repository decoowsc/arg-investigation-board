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
      </footer>
    </main>
  );
}

export default App;
