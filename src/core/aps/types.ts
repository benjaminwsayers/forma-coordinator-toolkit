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
  type?: string;
  classification?: string;
  platform?: string;
  jobNumber?: string;
  startDate?: string;
  endDate?: string;
  createdAt?: string;
  updatedAt?: string;
  hubId: string;
}

export interface ProjectListFilters {
  status?: string;
  name?: string;
  classification?: string;
}

export interface HubListFilters {
  name?: string;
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
      data?: {
        projectType?: string;
      };
    };
  };
}
