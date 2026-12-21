import {
  grantKind,
  permissionLevel,
  unionActions,
  uniqueActions,
} from "./permission-levels.js";
import {
  resolveSubjectEmail,
  resolveSubjectName,
  subjectKey,
  type SubjectDirectory,
} from "./subjects.js";
import type {
  FolderNode,
  FolderPermissionRow,
  PermissionMatrix,
  PermissionMatrixCell,
  PermissionSubject,
} from "./types.js";

export function normalizePermissionRow(input: {
  folder: Pick<FolderNode, "id" | "path">;
  permission: Record<string, unknown>;
  directory: SubjectDirectory;
}): FolderPermissionRow | undefined {
  const subjectId = stringValue(input.permission.subjectId);
  const subjectType = stringValue(input.permission.subjectType);
  if (!subjectId || !subjectType) {
    return undefined;
  }

  const explicitActions = uniqueActions(stringArray(input.permission.actions));
  const inheritedActions = uniqueActions(stringArray(input.permission.inheritActions));
  const grant = grantKind(explicitActions, inheritedActions);
  if (grant === "none") {
    return undefined;
  }

  const autodeskId = optionalString(input.permission.autodeskId);
  const name = resolveSubjectName({
    subjectType,
    subjectId,
    apiName: optionalString(input.permission.name),
    autodeskId,
    directory: input.directory,
  });
  const email = resolveSubjectEmail({
    subjectType,
    subjectId,
    apiEmail: optionalString(input.permission.email),
    directory: input.directory,
  });
  const effectiveActions = unionActions(explicitActions, inheritedActions);

  return {
    folderId: input.folder.id,
    folderPath: input.folder.path,
    subjectId,
    subjectType,
    name,
    email,
    autodeskId,
    userType: optionalString(input.permission.userType),
    subjectStatus: optionalString(input.permission.subjectStatus),
    actions: explicitActions,
    inheritActions: inheritedActions,
    explicitActions,
    inheritedActions,
    effectiveActions,
    grant,
    explicitLevel: permissionLevel(explicitActions),
    inheritedLevel: permissionLevel(inheritedActions),
    effectiveLevel: permissionLevel(effectiveActions),
  };
}

export function collectSubjects(rows: FolderPermissionRow[]): PermissionSubject[] {
  const subjects = new Map<string, PermissionSubject>();
  for (const row of rows) {
    const key = subjectKey(row.subjectType, row.subjectId);
    if (!subjects.has(key)) {
      subjects.set(key, {
        id: row.subjectId,
        type: row.subjectType,
        name: row.name,
        email: row.email,
        key,
      });
    }
  }
  return [...subjects.values()].sort((left, right) => {
    const typeOrder = left.type.localeCompare(right.type);
    if (typeOrder !== 0) {
      return typeOrder;
    }
    return left.name.localeCompare(right.name);
  });
}

export function buildPermissionMatrix(
  folders: Array<Pick<FolderNode, "id" | "name" | "path">>,
  rows: FolderPermissionRow[],
): PermissionMatrix {
  const subjects = collectSubjects(rows);
  const rowsByFolder = new Map<string, FolderPermissionRow[]>();
  for (const row of rows) {
    const existing = rowsByFolder.get(row.folderId) ?? [];
    existing.push(row);
    rowsByFolder.set(row.folderId, existing);
  }

  return {
    folders: folders.map((folder) => ({
      id: folder.id,
      path: folder.path,
      name: folder.name,
    })),
    subjects,
    rows: folders.map((folder) => {
      const folderRows = rowsByFolder.get(folder.id) ?? [];
      const cells: Record<string, PermissionMatrixCell | null> = {};
      for (const subject of subjects) {
        const match = folderRows.find(
          (row) =>
            row.subjectId === subject.id && row.subjectType === subject.type,
        );
        cells[subject.key] = match ? toMatrixCell(match) : null;
      }
      return {
        folderId: folder.id,
        folderPath: folder.path,
        cells,
      };
    }),
  };
}

export function formatMatrixCell(cell: PermissionMatrixCell | null): string {
  if (!cell) {
    return "";
  }

  switch (cell.grant) {
    case "explicit":
      return `${cell.effectiveLevel} (explicit)`;
    case "inherited":
      return `${cell.effectiveLevel} (inherited)`;
    case "both":
      return `${cell.effectiveLevel} (both; explicit: ${cell.explicitLevel}; inherited: ${cell.inheritedLevel})`;
    default: {
      const exhaustive: never = cell.grant;
      return exhaustive;
    }
  }
}

export function matrixTable(matrix: PermissionMatrix): {
  columns: string[];
  rows: Array<Record<string, string>>;
} {
  const subjectColumns = matrix.subjects.map((subject) => subjectLabel(subject));
  const columns = ["folder", ...subjectColumns];
  return {
    columns,
    rows: matrix.rows.map((row) => {
      const record: Record<string, string> = { folder: row.folderPath };
      for (const subject of matrix.subjects) {
        record[subjectLabel(subject)] = formatMatrixCell(row.cells[subject.key] ?? null);
      }
      return record;
    }),
  };
}

export function subjectLabel(subject: PermissionSubject): string {
  return `${subject.name} (${subject.type})`;
}

function toMatrixCell(row: FolderPermissionRow): PermissionMatrixCell {
  return {
    grant: row.grant,
    explicitLevel: row.explicitLevel,
    inheritedLevel: row.inheritedLevel,
    effectiveLevel: row.effectiveLevel,
    explicitActions: row.explicitActions,
    inheritedActions: row.inheritedActions,
    effectiveActions: row.effectiveActions,
  };
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}
