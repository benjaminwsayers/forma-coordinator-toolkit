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
  workflowId?: string;
  workflowName?: string;
  currentStepId?: string;
  currentStepName?: string;
  currentStepDueDate?: string;
  createdAt?: string;
  updatedAt?: string;
  finishedAt?: string;
}

export interface ReviewWorkflowStepSummary {
  id: string;
  name: string;
  type?: string;
}

export interface ReviewWorkflowSummary {
  id: string;
  name: string;
  status: string;
  description?: string;
  stepCount: number;
  steps: ReviewWorkflowStepSummary[];
  createdAt?: string;
  updatedAt?: string;
}

export interface IssueSummary {
  id: string;
  displayId?: number;
  title: string;
  status: string;
  issueTypeId?: string;
  issueSubtypeId?: string;
  type?: string;
  subtype?: string;
  assignedTo?: string;
  assignedToType?: string;
  dueDate?: string;
  overdue?: boolean;
}

export interface IssueTypeSummary {
  id: string;
  title: string;
  subtypes: Array<{ id: string; title: string }>;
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

export interface HubWarning {
  httpStatus?: string;
  title?: string;
  detail?: string;
}

export interface HubInspection {
  hubs: HubSummary[];
  warnings: HubWarning[];
}
