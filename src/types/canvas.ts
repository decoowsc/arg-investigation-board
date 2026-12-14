export interface CanvasNodeRecord {
  id: string;
  projectId: string;
  position: { x: number; y: number };
  title: string;
  description: string;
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
