import Dexie, { type Table } from "dexie";
import type { AppSetting, ArgProject } from "../types/project";
import type { CanvasNodeRecord, CanvasViewportRecord } from "../types/canvas";

class InvestigationDatabase extends Dexie {
  projects!: Table<ArgProject, string>;
  appSettings!: Table<AppSetting, string>;
  canvasNodes!: Table<CanvasNodeRecord, string>;
  canvasViewports!: Table<CanvasViewportRecord, string>;

  constructor() {
    super("arg-investigation-board");
    this.version(1).stores({
      projects: "id, name, updatedAt",
      appSettings: "key",
    });
    this.version(2).stores({
      projects: "id, name, updatedAt",
      appSettings: "key",
      canvasNodes: "id, projectId, updatedAt",
      canvasViewports: "projectId, updatedAt",
    });
  }
}

export const db = new InvestigationDatabase();
export const ACTIVE_PROJECT_KEY = "activeProjectId";
