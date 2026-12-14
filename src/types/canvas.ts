export interface CanvasNodeRecord {
  id: string;
  projectId: string;
  position: { x: number; y: number };
  width?: number;
  height?: number;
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
  /** Preset background color for the page card. */
  cardColor?: "default" | "blue" | "mint" | "yellow" | "pink" | "purple";
  /** Optional visual group metadata for related cards. */
  groupId?: string;
  groupName?: string;
  groupColor?: string;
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


/** Image files attached to an individual page card; stored locally in IndexedDB. */
export interface CanvasImageRecord {
  id: string;
  projectId: string;
  nodeId: string;
  name: string;
  mimeType: string;
  blob: Blob;
  order: number;
  createdAt: number;
}


/** A connection between two canvas cards, stored per project. */
export interface CanvasEdgeRecord {
  id: string;
  projectId: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  type?: string;
  animated?: boolean;
}
