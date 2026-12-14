export interface CanvasNodeRecord {
  id: string;
  projectId: string;
  position: { x: number; y: number };
  title: string;
  description: string;
  /** Missing on older records; treated as a temporary card for compatibility. */
  kind?: "page" | "temporary";
  pageNumber?: string;
  url?: string;
  searchWords?: string[];
  status?: "uninvestigated" | "investigating" | "completed";
  /** Per-page investigation notes. Optional for compatibility with existing records. */
  memo?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CanvasViewportRecord {
  projectId: string;
  x: number;
  y: number;
  zoom: number;
  updatedAt: number;
}
