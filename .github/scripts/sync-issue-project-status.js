const { decideStatusTransition } = require("./issue-status-policy.js");

const ISSUE_CONTEXT_QUERY = `
  query IssueStatusContext($owner: String!, $name: String!, $issueNumber: Int!, $statusFieldName: String!) {
    repository(owner: $owner, name: $name) {
      issue(number: $issueNumber) {
        id
        number
        state
        stateReason
        assignees(first: 100) { nodes { login } }
        projectItems(first: 100) {
          nodes {
            id
            isArchived
            project { id }
            fieldValueByName(name: $statusFieldName) {
              ... on ProjectV2ItemFieldSingleSelectValue { name updatedAt }
            }
          }
        }
      }
    }
  }
`;

const PROJECT_CONTEXT_QUERY = `
  query IssueStatusProject($owner: String!, $number: Int!) {
    organization(login: $owner) {
      projectV2(number: $number) {
        id
        fields(first: 100) {
          nodes {
            ... on ProjectV2Field { id name dataType }
            ... on ProjectV2SingleSelectField {
              id
              name
              options { id name }
            }
          }
        }
      }
    }
  }
`;

const UPDATE_PROJECT_STATUS_MUTATION = `
  mutation UpdateIssueStatus($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
    updateProjectV2ItemFieldValue(input: {
      projectId: $projectId, itemId: $itemId, fieldId: $fieldId,
      value: { singleSelectOptionId: $optionId }
    }) { projectV2Item { id } }
  }
`;

function findProjectStatusField(project) {
  const fields = project?.fields?.nodes ?? [];
  return (
    fields.find((field) => field.name === "状態") ??
    fields.find((field) => field.name === "Status") ??
    null
  );
}

async function syncIssueProjectStatus({
  github,
  context,
  core,
  projectNumber = 3,
}) {
  const { owner, repo } = context.repo;
  const event = context.payload;
  const isIssueEvent =
    ["assigned", "closed", "reopened"].includes(event.action) &&
    Boolean(event.issue) &&
    !event.issue.pull_request;
  if (!isIssueEvent) return { updated: false, reason: "unsupported-event" };
  const actor = event.sender?.login;
  if (!actor) return { updated: false, reason: "actor-not-authorized" };

  // Issue の close/reopen は GitHub が操作を認可済み。作者やProjectsのBotも扱い、
  // 判定にはイベント本文ではなく再取得した最新のIssue状態を使う。
  if (event.action === "assigned") {
    const { data: permission } =
      await github.rest.repos.getCollaboratorPermissionLevel({
        owner,
        repo,
        username: actor,
      });
    if (!["write", "maintain", "admin"].includes(permission.permission))
      return { updated: false, reason: "actor-not-authorized" };
  }
  const issueNumber = event.issue.number;
  const response = await github.graphql(PROJECT_CONTEXT_QUERY, {
    owner,
    number: projectNumber,
  });
  const project = response.organization?.projectV2;
  const statusField = findProjectStatusField(project);
  if (!project || !statusField)
    throw new Error(
      `Project #${projectNumber} の状態フィールドを読み取れません。`,
    );

  async function loadInput() {
    const data = await github.graphql(ISSUE_CONTEXT_QUERY, {
      owner,
      name: repo,
      issueNumber,
      statusFieldName: statusField.name,
    });
    const issue = data.repository?.issue;
    const item = (issue?.projectItems?.nodes ?? []).find(
      (value) => value.project?.id === project.id,
    );
    return {
      item,
      input: {
        action: event.action,
        event,
        issue: {
          number: issueNumber,
          state: issue?.state,
          stateReason: issue?.stateReason,
          assignees: (issue?.assignees?.nodes ?? []).map((user) => user.login),
        },
        projectItem: {
          exists: Boolean(item),
          archived: item?.isArchived ?? true,
          status: item?.fieldValueByName?.name,
          updatedAt: item?.fieldValueByName?.updatedAt,
        },
      },
    };
  }
  const snapshot = await loadInput();
  let decision = decideStatusTransition(snapshot.input);
  if (!decision.allowed)
    return { updated: false, issueNumber, reason: decision.reason };
  // キュー待ちや API 読取中の変更を再確認する。人の操作との原子的 CAS は GitHub API にない。
  const latest = await loadInput();
  if (
    latest.input.projectItem.status !== snapshot.input.projectItem.status ||
    latest.input.projectItem.updatedAt !== snapshot.input.projectItem.updatedAt
  ) {
    return {
      updated: false,
      issueNumber,
      reason: "project-state-changed-before-update",
    };
  }
  decision = decideStatusTransition(latest.input);
  if (!decision.allowed)
    return { updated: false, issueNumber, reason: decision.reason };
  const option = statusField.options.find(
    (value) => value.name === decision.to,
  );
  if (!option)
    throw new Error(`Project の状態「${decision.to}」がありません。`);
  await github.graphql(UPDATE_PROJECT_STATUS_MUTATION, {
    projectId: project.id,
    itemId: latest.item.id,
    fieldId: statusField.id,
    optionId: option.id,
  });
  core.info(`Issue #${issueNumber}: ${decision.from} → ${decision.to}`);
  return { updated: true, issueNumber, from: decision.from, to: decision.to };
}

module.exports = { syncIssueProjectStatus };
