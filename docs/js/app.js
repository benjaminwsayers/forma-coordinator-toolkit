(function () {
  const data = window.FormaDemoData;
  const format = window.FormaDemoFormat;

  const TOOLS = [
    { id: "doctor", label: "doctor / whoami" },
    { id: "projects", label: "projects" },
    { id: "users", label: "users" },
    { id: "folders", label: "folders" },
    { id: "reviews", label: "reviews / issues" },
  ];

  const state = {
    projectId: data.projects[0].id,
    tool: "doctor",
    subview: "doctor",
    search: "",
    templatesOnly: false,
    flaggedOnly: false,
    explicitOnly: false,
    overdueOnly: false,
    format: "table",
  };

  const els = {
    project: document.getElementById("project-switcher"),
    tools: document.getElementById("tool-switcher"),
    subnav: document.getElementById("subnav"),
    subnavWrap: document.getElementById("subnav-wrap"),
    search: document.getElementById("search"),
    templatesOnly: document.getElementById("filter-templates"),
    flaggedOnly: document.getElementById("filter-flagged"),
    explicitOnly: document.getElementById("filter-explicit"),
    overdueOnly: document.getElementById("filter-overdue"),
    formatRow: document.getElementById("format-toggle"),
    summary: document.getElementById("result-summary"),
    output: document.getElementById("result-output"),
    cli: document.getElementById("cli-command"),
    mcp: document.getElementById("mcp-payload"),
    filterNote: document.getElementById("filter-note"),
  };

  function currentProject() {
    return data.projects.find((project) => project.id === state.projectId) || data.projects[0];
  }

  function matchesSearch(values) {
    const needle = state.search.trim().toLowerCase();
    if (!needle) {
      return true;
    }
    return values.some((value) => String(value ?? "").toLowerCase().includes(needle));
  }

  function flattenTree(nodes, depth, acc) {
    for (const node of nodes) {
      acc.push({ name: node.name, path: node.path, depth });
      flattenTree(node.children, depth + 1, acc);
    }
    return acc;
  }

  function treeHtml(nodes) {
    const items = nodes
      .map((node) => {
        const children = node.children.length > 0 ? treeHtml(node.children) : "";
        return `<li>${escapeHtml(node.name)}${children}</li>`;
      })
      .join("");
    return `<ul class="tree">${items}</ul>`;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function renderTable(rows, columns) {
    if (rows.length === 0) {
      return `<p class="summary">(no rows)</p>`;
    }
    const head = columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("");
    const body = rows
      .map((row) => {
        const cells = columns
          .map((column) => {
            const value = row[column] ?? "";
            const statusClass =
              column === "status" && typeof value === "string"
                ? ` class="status-${escapeHtml(value)}"`
                : "";
            return `<td${statusClass}>${escapeHtml(value)}</td>`;
          })
          .join("");
        return `<tr>${cells}</tr>`;
      })
      .join("");
    return `<div class="table-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function usersSheet(audit) {
    return {
      columns: ["name", "email", "company", "roles", "status", "flag", "projectAdmin"],
      rows: audit.users.map((user) => ({
        name: user.name,
        email: user.email,
        company: user.companyName,
        roles: user.roles.map((role) => role.name || role.id).join(", "),
        status: user.status,
        flag: user.flag,
        projectAdmin: user.projectAdmin,
      })),
    };
  }

  function projectRows(projects) {
    return projects.map((project) => ({
      name: project.name,
      id: project.id,
      status: project.status,
      type: project.type,
      classification: project.classification,
      startDate: project.startDate,
      endDate: project.endDate,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    }));
  }

  const PROJECT_COLUMNS = [
    "name",
    "id",
    "status",
    "type",
    "classification",
    "startDate",
    "endDate",
    "createdAt",
    "updatedAt",
  ];

  function viewModel() {
    const project = currentProject();
    const hubId = data.hub.id;

    switch (state.tool) {
      case "doctor": {
        if (state.subview === "whoami") {
          const jsonValue = data.whoami;
          const rows = [
            { field: "Logged in", value: jsonValue.loggedIn ? "yes" : "no" },
            { field: "User", value: jsonValue.user.name },
            { field: "Email", value: jsonValue.user.email },
            { field: "User ID", value: jsonValue.user.id },
            { field: "Token kind", value: jsonValue.tokenKindLabel },
            { field: "Token type", value: jsonValue.tokenType },
            { field: "Expires at", value: jsonValue.expiresAt },
            { field: "Scopes", value: jsonValue.scopes.join(" ") },
          ].filter((row) => matchesSearch([row.field, row.value]));
          return {
            summary: "forma whoami",
            jsonValue,
            rows,
            columns: ["field", "value"],
            cli: state.format === "json" ? "forma whoami --json" : "forma whoami",
            mcp: { name: "whoami", arguments: {} },
            note: "",
            tableHtml: null,
          };
        }

        const jsonValue = data.doctorFor(project);
        const rows = jsonValue.checks
          .map((check) => ({
            status: check.status,
            title: check.title,
            message: check.message,
          }))
          .filter((row) => matchesSearch([row.status, row.title, row.message]));
        const flags = `--hub ${hubId} --project ${project.id}`;
        return {
          summary: jsonValue.ok ? "Doctor: pass" : "Doctor: fail",
          jsonValue,
          rows,
          columns: ["status", "title", "message"],
          cli:
            state.format === "json"
              ? `forma doctor ${flags} --json`
              : `forma doctor ${flags}`,
          mcp: {
            name: "doctor",
            arguments: { hubId, projectId: project.id },
          },
          note: "",
          tableHtml: null,
        };
      }
      case "projects": {
        const source = state.templatesOnly
          ? data.projects.filter((item) => item.classification === "template")
          : data.projects.filter((item) => item.classification !== "template");
        const filtered = source.filter((item) =>
          matchesSearch([item.name, item.id, item.status, item.type, item.jobNumber]),
        );
        const nameFlag = state.search.trim() ? ` --name ${quote(state.search.trim())}` : "";
        const formatFlag = formatFlagFor(state.format);
        const command = state.templatesOnly ? "forma projects templates" : "forma projects list";
        return {
          summary: `${filtered.length} ${state.templatesOnly ? "template" : "project"}${filtered.length === 1 ? "" : "s"} in ${data.hub.name}`,
          jsonValue: filtered,
          rows: projectRows(filtered),
          columns: PROJECT_COLUMNS,
          cli: `${command} --hub ${hubId}${nameFlag}${formatFlag}`,
          mcp: {
            name: state.templatesOnly ? "list_project_templates" : "list_projects",
            arguments: compactArgs({
              hubId,
              name: state.search.trim() || undefined,
            }),
          },
          note: "",
          tableHtml: null,
        };
      }
      case "users": {
        const audit = data.usersFor(project.id);
        const users = audit.users.filter((user) => {
          if (state.flaggedOnly && user.flag === "") {
            return false;
          }
          return matchesSearch([user.name, user.email, user.companyName, user.flag, user.status]);
        });
        const filteredAudit = {
          ...audit,
          total: users.length,
          summary: {
            active: users.filter((user) => user.status === "active").length,
            pending: users.filter((user) => user.status === "pending").length,
            disabled: users.filter((user) => user.status === "disabled").length,
            projectAdmins: users.filter((user) => user.projectAdmin).length,
            flagged: users.filter((user) => user.flag !== "").length,
          },
          users,
        };
        const sheet = usersSheet(filteredAudit);
        const formatFlag =
          state.format === "json"
            ? " --json"
            : state.format === "csv"
              ? " --format csv"
              : "";
        return {
          summary: `Users: ${filteredAudit.total}  Active: ${filteredAudit.summary.active}  Pending: ${filteredAudit.summary.pending}  Disabled: ${filteredAudit.summary.disabled}  Flagged: ${filteredAudit.summary.flagged}`,
          jsonValue: state.flaggedOnly || state.search.trim() ? filteredAudit : audit,
          rows: sheet.rows,
          columns: sheet.columns,
          cli: `forma project users --hub ${hubId} --project ${project.id}${formatFlag}`,
          mcp: {
            name: "audit_project_users",
            arguments: { projectId: project.id, hubId },
          },
          note: state.flaggedOnly
            ? "The CLI prints the full audit. This view keeps members flagged PENDING or INACTIVE."
            : "",
          tableHtml: null,
        };
      }
      case "folders": {
        if (state.subview === "permissions") {
          const audit = data.permissionsFor(project.id);
          const rows = audit.rows
            .filter((row) => (state.explicitOnly ? row.grant !== "inherited" : true))
            .filter((row) =>
              matchesSearch([row.folderPath, row.name, row.subjectType, row.grant, row.effectiveLevel]),
            )
            .map((row) => ({
              folder: row.folderPath,
              subject: row.name,
              type: row.subjectType,
              grant: row.grant,
              explicit: row.explicitLevel,
              inherited: row.inheritedLevel,
              effective: row.effectiveLevel,
            }));
          const jsonValue =
            state.explicitOnly || state.search.trim()
              ? {
                  ...audit,
                  permissionCount: rows.length,
                  rows: audit.rows.filter((row) =>
                    rows.some(
                      (visible) =>
                        visible.folder === row.folderPath &&
                        visible.subject === row.name &&
                        visible.type === row.subjectType,
                    ),
                  ),
                }
              : audit;
          const formatFlag = state.format === "json" ? " --json" : "";
          const outFlag = state.format === "csv" ? " --out ./permission-audit" : "";
          return {
            summary: `Folders: ${audit.folderCount}; permission rows: ${rows.length}; explicit: ${audit.explicitCount}; inherited: ${audit.inheritedCount}`,
            jsonValue,
            rows,
            columns: ["folder", "subject", "type", "grant", "explicit", "inherited", "effective"],
            cli: `forma permissions audit --hub ${hubId} --project ${project.id}${formatFlag}${outFlag}`,
            mcp: {
              name: "audit_folder_permissions",
              arguments: { hubId, projectId: project.id },
            },
            note: state.explicitOnly
              ? "The CLI audit includes inherited grants. This view keeps explicit and both grants only."
              : state.format === "csv"
                ? "CSV matrix export is written locally with --out. The demo shows the grants table."
                : "",
            tableHtml: null,
          };
        }

        const tree = data.treeFor(project.id);
        const rows = flattenTree(tree, 0, []).filter((row) => matchesSearch([row.name, row.path]));
        return {
          summary: `${rows.length} folder${rows.length === 1 ? "" : "s"}`,
          jsonValue: tree,
          rows,
          columns: ["path", "name", "depth"],
          cli:
            state.format === "json"
              ? `forma folders tree --hub ${hubId} --project ${project.id} --json`
              : `forma folders tree --hub ${hubId} --project ${project.id}`,
          mcp: {
            name: "list_folder_tree",
            arguments: { hubId, projectId: project.id },
          },
          note:
            state.format === "csv"
              ? "forma folders tree prints a text tree or JSON. CSV here is a demo export of the same nodes."
              : "",
          tableHtml: state.format === "table" && !state.search.trim() ? treeHtml(tree) : null,
        };
      }
      case "reviews": {
        if (state.subview === "issues") {
          const result = data.issuesFor(project.id, state.overdueOnly);
          const issues = result.issues.filter((issue) =>
            matchesSearch([issue.displayId, issue.title, issue.status, issue.assignedTo, issue.type]),
          );
          const jsonValue = {
            ...result,
            summary: countSummary(issues),
            issues,
          };
          const rows = issues.map((issue) => ({
            id: issue.displayId ?? issue.id,
            title: issue.title,
            status: issue.status,
            type: issue.subtype ?? issue.type ?? "",
            assignee: issue.assignedTo ?? "",
            dueDate: issue.dueDate ?? "",
            overdue: issue.overdue ?? false,
          }));
          const overdueFlag = state.overdueOnly ? " --overdue" : "";
          return {
            summary: `${issues.length} issue${issues.length === 1 ? "" : "s"}`,
            jsonValue,
            rows,
            columns: ["id", "title", "status", "type", "assignee", "dueDate", "overdue"],
            cli: `forma issues list --hub ${hubId} --project ${project.id}${overdueFlag}${formatFlagFor(state.format)}`,
            mcp: {
              name: "list_issues",
              arguments: compactArgs({
                projectId: project.id,
                hubId,
                overdue: state.overdueOnly || undefined,
              }),
            },
            note: `Overdue uses the demo snapshot date ${data.snapshotDate}.`,
            tableHtml: null,
          };
        }

        if (state.subview === "workflows") {
          const result = data.workflowsFor(project.id);
          const workflows = result.workflows.filter((workflow) =>
            matchesSearch([workflow.name, workflow.status, workflow.id]),
          );
          return {
            summary: `${workflows.length} workflow${workflows.length === 1 ? "" : "s"}`,
            jsonValue: { ...result, workflows, summary: countSummary(workflows) },
            rows: workflows.map((workflow) => ({
              name: workflow.name,
              status: workflow.status,
              steps: workflow.stepCount,
              updatedAt: workflow.updatedAt ?? "",
              id: workflow.id,
            })),
            columns: ["name", "status", "steps", "updatedAt", "id"],
            cli: `forma reviews workflows --hub ${hubId} --project ${project.id}${formatFlagFor(state.format)}`,
            mcp: {
              name: "list_review_workflows",
              arguments: { projectId: project.id, hubId },
            },
            note: "",
            tableHtml: null,
          };
        }

        const result = data.reviewsFor(project.id);
        const reviews = result.reviews.filter((review) =>
          matchesSearch([review.name, review.status, review.workflowName, review.currentStepName]),
        );
        return {
          summary: `${reviews.length} review${reviews.length === 1 ? "" : "s"}`,
          jsonValue: { ...result, reviews, summary: countSummary(reviews) },
          rows: reviews.map((review) => ({
            name: review.name,
            status: review.status,
            workflow: review.workflowName ?? review.workflowId ?? "",
            currentStep: review.currentStepName ?? review.currentStepId ?? "",
            dueDate: review.currentStepDueDate ?? "",
            createdAt: review.createdAt ?? "",
            finishedAt: review.finishedAt ?? "",
            id: review.id,
          })),
          columns: [
            "name",
            "status",
            "workflow",
            "currentStep",
            "dueDate",
            "createdAt",
            "finishedAt",
            "id",
          ],
          cli: `forma reviews list --hub ${hubId} --project ${project.id}${formatFlagFor(state.format)}`,
          mcp: {
            name: "list_reviews",
            arguments: { projectId: project.id, hubId },
          },
          note: "",
          tableHtml: null,
        };
      }
      default:
        return {
          summary: "",
          jsonValue: {},
          rows: [],
          columns: [],
          cli: "",
          mcp: { name: "", arguments: {} },
          note: "",
          tableHtml: null,
        };
    }
  }

  function countSummary(items) {
    const byStatus = {};
    for (const item of items) {
      byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
    }
    return { total: items.length, byStatus };
  }

  function formatFlagFor(outputFormat) {
    switch (outputFormat) {
      case "json":
        return " --json";
      case "csv":
        return " --format csv";
      case "table":
        return "";
      default:
        return "";
    }
  }

  function quote(value) {
    return /\s/.test(value) ? `"${value}"` : value;
  }

  function compactArgs(args) {
    const compacted = {};
    for (const [key, value] of Object.entries(args)) {
      if (value !== undefined && value !== "") {
        compacted[key] = value;
      }
    }
    return compacted;
  }

  function renderSubnav() {
    const groups = {
      doctor: [
        { id: "doctor", label: "doctor" },
        { id: "whoami", label: "whoami" },
      ],
      folders: [
        { id: "tree", label: "folders tree" },
        { id: "permissions", label: "permissions audit" },
      ],
      reviews: [
        { id: "reviews", label: "reviews list" },
        { id: "workflows", label: "reviews workflows" },
        { id: "issues", label: "issues list" },
      ],
    };
    const items = groups[state.tool] || [];
    els.subnav.innerHTML = items
      .map(
        (item) =>
          `<button type="button" data-subview="${item.id}" aria-pressed="${state.subview === item.id}">${item.label}</button>`,
      )
      .join("");
    els.subnavWrap.classList.toggle("hidden", items.length === 0);
  }

  function renderFilters() {
    document.getElementById("filter-templates-wrap").classList.toggle("hidden", state.tool !== "projects");
    document.getElementById("filter-flagged-wrap").classList.toggle("hidden", state.tool !== "users");
    document
      .getElementById("filter-explicit-wrap")
      .classList.toggle("hidden", !(state.tool === "folders" && state.subview === "permissions"));
    document
      .getElementById("filter-overdue-wrap")
      .classList.toggle("hidden", !(state.tool === "reviews" && state.subview === "issues"));
  }

  function render() {
    const view = viewModel();
    els.summary.textContent = view.summary;
    els.filterNote.textContent = view.note;
    els.filterNote.classList.toggle("hidden", !view.note);

    if (state.format === "json") {
      els.output.innerHTML = `<pre>${escapeHtml(format.formatJson(view.jsonValue))}</pre>`;
    } else if (state.format === "csv") {
      els.output.innerHTML = `<pre>${escapeHtml(format.formatCsv(view.rows, view.columns))}</pre>`;
    } else if (view.tableHtml) {
      els.output.innerHTML = view.tableHtml;
    } else {
      els.output.innerHTML = renderTable(view.rows, view.columns);
    }

    els.cli.textContent = view.cli;
    els.mcp.textContent = format.formatJson(view.mcp).trimEnd();

    for (const button of els.tools.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === state.tool));
    }
    for (const button of els.formatRow.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.format === state.format));
    }
    renderSubnav();
    renderFilters();
  }

  function setTool(tool) {
    state.tool = tool;
    if (tool === "doctor") {
      state.subview = "doctor";
    } else if (tool === "folders") {
      state.subview = "tree";
    } else if (tool === "reviews") {
      state.subview = "reviews";
    } else {
      state.subview = tool;
    }
    render();
  }

  function fillProjects() {
    els.project.innerHTML = data.projects
      .map((project) => `<option value="${project.id}">${project.name}</option>`)
      .join("");
    els.project.value = state.projectId;
  }

  function fillTools() {
    els.tools.innerHTML = TOOLS.map(
      (tool) =>
        `<button type="button" data-tool="${tool.id}" aria-pressed="${tool.id === state.tool}">${tool.label}</button>`,
    ).join("");
  }

  async function copyText(value, button) {
    try {
      await navigator.clipboard.writeText(value);
      const original = button.textContent;
      button.textContent = "Copied";
      window.setTimeout(() => {
        button.textContent = original;
      }, 1200);
    } catch {
      button.textContent = "Copy failed";
    }
  }

  fillProjects();
  fillTools();

  els.project.addEventListener("change", () => {
    state.projectId = els.project.value;
    render();
  });

  els.tools.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tool]");
    if (button) {
      setTool(button.dataset.tool);
    }
  });

  els.subnav.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-subview]");
    if (button) {
      state.subview = button.dataset.subview;
      render();
    }
  });

  els.search.addEventListener("input", () => {
    state.search = els.search.value;
    render();
  });

  els.templatesOnly.addEventListener("change", () => {
    state.templatesOnly = els.templatesOnly.checked;
    render();
  });
  els.flaggedOnly.addEventListener("change", () => {
    state.flaggedOnly = els.flaggedOnly.checked;
    render();
  });
  els.explicitOnly.addEventListener("change", () => {
    state.explicitOnly = els.explicitOnly.checked;
    render();
  });
  els.overdueOnly.addEventListener("change", () => {
    state.overdueOnly = els.overdueOnly.checked;
    render();
  });

  els.formatRow.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-format]");
    if (button) {
      state.format = button.dataset.format;
      render();
    }
  });

  document.getElementById("copy-cli").addEventListener("click", (event) => {
    copyText(els.cli.textContent, event.currentTarget);
  });
  document.getElementById("copy-mcp").addEventListener("click", (event) => {
    copyText(els.mcp.textContent, event.currentTarget);
  });

  render();
})();
