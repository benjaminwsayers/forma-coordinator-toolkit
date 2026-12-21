const FORMA_AND_DOCS_LEVELS: Array<{ level: string; actions: readonly string[] }> = [
  { level: "View only", actions: ["VIEW", "COLLABORATE"] },
  { level: "View/Download", actions: ["VIEW", "DOWNLOAD", "COLLABORATE"] },
  { level: "Upload only", actions: ["PUBLISH"] },
  {
    level: "View/Download+Publish markups",
    actions: ["VIEW", "DOWNLOAD", "COLLABORATE", "PUBLISH_MARKUP"],
  },
  {
    level: "View/Download+Upload",
    actions: ["PUBLISH", "VIEW", "DOWNLOAD", "COLLABORATE"],
  },
  {
    level: "View/Download+Publish markups+Upload",
    actions: ["PUBLISH", "VIEW", "DOWNLOAD", "COLLABORATE", "PUBLISH_MARKUP"],
  },
  {
    level: "View/Download+Upload+Edit",
    actions: ["PUBLISH", "VIEW", "DOWNLOAD", "COLLABORATE", "EDIT"],
  },
  {
    level: "View/Download+Publish markups+Upload+Edit",
    actions: ["PUBLISH", "VIEW", "DOWNLOAD", "COLLABORATE", "PUBLISH_MARKUP", "EDIT"],
  },
  {
    level: "Full control",
    actions: ["PUBLISH", "VIEW", "DOWNLOAD", "COLLABORATE", "EDIT", "CONTROL"],
  },
  {
    level: "Full control",
    actions: [
      "PUBLISH",
      "VIEW",
      "DOWNLOAD",
      "COLLABORATE",
      "PUBLISH_MARKUP",
      "EDIT",
      "CONTROL",
    ],
  },
];

export function uniqueActions(actions: readonly string[]): string[] {
  return [...new Set(actions.map((action) => action.trim()).filter(Boolean))].sort();
}

export function unionActions(
  left: readonly string[],
  right: readonly string[],
): string[] {
  return uniqueActions([...left, ...right]);
}

export function permissionLevel(actions: readonly string[]): string {
  const normalized = uniqueActions(actions);
  if (normalized.length === 0) {
    return "";
  }

  for (const candidate of FORMA_AND_DOCS_LEVELS) {
    if (sameActionSet(normalized, candidate.actions)) {
      return candidate.level;
    }
  }

  return normalized.join("+");
}

export function grantKind(
  explicitActions: readonly string[],
  inheritedActions: readonly string[],
): "explicit" | "inherited" | "both" | "none" {
  const hasExplicit = uniqueActions(explicitActions).length > 0;
  const hasInherited = uniqueActions(inheritedActions).length > 0;
  if (hasExplicit && hasInherited) {
    return "both";
  }
  if (hasExplicit) {
    return "explicit";
  }
  if (hasInherited) {
    return "inherited";
  }
  return "none";
}

function sameActionSet(left: readonly string[], right: readonly string[]): boolean {
  const expected = uniqueActions(right);
  if (left.length !== expected.length) {
    return false;
  }
  return left.every((action, index) => action === expected[index]);
}
