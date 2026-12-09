/**
 * Deterministic rubric-based analysis helpers for Section 3.2 of the Issue
 * Maintainer MCP spec (analyze_issue, classify_issue, generate_issue_summary,
 * validate_issue_quality). Never mutates GitHub issues and never invents
 * requirements not present in the issue text.
 */
import type { Difficulty } from "@gitadvent/shared";

export type IssueInput = {
  number?: number;
  title: string;
  body?: string | null;
  labels?: string[];
  comments_count?: number;
  html_url?: string;
};

export type RepoContextInput = {
  full_name?: string;
  language?: string | null;
  default_branch?: string;
};

const RUBRIC_VERSION = "1.0";

const EASY_LABELS = ["good first issue", "good-first-issue", "starter", "beginner", "easy", "docs", "documentation", "typo"];
const HARD_LABELS = ["architecture", "breaking", "breaking-change", "rfc", "security", "performance", "migration", "epic", "hard"];
const BLOCKER_WORDS = ["blocked", "depends on", "waiting for", "needs decision", "tbd", "wip", "rfc"];

function extractCheckboxes(body: string): string[] {
  const matches = body.match(/^\s*[-*]\s*\[[ xX]\]\s+(.+)$/gm) ?? [];
  return matches.map((line) => line.replace(/^\s*[-*]\s*\[[ xX]\]\s+/, "").trim()).slice(0, 10);
}

function extractPaths(body: string): string[] {
  const matches = body.match(/\b[\w.-]+\/[\w./-]+\.(?:ts|tsx|js|jsx|py|sql|md|json|css)\b/g) ?? [];
  return [...new Set(matches)].slice(0, 10);
}

export function analyzeIssue(input: {
  issue: IssueInput;
  repository_context?: RepoContextInput;
  analysis_rubric_version?: string;
}) {
  const { issue, repository_context } = input;
  const title = issue.title.trim();
  const body = (issue.body ?? "").trim();
  const text = `${title}\n${body}`.toLowerCase();
  const labels = (issue.labels ?? []).map((l) => l.toLowerCase());

  const paths = extractPaths(body);
  const requirements = extractCheckboxes(body);
  const blockers = BLOCKER_WORDS.filter((w) => text.includes(w));

  const skills: string[] = [];
  if (repository_context?.language) skills.push(repository_context.language);
  if (/\b(react|jsx|tsx|css|tailwind|ui|component)\b/i.test(text)) skills.push("Frontend / UI");
  if (/\b(api|endpoint|http|hono|rest|webhook|auth)\b/i.test(text)) skills.push("Backend / API");
  if (/\b(sql|postgres|supabase|migration|schema|database|query)\b/i.test(text)) skills.push("Database / SQL");
  if (/\b(test|vitest|playwright|spec|unit test)\b/i.test(text)) skills.push("Testing");
  if (/\b(docs|readme|typo|comment)\b/i.test(text)) skills.push("Documentation");

  const risks: string[] = [];
  const uncertaintyReasons: string[] = [];
  if (body.length < 40) {
    risks.push("Short description may omit edge cases or expected behavior");
    uncertaintyReasons.push("Issue body is brief (< 40 chars)");
  }
  if (blockers.length > 0) {
    risks.push(`Mentions potential blockers/decisions: ${blockers.join(", ")}`);
  }
  if ((issue.comments_count ?? 0) > 8) {
    uncertaintyReasons.push("Long comment thread may contain updated requirements");
  }

  const hasHardSignal = labels.some((l) => HARD_LABELS.includes(l)) || /\b(refactor|architecture|migration|concurrency|cache|offline|oauth|security)\b/i.test(text);
  const hasEasySignal = labels.some((l) => EASY_LABELS.includes(l)) || /\b(typo|copy|readme|broken link|label|icon|rename)\b/i.test(text);

  const estimatedEffortRange = hasHardSignal && !hasEasySignal ? "6-12 hours" : hasEasySignal && !hasHardSignal ? "1-3 hours" : "3-6 hours";
  const confidence = body.length >= 120 && uncertaintyReasons.length === 0 ? "high" : body.length >= 40 ? "medium" : "low";

  return {
    rubric_version: input.analysis_rubric_version ?? RUBRIC_VERSION,
    main_task: title,
    technical_requirements: requirements.length > 0 ? requirements : ["Refer to issue description for implementation details"],
    dependencies_and_prerequisites: blockers,
    likely_components: paths,
    required_skills: [...new Set(skills)],
    estimated_effort_range: estimatedEffortRange,
    risks_and_unknowns: risks,
    confidence,
    uncertainty_reasons: uncertaintyReasons,
    needs_review: confidence === "low" || blockers.length > 0,
  };
}

export function classifyIssue(input: {
  issue: IssueInput;
  analysis?: ReturnType<typeof analyzeIssue>;
  rubric_version?: string;
}) {
  const analysis = input.analysis ?? analyzeIssue({ issue: input.issue, analysis_rubric_version: input.rubric_version });
  const text = `${input.issue.title}\n${input.issue.body ?? ""}`.toLowerCase();
  const labels = (input.issue.labels ?? []).map((l) => l.toLowerCase());

  let score = 0;
  const reasons: string[] = [];

  if (labels.some((l) => EASY_LABELS.includes(l))) {
    score -= 2;
    reasons.push("Has beginner/easy/docs label");
  }
  if (labels.some((l) => HARD_LABELS.includes(l))) {
    score += 2;
    reasons.push("Has architecture/migration/hard label");
  }
  if (/\b(typo|readme|broken link|copy|padding|color)\b/i.test(text)) {
    score -= 1;
    reasons.push("Scoped copy/UI/documentation change");
  }
  if (/\b(architecture|migration|offline|sync|concurrency|security|oauth|multi-org)\b/i.test(text)) {
    score += 2;
    reasons.push("Involves cross-cutting architecture, auth, or state sync");
  }
  if (analysis.likely_components.length >= 4 || analysis.technical_requirements.length >= 5) {
    score += 1;
    reasons.push("Touches multiple components or checklist items");
  }
  if (analysis.dependencies_and_prerequisites.length > 0) {
    score += 1;
    reasons.push("Contains prerequisite/dependency markers");
  }

  let difficulty: Difficulty = "medium";
  let estimatedHours = "3-6 hours";
  let claimDurationMinutes = 360;

  if (score <= -1) {
    difficulty = "easy";
    estimatedHours = "1-3 hours";
    claimDurationMinutes = 180;
  } else if (score >= 2) {
    difficulty = "hard";
    estimatedHours = "6-12 hours";
    claimDurationMinutes = 720;
  } else {
    reasons.push("Moderate implementation/testing scope");
  }

  return {
    rubric_version: input.rubric_version ?? RUBRIC_VERSION,
    difficulty,
    estimated_hours: estimatedHours,
    recommended_claim_duration_minutes: claimDurationMinutes,
    reason: reasons.join("; "),
    required_skills: analysis.required_skills,
    confidence: analysis.confidence,
    needs_review: analysis.needs_review,
  };
}

export function generateIssueSummary(input: {
  issue: IssueInput;
  difficulty?: Difficulty;
  repository_context?: RepoContextInput;
}) {
  const analysis = analyzeIssue({ issue: input.issue, repository_context: input.repository_context });
  const body = (input.issue.body ?? "").trim();
  const firstParagraph = body.split(/\r?\n\r?\n/)[0]?.trim() || input.issue.title;
  const acceptanceCriteria = extractCheckboxes(body);

  return {
    short_problem_statement: `${input.issue.title}${firstParagraph !== input.issue.title ? ` — ${firstParagraph.slice(0, 240)}` : ""}`,
    expected_outcome:
      acceptanceCriteria.length > 0
        ? `Complete the documented checklist items (${acceptanceCriteria.length} items) in the issue.`
        : "Resolve the task described in the source issue without changing unrelated behavior.",
    suggested_starting_points: analysis.likely_components,
    prerequisite_skills: analysis.required_skills,
    acceptance_criteria: acceptanceCriteria,
    difficulty: input.difficulty ?? null,
    original_issue_url: input.issue.html_url ?? null,
  };
}

export function validateIssueQuality(input: {
  issue: IssueInput;
  quality_rules?: { min_body_chars?: number; require_acceptance_criteria?: boolean };
}) {
  const minBodyChars = input.quality_rules?.min_body_chars ?? 25;
  const requireCriteria = input.quality_rules?.require_acceptance_criteria ?? false;
  const title = input.issue.title.trim();
  const body = (input.issue.body ?? "").trim();
  const text = `${title}\n${body}`.toLowerCase();
  const checkboxes = extractCheckboxes(body);

  const missingInformation: string[] = [];
  const ambiguityWarnings: string[] = [];
  const missingAcceptanceCriteria: string[] = [];
  const dependencyWarnings: string[] = [];

  if (title.length < 8) {
    missingInformation.push("Issue title is too short to describe the task clearly");
  }
  if (body.length < minBodyChars) {
    missingInformation.push(`Issue body is shorter than ${minBodyChars} characters`);
  }
  if (/\b(fix|improve|update|cleanup)\s+(stuff|things|misc|issues)\b/i.test(title)) {
    ambiguityWarnings.push("Title appears vague; clarify the expected change");
  }
  if (checkboxes.length === 0 && !/\b(should|expected|accept|criteria|must|returns)\b/i.test(body)) {
    missingAcceptanceCriteria.push("No explicit acceptance criteria or expected behavior statements detected");
  }
  for (const w of BLOCKER_WORDS) {
    if (text.includes(w)) dependencyWarnings.push(`Issue mentions "${w}"`);
  }

  const blockedByCriteria = requireCriteria && missingAcceptanceCriteria.length > 0;
  const isEligible = missingInformation.length === 0 && dependencyWarnings.length === 0 && !blockedByCriteria;

  return {
    is_eligible: isEligible,
    missing_information: missingInformation,
    ambiguity_warnings: ambiguityWarnings,
    missing_acceptance_criteria: missingAcceptanceCriteria,
    dependency_warnings: dependencyWarnings,
    needs_review: !isEligible || ambiguityWarnings.length > 0 || missingAcceptanceCriteria.length > 0,
  };
}
