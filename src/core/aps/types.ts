export interface HubSummary {
  id: string;
  name: string;
  region?: string;
  type?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  status?: string;
  hubId: string;
}

export interface ProjectUserSummary {
  id: string;
  name: string;
  email: string;
  status?: string;
  companyId?: string | null;
  companyName?: string | null;
  roles: Array<{ id: string; name: string }>;
  accessLevels?: {
    accountAdmin?: boolean;
    projectAdmin?: boolean;
    executive?: boolean;
  };
  products: Array<{ key: string; access: string }>;
}

export interface FolderNode {
  id: string;
  name: string;
  path: string;
  children: FolderNode[];
}

export type PermissionSubjectType = "USER" | "COMPANY" | "ROLE";

export type PermissionGrantKind = "explicit" | "inherited" | "both";

export interface FolderPermissionRow {
  folderId: string;
  folderPath: string;
  subjectId: string;
  subjectType: string;
  name: string;
  email?: string;
  autodeskId?: string;
  userType?: string;
  subjectStatus?: string;
  actions: string[];
  inheritActions: string[];
  explicitActions: string[];
  inheritedActions: string[];
  effectiveActions: string[];
  grant: PermissionGrantKind;
  explicitLevel: string;
  inheritedLevel: string;
  effectiveLevel: string;
}

export interface PermissionSubject {
  id: string;
  type: string;
  name: string;
  email?: string;
  key: string;
}

export interface PermissionMatrixCell {
  grant: PermissionGrantKind;
  explicitLevel: string;
  inheritedLevel: string;
  effectiveLevel: string;
  explicitActions: string[];
  inheritedActions: string[];
  effectiveActions: string[];
}

export interface PermissionMatrixRow {
  folderId: string;
  folderPath: string;
  cells: Record<string, PermissionMatrixCell | null>;
}

export interface PermissionMatrix {
  folders: Array<{ id: string; path: string; name: string }>;
  subjects: PermissionSubject[];
  rows: PermissionMatrixRow[];
}

export interface FolderPermissionAudit {
  tree: FolderNode[];
  folders: Array<{ id: string; name: string; path: string }>;
  rows: FolderPermissionRow[];
}

export interface ReviewSummary {
  id: string;
  name: string;
  status: string;
  sequenceId?: number;
  createdAt?: string;
  finishedAt?: string;
}

export interface IssueSummary {
  id: string;
  displayId?: number;
  title: string;
  status: string;
  assignedTo?: string;
  dueDate?: string;
}

export interface StatusCounts {
  total: number;
  byStatus: Record<string, number>;
}

export interface JsonApiResource {
  type: string;
  id: string;
  attributes?: {
    name?: string;
    displayName?: string;
    region?: string;
    status?: string;
    extension?: {
      type?: string;
    };
  };
}
