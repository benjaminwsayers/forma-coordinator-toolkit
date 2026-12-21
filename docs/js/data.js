(function (global) {
  const HUB = {
    id: "b.hub-example-uk-0001",
    name: "UK Coordination Hub",
    region: "EMEA",
    type: "hubs:autodesk.bim360:Account",
  };

  const PROJECTS = [
    {
      id: "b.project-northgate-0001",
      name: "Northgate Rail Hub",
      status: "active",
      type: "Rail",
      classification: "production",
      platform: "acc",
      jobNumber: "NRH-2026-014",
      startDate: "2026-01-12",
      endDate: "2028-06-30",
      createdAt: "2026-01-08T09:14:00.000Z",
      updatedAt: "2026-12-04T16:22:00.000Z",
      hubId: HUB.id,
    },
    {
      id: "b.project-thames-0002",
      name: "Thames Civic Quarter",
      status: "active",
      type: "Civic",
      classification: "production",
      platform: "acc",
      jobNumber: "TCQ-2026-031",
      startDate: "2026-03-02",
      endDate: "2027-11-15",
      createdAt: "2026-02-18T11:02:00.000Z",
      updatedAt: "2026-12-11T10:41:00.000Z",
      hubId: HUB.id,
    },
    {
      id: "b.project-iso19650-0003",
      name: "ISO 19650 UK Template",
      status: "active",
      type: "Template",
      classification: "template",
      platform: "acc",
      jobNumber: "TMP-ISO-19650",
      startDate: "2025-11-01",
      createdAt: "2025-11-01T08:00:00.000Z",
      updatedAt: "2026-09-20T14:05:00.000Z",
      hubId: HUB.id,
    },
  ];

  const WHOAMI = {
    loggedIn: true,
    tokenKind: "3-legged",
    tokenKindLabel: "3-legged (user login)",
    tokenType: "Bearer",
    scopes: ["data:read", "account:read", "user-profile:read"],
    expiresAt: "2026-12-21T18:40:00.000Z",
    expired: false,
    user: {
      id: "user-example-0101",
      name: "Morgan Hale",
      email: "morgan.hale@example.com",
    },
    profile: {
      sub: "user-example-0101",
      name: "Morgan Hale",
      given_name: "Morgan",
      family_name: "Hale",
      email: "morgan.hale@example.com",
      email_verified: true,
    },
  };

  function doctorFor(project) {
    return {
      ok: true,
      checks: [
        {
          id: "aps_app_config",
          title: "APS app config",
          status: "pass",
          message: "Client ID, localhost callback, read-only scopes, and client secret are configured.",
        },
        {
          id: "ssa_config",
          title: "SSA scaffolding",
          status: "pass",
          message: "SSA is optional for interactive login and is not configured.",
        },
        {
          id: "login",
          title: "Local login",
          status: "pass",
          message: "A local 3-legged token cache is present.",
        },
        {
          id: "token_type",
          title: "Token type",
          status: "pass",
          message: "Current token is 3-legged (user login).",
        },
        {
          id: "token_expiry",
          title: "Token expiry",
          status: "pass",
          message: "Access token expires at 2026-12-21T18:40:00.000Z. Refresh happens automatically.",
        },
        {
          id: "user_identity",
          title: "Signed-in user identity",
          status: "pass",
          message: "Signed in as morgan.hale@example.com.",
        },
        {
          id: "custom_integration",
          title: "Hub custom integration",
          status: "pass",
          message: "The app can list 1 hub(s).",
        },
        {
          id: "region_header",
          title: "Region header",
          status: "pass",
          message: "APS_REGION=EMEA matches the hub region.",
        },
        {
          id: "admin_rights",
          title: "Admin rights",
          status: "pass",
          message: `Signed-in user is a project admin on ${project.name}.`,
        },
      ],
    };
  }

  function user(partial) {
    return {
      sourceStatus: partial.status,
      flag: partial.status === "pending" ? "PENDING" : partial.status === "disabled" ? "INACTIVE" : "",
      products: [
        { key: "docs", access: "administrator" },
        { key: "designCollaboration", access: "member" },
      ],
      ...partial,
    };
  }

  const USERS = {
    "b.project-northgate-0001": {
      projectId: "b.project-northgate-0001",
      hubId: "hub-example-uk-0001",
      companies: [
        { id: "co-hale-0001", name: "Hale Coordination", trade: "Project management", status: "active" },
        { id: "co-northgate-0002", name: "Northgate Civils", trade: "Civil engineering", status: "active" },
        { id: "co-quay-0003", name: "Quayside Structures", trade: "Structural engineering", status: "active" },
      ],
      users: [
        user({
          id: "user-example-0101",
          name: "Morgan Hale",
          email: "morgan.hale@example.com",
          status: "active",
          companyId: "co-hale-0001",
          companyName: "Hale Coordination",
          roles: [{ id: "role-coord-0001", name: "Information manager" }],
          projectAdmin: true,
          accessLevels: { projectAdmin: true, accountAdmin: false },
        }),
        user({
          id: "user-example-0102",
          name: "Priya Shah",
          email: "priya.shah@example.com",
          status: "active",
          companyId: "co-northgate-0002",
          companyName: "Northgate Civils",
          roles: [{ id: "role-civil-0002", name: "Civil lead" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
        user({
          id: "user-example-0103",
          name: "Owen Briggs",
          email: "owen.briggs@example.com",
          status: "active",
          companyId: "co-quay-0003",
          companyName: "Quayside Structures",
          roles: [{ id: "role-struct-0003", name: "Structural engineer" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
        user({
          id: "user-example-0104",
          name: "Samira Cole",
          email: "samira.cole@example.com",
          status: "pending",
          companyId: "co-northgate-0002",
          companyName: "Northgate Civils",
          roles: [{ id: "role-civil-0002", name: "Civil lead" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
        user({
          id: "user-example-0105",
          name: "Chris Adeyemi",
          email: "chris.adeyemi@example.com",
          status: "disabled",
          sourceStatus: "disabled",
          companyId: "co-quay-0003",
          companyName: "Quayside Structures",
          roles: [{ id: "role-struct-0003", name: "Structural engineer" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
      ],
    },
    "b.project-thames-0002": {
      projectId: "b.project-thames-0002",
      hubId: "hub-example-uk-0001",
      companies: [
        { id: "co-hale-0001", name: "Hale Coordination", trade: "Project management", status: "active" },
        { id: "co-thames-0004", name: "Thames Civic Design", trade: "Architecture", status: "active" },
        { id: "co-meridian-0005", name: "Meridian Building Services", trade: "MEP", status: "active" },
      ],
      users: [
        user({
          id: "user-example-0101",
          name: "Morgan Hale",
          email: "morgan.hale@example.com",
          status: "active",
          companyId: "co-hale-0001",
          companyName: "Hale Coordination",
          roles: [{ id: "role-coord-0001", name: "Information manager" }],
          projectAdmin: true,
          accessLevels: { projectAdmin: true },
        }),
        user({
          id: "user-example-0201",
          name: "Lena Okonkwo",
          email: "lena.okonkwo@example.com",
          status: "active",
          companyId: "co-thames-0004",
          companyName: "Thames Civic Design",
          roles: [{ id: "role-arch-0004", name: "Architect" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
        user({
          id: "user-example-0202",
          name: "Harriet Quinn",
          email: "harriet.quinn@example.com",
          status: "pending",
          companyId: "co-meridian-0005",
          companyName: "Meridian Building Services",
          roles: [{ id: "role-mep-0005", name: "MEP engineer" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
        user({
          id: "user-example-0203",
          name: "Joel Hart",
          email: "joel.hart@example.com",
          status: "disabled",
          sourceStatus: "deleted",
          companyId: "co-thames-0004",
          companyName: "Thames Civic Design",
          roles: [{ id: "role-arch-0004", name: "Architect" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
      ],
    },
    "b.project-iso19650-0003": {
      projectId: "b.project-iso19650-0003",
      hubId: "hub-example-uk-0001",
      companies: [
        { id: "co-hale-0001", name: "Hale Coordination", trade: "Project management", status: "active" },
      ],
      users: [
        user({
          id: "user-example-0101",
          name: "Morgan Hale",
          email: "morgan.hale@example.com",
          status: "active",
          companyId: "co-hale-0001",
          companyName: "Hale Coordination",
          roles: [{ id: "role-coord-0001", name: "Information manager" }],
          projectAdmin: true,
          accessLevels: { projectAdmin: true, accountAdmin: true },
        }),
        user({
          id: "user-example-0301",
          name: "Template Reviewer",
          email: "template.reviewer@example.com",
          status: "pending",
          companyId: "co-hale-0001",
          companyName: "Hale Coordination",
          roles: [{ id: "role-review-0006", name: "Reviewer" }],
          projectAdmin: false,
          accessLevels: { projectAdmin: false },
        }),
      ],
    },
  };

  function summariseUsers(audit) {
    const users = audit.users;
    return {
      ...audit,
      total: users.length,
      summary: {
        active: users.filter((item) => item.status === "active").length,
        pending: users.filter((item) => item.status === "pending").length,
        disabled: users.filter((item) => item.status === "disabled").length,
        projectAdmins: users.filter((item) => item.projectAdmin).length,
        flagged: users.filter((item) => item.flag !== "").length,
      },
    };
  }

  Object.keys(USERS).forEach((key) => {
    USERS[key] = summariseUsers(USERS[key]);
  });

  function folder(id, name, path, children) {
    return { id, name, path, children: children || [] };
  }

  const TREES = {
    "b.project-northgate-0001": [
      folder("urn:example:folder:nrh-files", "Project Files", "Project Files", [
        folder("urn:example:folder:nrh-wip", "01-WIP", "Project Files/01-WIP", [
          folder("urn:example:folder:nrh-civils", "Civils", "Project Files/01-WIP/Civils"),
          folder("urn:example:folder:nrh-structures", "Structures", "Project Files/01-WIP/Structures"),
        ]),
        folder("urn:example:folder:nrh-shared", "02-Shared", "Project Files/02-Shared"),
        folder("urn:example:folder:nrh-published", "03-Published", "Project Files/03-Published"),
        folder("urn:example:folder:nrh-archive", "04-Archive", "Project Files/04-Archive"),
      ]),
    ],
    "b.project-thames-0002": [
      folder("urn:example:folder:tcq-files", "Project Files", "Project Files", [
        folder("urn:example:folder:tcq-wip", "01-WIP", "Project Files/01-WIP", [
          folder("urn:example:folder:tcq-arch", "Architecture", "Project Files/01-WIP/Architecture"),
          folder("urn:example:folder:tcq-mep", "MEP", "Project Files/01-WIP/MEP"),
        ]),
        folder("urn:example:folder:tcq-shared", "02-Shared", "Project Files/02-Shared"),
        folder("urn:example:folder:tcq-published", "03-Published", "Project Files/03-Published"),
      ]),
    ],
    "b.project-iso19650-0003": [
      folder("urn:example:folder:iso-files", "Project Files", "Project Files", [
        folder("urn:example:folder:iso-wip", "01-WIP", "Project Files/01-WIP"),
        folder("urn:example:folder:iso-shared", "02-Shared", "Project Files/02-Shared"),
        folder("urn:example:folder:iso-published", "03-Published", "Project Files/03-Published"),
        folder("urn:example:folder:iso-archive", "04-Archive", "Project Files/04-Archive"),
      ]),
    ],
  };

  function flattenFolders(nodes, acc) {
    for (const node of nodes) {
      acc.push({ id: node.id, name: node.name, path: node.path });
      flattenFolders(node.children, acc);
    }
    return acc;
  }

  function grantRow(folderNode, subject, grant, explicitLevel, inheritedLevel, effectiveLevel, actions) {
    const explicitActions = grant === "inherited" ? [] : actions.explicit;
    const inheritedActions = grant === "explicit" ? [] : actions.inherited;
    return {
      folderId: folderNode.id,
      folderPath: folderNode.path,
      subjectId: subject.id,
      subjectType: subject.type,
      name: subject.name,
      email: subject.email,
      autodeskId: subject.autodeskId,
      subjectStatus: "active",
      actions: explicitActions,
      inheritActions: inheritedActions,
      explicitActions,
      inheritedActions,
      effectiveActions: actions.effective,
      grant,
      explicitLevel,
      inheritedLevel,
      effectiveLevel,
    };
  }

  const VIEW = ["COLLABORATE", "VIEW"];
  const DOWNLOAD = ["COLLABORATE", "DOWNLOAD", "VIEW"];
  const EDIT = ["COLLABORATE", "DOWNLOAD", "EDIT", "PUBLISH", "VIEW"];
  const FULL = ["COLLABORATE", "CONTROL", "DOWNLOAD", "EDIT", "PUBLISH", "VIEW"];

  function permissionAudit(projectId) {
    const tree = TREES[projectId];
    const folders = flattenFolders(tree, []);
    const root = folders[0];
    const wip = folders.find((item) => item.name === "01-WIP");
    const shared = folders.find((item) => item.name === "02-Shared");
    const published = folders.find((item) => item.name === "03-Published");
    const nested = folders.find((item) => item.path.split("/").length === 3);

    const coordinator = {
      id: "user-example-0101",
      type: "USER",
      name: "Morgan Hale",
      email: "morgan.hale@example.com",
      autodeskId: "user-example-0101",
    };
    const company = {
      id: projectId === "b.project-thames-0002" ? "co-thames-0004" : "co-northgate-0002",
      type: "COMPANY",
      name: projectId === "b.project-thames-0002" ? "Thames Civic Design" : "Northgate Civils",
    };
    const role = {
      id: "role-coord-0001",
      type: "ROLE",
      name: "Information manager",
    };

    if (projectId === "b.project-iso19650-0003") {
      company.id = "co-hale-0001";
      company.name = "Hale Coordination";
    }

    const rows = [
      grantRow(root, coordinator, "explicit", "Full control", "", "Full control", {
        explicit: FULL,
        inherited: [],
        effective: FULL,
      }),
      grantRow(root, company, "explicit", "View/Download", "", "View/Download", {
        explicit: DOWNLOAD,
        inherited: [],
        effective: DOWNLOAD,
      }),
      grantRow(root, role, "explicit", "View/Download+Upload+Edit", "", "View/Download+Upload+Edit", {
        explicit: EDIT,
        inherited: [],
        effective: EDIT,
      }),
      grantRow(wip, coordinator, "inherited", "", "Full control", "Full control", {
        explicit: [],
        inherited: FULL,
        effective: FULL,
      }),
      grantRow(wip, company, "both", "View/Download+Upload+Edit", "View/Download", "View/Download+Upload+Edit", {
        explicit: EDIT,
        inherited: DOWNLOAD,
        effective: EDIT,
      }),
      grantRow(shared, coordinator, "inherited", "", "Full control", "Full control", {
        explicit: [],
        inherited: FULL,
        effective: FULL,
      }),
      grantRow(shared, role, "inherited", "", "View/Download+Upload+Edit", "View/Download+Upload+Edit", {
        explicit: [],
        inherited: EDIT,
        effective: EDIT,
      }),
      grantRow(published, company, "both", "View only", "View/Download", "View/Download", {
        explicit: VIEW,
        inherited: DOWNLOAD,
        effective: DOWNLOAD,
      }),
    ];

    if (nested) {
      rows.push(
        grantRow(nested, coordinator, "inherited", "", "Full control", "Full control", {
          explicit: [],
          inherited: FULL,
          effective: FULL,
        }),
        grantRow(nested, company, "explicit", "View/Download+Upload+Edit", "", "View/Download+Upload+Edit", {
          explicit: EDIT,
          inherited: [],
          effective: EDIT,
        }),
      );
    }

    const subjects = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.subjectType}:${row.subjectId}`;
      if (!seen.has(key)) {
        seen.add(key);
        subjects.push({
          id: row.subjectId,
          type: row.subjectType,
          name: row.name,
          email: row.email,
          key,
        });
      }
    }
    subjects.sort((left, right) => left.type.localeCompare(right.type) || left.name.localeCompare(right.name));

    const matrixRows = folders.map((item) => {
      const cells = {};
      for (const subject of subjects) {
        const match = rows.find(
          (row) => row.folderId === item.id && row.subjectId === subject.id && row.subjectType === subject.type,
        );
        cells[subject.key] = match
          ? {
              grant: match.grant,
              explicitLevel: match.explicitLevel,
              inheritedLevel: match.inheritedLevel,
              effectiveLevel: match.effectiveLevel,
              explicitActions: match.explicitActions,
              inheritedActions: match.inheritedActions,
              effectiveActions: match.effectiveActions,
            }
          : null;
      }
      return { folderId: item.id, folderPath: item.path, cells };
    });

    return {
      projectId,
      folderCount: folders.length,
      permissionCount: rows.length,
      explicitCount: rows.filter((row) => row.grant !== "inherited").length,
      inheritedCount: rows.filter((row) => row.grant !== "explicit").length,
      tree,
      folders,
      subjects,
      rows,
      matrix: {
        folders,
        subjects,
        rows: matrixRows,
      },
    };
  }

  function countByStatus(items) {
    const byStatus = {};
    for (const item of items) {
      byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
    }
    return { total: items.length, byStatus };
  }

  const REVIEWS = {
    "b.project-northgate-0001": [
      {
        id: "rev-nrh-0001",
        name: "Civils WIP package 04",
        status: "OPEN",
        sequenceId: 18,
        workflowId: "wf-nrh-0001",
        workflowName: "Design review",
        currentStepId: "step-nrh-0002",
        currentStepName: "Lead reviewer",
        currentStepDueDate: "2026-12-18",
        createdAt: "2026-12-10T09:00:00.000Z",
        updatedAt: "2026-12-16T15:12:00.000Z",
      },
      {
        id: "rev-nrh-0002",
        name: "Structures shared model",
        status: "OPEN",
        sequenceId: 19,
        workflowId: "wf-nrh-0001",
        workflowName: "Design review",
        currentStepId: "step-nrh-0001",
        currentStepName: "Initiator check",
        currentStepDueDate: "2026-12-28",
        createdAt: "2026-12-14T11:20:00.000Z",
        updatedAt: "2026-12-14T11:20:00.000Z",
      },
      {
        id: "rev-nrh-0003",
        name: "Published alignment drawings",
        status: "CLOSED",
        sequenceId: 12,
        workflowId: "wf-nrh-0002",
        workflowName: "Publish approval",
        currentStepId: "step-nrh-0004",
        currentStepName: "Approver",
        createdAt: "2026-11-02T08:40:00.000Z",
        updatedAt: "2026-11-09T16:05:00.000Z",
        finishedAt: "2026-11-09T16:05:00.000Z",
      },
    ],
    "b.project-thames-0002": [
      {
        id: "rev-tcq-0001",
        name: "Architecture Stage 3 pack",
        status: "OPEN",
        sequenceId: 7,
        workflowId: "wf-tcq-0001",
        workflowName: "Civic design review",
        currentStepId: "step-tcq-0002",
        currentStepName: "Client review",
        currentStepDueDate: "2026-12-15",
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-12T13:30:00.000Z",
      },
      {
        id: "rev-tcq-0002",
        name: "MEP coordinated model",
        status: "CLOSED",
        sequenceId: 5,
        workflowId: "wf-tcq-0001",
        workflowName: "Civic design review",
        currentStepId: "step-tcq-0003",
        currentStepName: "Approver",
        createdAt: "2026-10-20T09:10:00.000Z",
        updatedAt: "2026-10-29T17:00:00.000Z",
        finishedAt: "2026-10-29T17:00:00.000Z",
      },
    ],
    "b.project-iso19650-0003": [
      {
        id: "rev-iso-0001",
        name: "Template shared folder check",
        status: "OPEN",
        sequenceId: 1,
        workflowId: "wf-iso-0001",
        workflowName: "Template review",
        currentStepId: "step-iso-0001",
        currentStepName: "Information manager",
        currentStepDueDate: "2026-12-30",
        createdAt: "2026-12-08T12:00:00.000Z",
        updatedAt: "2026-12-08T12:00:00.000Z",
      },
    ],
  };

  const WORKFLOWS = {
    "b.project-northgate-0001": [
      {
        id: "wf-nrh-0001",
        name: "Design review",
        status: "ACTIVE",
        description: "WIP to Shared review",
        stepCount: 3,
        steps: [
          { id: "step-nrh-0001", name: "Initiator check", type: "INITIATOR" },
          { id: "step-nrh-0002", name: "Lead reviewer", type: "REVIEWER" },
          { id: "step-nrh-0003", name: "Approver", type: "APPROVER" },
        ],
        createdAt: "2026-01-12T09:00:00.000Z",
        updatedAt: "2026-06-01T09:00:00.000Z",
      },
      {
        id: "wf-nrh-0002",
        name: "Publish approval",
        status: "ACTIVE",
        stepCount: 2,
        steps: [
          { id: "step-nrh-0004", name: "Approver", type: "APPROVER" },
          { id: "step-nrh-0005", name: "Publisher", type: "APPROVER" },
        ],
        updatedAt: "2026-06-01T09:00:00.000Z",
      },
    ],
    "b.project-thames-0002": [
      {
        id: "wf-tcq-0001",
        name: "Civic design review",
        status: "ACTIVE",
        stepCount: 3,
        steps: [
          { id: "step-tcq-0001", name: "Initiator check", type: "INITIATOR" },
          { id: "step-tcq-0002", name: "Client review", type: "REVIEWER" },
          { id: "step-tcq-0003", name: "Approver", type: "APPROVER" },
        ],
        updatedAt: "2026-03-02T09:00:00.000Z",
      },
    ],
    "b.project-iso19650-0003": [
      {
        id: "wf-iso-0001",
        name: "Template review",
        status: "ACTIVE",
        stepCount: 1,
        steps: [{ id: "step-iso-0001", name: "Information manager", type: "APPROVER" }],
        updatedAt: "2025-11-01T08:00:00.000Z",
      },
    ],
  };

  const ISSUES = {
    "b.project-northgate-0001": [
      {
        id: "iss-nrh-0001",
        displayId: 41,
        title: "Platform drainage clash at grid C4",
        status: "open",
        type: "Coordination",
        subtype: "Clash",
        assignedTo: "priya.shah@example.com",
        assignedToType: "user",
        dueDate: "2026-12-12",
        overdue: true,
      },
      {
        id: "iss-nrh-0002",
        displayId: 42,
        title: "Missing fire strategy sheet reference",
        status: "pending",
        type: "Quality",
        subtype: "Documentation",
        assignedTo: "owen.briggs@example.com",
        assignedToType: "user",
        dueDate: "2026-12-29",
        overdue: false,
      },
      {
        id: "iss-nrh-0003",
        displayId: 38,
        title: "Closed survey control comment",
        status: "closed",
        type: "Coordination",
        subtype: "Comment",
        assignedTo: "morgan.hale@example.com",
        assignedToType: "user",
        dueDate: "2026-11-20",
        overdue: false,
      },
    ],
    "b.project-thames-0002": [
      {
        id: "iss-tcq-0001",
        displayId: 17,
        title: "Civic hall riser clearance",
        status: "open",
        type: "Coordination",
        subtype: "Clash",
        assignedTo: "lena.okonkwo@example.com",
        assignedToType: "user",
        dueDate: "2026-12-09",
        overdue: true,
      },
      {
        id: "iss-tcq-0002",
        displayId: 18,
        title: "Public realm lighting note",
        status: "open",
        type: "Design",
        subtype: "Comment",
        assignedTo: "morgan.hale@example.com",
        assignedToType: "user",
        dueDate: "2027-01-08",
        overdue: false,
      },
    ],
    "b.project-iso19650-0003": [
      {
        id: "iss-iso-0001",
        displayId: 2,
        title: "Template naming example needs a container ID",
        status: "open",
        type: "Quality",
        subtype: "Documentation",
        assignedTo: "morgan.hale@example.com",
        assignedToType: "user",
        dueDate: "2026-12-31",
        overdue: false,
      },
    ],
  };

  function reviewResult(projectId, status) {
    const reviews = (REVIEWS[projectId] || []).filter((review) =>
      status ? review.status.toLowerCase() === status.toLowerCase() : true,
    );
    return {
      projectId,
      summary: countByStatus(reviews),
      reviews,
    };
  }

  function workflowResult(projectId) {
    const workflows = WORKFLOWS[projectId] || [];
    return {
      projectId,
      summary: countByStatus(workflows),
      workflows,
    };
  }

  function issueResult(projectId, overdueOnly) {
    const issues = (ISSUES[projectId] || []).filter((issue) => (overdueOnly ? issue.overdue : true));
    return {
      projectId,
      summary: countByStatus(issues),
      issues,
    };
  }

  global.FormaDemoData = {
    hub: HUB,
    projects: PROJECTS,
    whoami: WHOAMI,
    doctorFor,
    usersFor: (projectId) => USERS[projectId],
    treeFor: (projectId) => TREES[projectId],
    permissionsFor: permissionAudit,
    reviewsFor: reviewResult,
    workflowsFor: workflowResult,
    issuesFor: issueResult,
    snapshotDate: "2026-12-21",
  };
})(window);
