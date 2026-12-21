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
  roleIds?: string[];
  roles: Array<{ id: string; name: string }>;
  accessLevels?: {
    accountAdmin?: boolean;
    projectAdmin?: boolean;
    executive?: boolean;
  };
  products: Array<{ key: string; access: string }>;
}

export interface AccProjectDetails {
  id: string;
  name?: string;
  accountId?: string;
}

export interface CompanySummary {
  id: string;
  name: string;
  trade?: string;
  status?: string;
}

export interface UserRoleSummary {
  id: string;
  name: string;
  status?: string;
  projectIds: string[];
}

export interface FolderNode {
  id: string;
  name: string;
  path: string;
  children: FolderNode[];
}

export interface FolderPermissionRow {
  folderId: string;
  folderPath: string;
  subjectId: string;
  subjectType: string;
  name: string;
  email?: string;
  actions: string[];
  inheritActions: string[];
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
