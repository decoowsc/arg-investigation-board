import Dexie, { type Table } from "dexie";
import type { AppSetting, ArgProject } from "../types/project";

class InvestigationDatabase extends Dexie {
  projects!: Table<ArgProject, string>;
  appSettings!: Table<AppSetting, string>;

  constructor() {
    super("arg-investigation-board");
    this.version(1).stores({
      projects: "id, name, updatedAt",
      appSettings: "key",
    });
  }
}

export const db = new InvestigationDatabase();
export const ACTIVE_PROJECT_KEY = "activeProjectId";
