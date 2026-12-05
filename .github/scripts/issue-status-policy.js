function closedIssueStatus(stateReason) {
  if (stateReason === "COMPLETED") return "完了";
  if (["NOT_PLANNED", "DUPLICATE"].includes(stateReason)) return "見送り";
  return null;
}

// Issue の担当者追加・close・reopen だけで Project の状態を動かす。
// PR の作成・レビュー依頼・Draft 切替では動かさない（pull_request_target が
// 既定で止められ、作業中・レビュー中を読む仕組みもないため 2026-12-05 に廃止）。
function decideStatusTransition(input) {
  const { issue, projectItem, event, action } = input;
  if (!event.issue || event.issue.pull_request) {
    return { allowed: false, reason: "unsupported-event" };
  }
  if (["closed", "reopened"].includes(action)) {
    const target =
      action === "reopened"
        ? issue.state === "OPEN"
          ? "着手可能"
          : null
        : issue.state === "CLOSED"
          ? closedIssueStatus(issue.stateReason)
          : null;
    if (
      !target ||
      !projectItem.exists ||
      projectItem.archived ||
      projectItem.status === target
    ) {
      return {
        allowed: false,
        reason: "issue-or-project-not-eligible-for-lifecycle",
      };
    }
    return {
      allowed: true,
      issueNumber: issue.number,
      from: projectItem.status,
      to: target,
    };
  }
  if (action === "assigned") {
    if (
      issue.state !== "OPEN" ||
      !projectItem.exists ||
      projectItem.archived ||
      projectItem.status !== "未整理" ||
      !event.assignee?.login ||
      !issue.assignees.includes(event.assignee.login)
    ) {
      return {
        allowed: false,
        reason: "issue-not-untriaged-or-assignment-removed",
      };
    }
    return {
      allowed: true,
      issueNumber: issue.number,
      from: "未整理",
      to: "壁打ち中",
    };
  }
  return { allowed: false, reason: "unsupported-event" };
}

module.exports = { decideStatusTransition };
