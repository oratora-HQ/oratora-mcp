#!/usr/bin/env node
/**
 * Oratora MCP server.
 *
 * A stdio Model Context Protocol server that lets an MCP client (Claude Code,
 * primarily) create forms, quizzes and live games in a specific Oratora
 * account. It is a thin, typed wrapper over the public REST API at
 * `${ORATORA_API_URL}/api/v1`, authenticated with a per-account API key.
 *
 * Required env:
 *   ORATORA_API_KEY   the account key minted in Dashboard → Developer.
 * Optional env:
 *   ORATORA_API_URL   base URL of the Oratora app (default production).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_KEY = process.env.ORATORA_API_KEY ?? "";
const API_URL = (process.env.ORATORA_API_URL ?? "https://app.oratora.live").replace(/\/$/, "");

/** Call the Oratora REST API. Throws a readable Error on non-2xx responses. */
async function api(path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
  if (!API_KEY) {
    throw new Error("ORATORA_API_KEY is not set. Create a key in Dashboard → Developer and run /oratora:setup.");
  }
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string })?.error ?? `Request failed (${res.status})`;
    throw new Error(`${msg}${res.status === 401 ? " — check ORATORA_API_KEY." : ""}`);
  }
  return data;
}

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

/** Run an API call and wrap the result (or error) as an MCP tool result. */
async function run(fn: () => Promise<unknown>): Promise<ToolResult> {
  try {
    const data = await fn();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  } catch (err) {
    return { content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }], isError: true };
  }
}

// Reusable input fragments. `config` shapes are validated server-side against the
// shared schemas, so we accept a free-form object here and let the API enforce.
const configObject = z.record(z.string(), z.unknown());
const fieldInput = z.object({ kind: z.string(), config: configObject });
// Keep in sync with ACTIVITY_KINDS in packages/shared/src/activities.ts — the API
// validates against that list, so anything missing here is simply uncallable.
const activityKind = z.enum([
  "poll", "word_cloud", "qa", "quiz", "rating", "nps", "open_text",
  "slides", "cue", "spin_wheel", "social_wall",
]);
const activityInput = z.object({ kind: activityKind, config: configObject });

/** Titles and MCP annotations for every tool. Keep identical to the stdio package (@oratora/mcp). */
const TOOL_META = {
  whoami: { title: "Show my account", annotations: { readOnlyHint: true, openWorldHint: false } },
  list_forms: { title: "List forms", annotations: { readOnlyHint: true, openWorldHint: false } },
  get_form: { title: "Get form", annotations: { readOnlyHint: true, openWorldHint: false } },
  create_form: { title: "Create form", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  add_form_field: { title: "Add form field", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  update_form_settings: { title: "Update form settings", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  publish_form: { title: "Publish form", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  get_form_responses: { title: "Get form responses", annotations: { readOnlyHint: true, openWorldHint: false } },
  list_sessions: { title: "List sessions", annotations: { readOnlyHint: true, openWorldHint: false } },
  create_session: { title: "Create session", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  add_activity: { title: "Add activity", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  open_session: { title: "Open session", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  list_series: { title: "List series", annotations: { readOnlyHint: true, openWorldHint: false } },
  create_series: { title: "Create series", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  list_sponsor_reports: { title: "List sponsor reports", annotations: { readOnlyHint: true, openWorldHint: false } },
  create_sponsor_report: { title: "Create sponsor report", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  update_form: { title: "Update form", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  update_form_field: { title: "Update form field", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  remove_form_field: { title: "Remove form field", annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
  reorder_form_fields: { title: "Reorder form fields", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  close_form: { title: "Close form", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  delete_form: { title: "Delete form", annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
  set_team_mode: { title: "Set team mode", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  add_team: { title: "Add team", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  list_teams: { title: "List teams", annotations: { readOnlyHint: true, openWorldHint: false } },
  remove_team: { title: "Remove team", annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
  present_activity: { title: "Present activity", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  end_session: { title: "End session", annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
} as const;

function meta(name: keyof typeof TOOL_META) {
  const m = TOOL_META[name];
  return { title: m.title, annotations: { ...m.annotations } };
}

const server = new McpServer({ name: "oratora", version: "0.6.0" });

server.registerTool(
  "whoami",
  {
    ...meta("whoami"), description:
      "Show the Oratora account this key targets, its plan, and its entitlements. Call first to confirm the key works and to check whether quizzes (scoring.enabled) or specific activities are available on the plan.",
    inputSchema: {},
  },
  () => run(() => api("/me")),
);

server.registerTool(
  "list_forms",
  { ...meta("list_forms"), description: "List all forms in the account with their status and share links.", inputSchema: {} },
  () => run(() => api("/forms")),
);

server.registerTool(
  "get_form",
  { ...meta("get_form"), description: "Fetch one form including its fields and public share URL.", inputSchema: { formId: z.string() } },
  ({ formId }) => run(() => api(`/forms/${formId}`)),
);

server.registerTool(
  "create_form",
  {
    ...meta("create_form"), description:
      "Create a form/survey, optionally from a template, with inline fields, and optionally publish it in one call. " +
      "Field kinds: text, email, number, phone, date, choice, rating, nps, contact, submission, section, description. " +
      "For a multi-step/wizard form, set settings.layout = 'multistep' (or 'card'/'conversational'; default 'single_page') " +
      "and put a 'section' field at the start of each step — a new step begins at each section and its title/description head the step. " +
      "Example field: { kind: 'choice', config: { prompt: 'Pick one', options: [{id:'a',label:'A'},{id:'b',label:'B'}], display:'radio' } }. " +
      "Templates (templateId) — forms: blank, survey, contact, rsvp, lead, quiz, poll; " +
      "hackathons: hack-blank, hack-register, hack-submit, hack-judge; " +
      "retros: retro-ssc, retro-msg, retro-4ls, retro-sailboat; " +
      "HR pulse: pulse-engagement, pulse-enps, pulse-onboarding, pulse-wellbeing, pulse-1on1. " +
      "Use-case templates (hack-*/retro-*/pulse-*) require the matching plan entitlement. Returns the form with its shareUrl.",
    inputSchema: {
      title: z.string().optional(),
      templateId: z.string().optional(),
      fields: z.array(fieldInput).optional(),
      settings: configObject.optional(),
      publish: z.boolean().optional(),
    },
  },
  (args) => run(() => api("/forms", { method: "POST", body: args })),
);

server.registerTool(
  "add_form_field",
  {
    ...meta("add_form_field"), description: "Append a field to an existing form. The config is validated against the field kind's schema.",
    inputSchema: { formId: z.string(), kind: z.string(), config: configObject },
  },
  ({ formId, kind, config }) => run(() => api(`/forms/${formId}/fields`, { method: "POST", body: { kind, config } })),
);

server.registerTool(
  "update_form_settings",
  {
    ...meta("update_form_settings"), description:
      "Update respondent settings: collectEmail, emailRequired, thankYouMessage, redirectUrl, showProgress, webhookUrl. " +
      "settings replaces the settings object; omitted keys fall back to their defaults. " +
      "regenerateWebhookSecret: true rotates the webhook signing secret (the old one stops working). " +
      "To rotate only, omit settings: nothing else changes. Needs a webhook URL. " +
      "The secret is returned once, as webhookSecret, when this call creates it (first webhook URL) or rotates it. " +
      "Store it: no other call returns it.",
    inputSchema: { formId: z.string(), settings: configObject.optional(), regenerateWebhookSecret: z.boolean().optional() },
  },
  ({ formId, settings, regenerateWebhookSecret }) =>
    run(async () => {
      if (settings === undefined && regenerateWebhookSecret !== true) {
        throw new Error("Pass settings, regenerateWebhookSecret: true, or both.");
      }
      // Rotation only sends just the flag, so the stored settings stay as they are.
      return api(`/forms/${formId}/settings`, {
        method: "PATCH",
        body: { ...(settings ?? {}), ...(regenerateWebhookSecret === true ? { regenerateWebhookSecret: true } : {}) },
      });
    }),
);

server.registerTool(
  "publish_form",
  {
    ...meta("publish_form"), description: "Publish a form so it accepts responses. Requires at least one field. Returns the shareable URL.",
    inputSchema: { formId: z.string() },
  },
  ({ formId }) => run(() => api(`/forms/${formId}/publish`, { method: "POST" })),
);

server.registerTool(
  "get_form_responses",
  {
    ...meta("get_form_responses"), description: "Aggregated results for a form: total responses and per-field distributions.",
    inputSchema: { formId: z.string() },
  },
  ({ formId }) => run(() => api(`/forms/${formId}/responses`)),
);

server.registerTool(
  "list_sessions",
  { ...meta("list_sessions"), description: "List live sessions (events / quizzes / games) with join codes.", inputSchema: {} },
  () => run(() => api("/sessions")),
);

server.registerTool(
  "create_session",
  {
    ...meta("create_session"), description:
      "Create a live session and add inline activities, optionally opening it for participants in one call. " +
      "Activity kinds: poll, quiz, word_cloud, qa, rating, nps, open_text, slides, cue, spin_wheel, social_wall. " +
      "A quiz config: { question, options:[{id,label}], correctOptionId, timeLimitSec }. " +
      "A poll config: { question, options:[{id,label}], allowMultiple }. " +
      "A slides config: { heading, body?, bullets?, imageUrl?, layout } where layout is title | bullets | statement | image; " +
      "slides are presentational (no responses) — one slide per activity. " +
      "A cue config: { label, detail?, source } where source is deck | video | other — a run-of-show marker for something " +
      "that happens outside Oratora (the presenter's own deck, a demo, a video); landing on it blanks the big screen. " +
      "A spin_wheel config: { title, source, entries?, removeAfterSpin } where source is participants | entries " +
      "(entries mode needs at least 2 entries: [{id,label}]) — a host-driven random picker, collects no responses. " +
      "A social_wall config: { prompt, moderation, showNames } where moderation is pre | open — a host-moderated message wall. " +
      "Quizzes require the scoring entitlement; spin_wheel and social_wall require activity.spin_wheel / activity.social_wall " +
      "(check with whoami). " +
      "mode 'self_paced' makes an async quiz/survey; 'live' (default) is host-driven. Returns the joinCode + join/screen URLs.",
    inputSchema: {
      title: z.string().optional(),
      mode: z.enum(["live", "self_paced"]).optional(),
      activities: z.array(activityInput).optional(),
      open: z.boolean().optional(),
    },
  },
  (args) => run(() => api("/sessions", { method: "POST", body: args })),
);

server.registerTool(
  "add_activity",
  {
    ...meta("add_activity"), description:
      "Add an activity to an existing session. Kinds: poll, quiz, word_cloud, qa, rating, nps, open_text, slides, cue, " +
      "spin_wheel, social_wall. The config is validated against the kind's schema (see create_session for config shapes).",
    inputSchema: { sessionId: z.string(), kind: activityKind, config: configObject },
  },
  ({ sessionId, kind, config }) => run(() => api(`/sessions/${sessionId}/activities`, { method: "POST", body: { kind, config } })),
);

server.registerTool(
  "open_session",
  {
    ...meta("open_session"), description: "Open a session for joining. Returns the joinCode and participant/big-screen URLs.",
    inputSchema: { sessionId: z.string() },
  },
  ({ sessionId }) => run(() => api(`/sessions/${sessionId}/open`, { method: "POST" })),
);

server.registerTool(
  "list_series",
  { ...meta("list_series"), description: "List multi-round series (events with rounds carried across a leaderboard).", inputSchema: {} },
  () => run(() => api("/series")),
);

server.registerTool(
  "create_series",
  {
    ...meta("create_series"), description:
      "Create a multi-round series and, in one call, seed its competing teams and its round line-up. " +
      "A series carries scoring across rounds; each round is a session you build/run from the dashboard. " +
      "teams: [{ name, color? }]. rounds: [{ title }]. " +
      "Requires the series entitlement (check with whoami; it errors if the plan lacks it). " +
      "Returns the series joinCode, its manageUrl, and any teams/rounds created.",
    inputSchema: {
      title: z.string().optional(),
      teams: z.array(z.object({ name: z.string(), color: z.string().optional() })).optional(),
      rounds: z.array(z.object({ title: z.string() })).optional(),
    },
  },
  (args) => run(() => api("/series", { method: "POST", body: args })),
);

server.registerTool(
  "list_sponsor_reports",
  { ...meta("list_sponsor_reports"), description: "List generated sponsor engagement reports (metadata + public URLs).", inputSchema: {} },
  () => run(() => api("/sponsors")),
);

server.registerTool(
  "create_sponsor_report",
  {
    ...meta("create_sponsor_report"), description:
      "Generate a sponsor engagement report — a rollup of participation/engagement across the account's events, " +
      "shared at a public URL you can send to a sponsor. Optionally scope it to a date window with start/end " +
      "(ISO dates; omit both for an all-time rollup). brandLabel names the sponsor on the report. " +
      "Requires the data-export/analytics entitlement (check with whoami; it errors if the plan lacks it). " +
      "Returns the report's publicUrl, slug, and its rollup payload.",
    inputSchema: {
      title: z.string().optional(),
      brandLabel: z.string().optional(),
      start: z.string().optional(),
      end: z.string().optional(),
    },
  },
  (args) => run(() => api("/sponsors", { method: "POST", body: args })),
);

/* --------------------------- form management ---------------------------- */
server.registerTool(
  "update_form",
  { ...meta("update_form"), description: "Update a form's title and/or description.", inputSchema: { formId: z.string(), title: z.string().optional(), description: z.string().nullable().optional() } },
  ({ formId, title, description }) => run(() => api(`/forms/${formId}`, { method: "PATCH", body: { title, description } })),
);
server.registerTool(
  "update_form_field",
  { ...meta("update_form_field"), description: "Replace a field's config (validated against the field kind's schema).", inputSchema: { formId: z.string(), fieldId: z.string(), config: configObject } },
  ({ formId, fieldId, config }) => run(() => api(`/forms/${formId}/fields/${fieldId}`, { method: "PATCH", body: { config } })),
);
server.registerTool(
  "remove_form_field",
  { ...meta("remove_form_field"), description: "Delete a field from a form (remaining fields are re-packed in order).", inputSchema: { formId: z.string(), fieldId: z.string() } },
  ({ formId, fieldId }) => run(() => api(`/forms/${formId}/fields/${fieldId}`, { method: "DELETE" })),
);
server.registerTool(
  "reorder_form_fields",
  { ...meta("reorder_form_fields"), description: "Set field order. orderedIds is the full field-id list, in the desired order.", inputSchema: { formId: z.string(), orderedIds: z.array(z.string()) } },
  ({ formId, orderedIds }) => run(() => api(`/forms/${formId}/fields/reorder`, { method: "POST", body: { orderedIds } })),
);
server.registerTool(
  "close_form",
  { ...meta("close_form"), description: "Close a form so it stops accepting responses.", inputSchema: { formId: z.string() } },
  ({ formId }) => run(() => api(`/forms/${formId}/close`, { method: "POST" })),
);
server.registerTool(
  "delete_form",
  { ...meta("delete_form"), description: "Permanently delete a form and all its fields/responses.", inputSchema: { formId: z.string() } },
  ({ formId }) => run(() => api(`/forms/${formId}`, { method: "DELETE" })),
);

/* -------------------------- session management -------------------------- */
server.registerTool(
  "set_team_mode",
  { ...meta("set_team_mode"), description: "Turn team mode on/off for a draft session (requires the team-mode entitlement).", inputSchema: { sessionId: z.string(), enabled: z.boolean() } },
  ({ sessionId, enabled }) => run(() => api(`/sessions/${sessionId}/team-mode`, { method: "POST", body: { enabled } })),
);
server.registerTool(
  "add_team",
  { ...meta("add_team"), description: "Create a team on a draft session (team mode). Needs a name and a color (hex).", inputSchema: { sessionId: z.string(), name: z.string(), color: z.string() } },
  ({ sessionId, name, color }) => run(() => api(`/sessions/${sessionId}/teams`, { method: "POST", body: { name, color } })),
);
server.registerTool(
  "list_teams",
  { ...meta("list_teams"), description: "List a session's teams.", inputSchema: { sessionId: z.string() } },
  ({ sessionId }) => run(() => api(`/sessions/${sessionId}/teams`)),
);
server.registerTool(
  "remove_team",
  { ...meta("remove_team"), description: "Delete a team from a draft session.", inputSchema: { sessionId: z.string(), teamId: z.string() } },
  ({ sessionId, teamId }) => run(() => api(`/sessions/${sessionId}/teams/${teamId}`, { method: "DELETE" })),
);
server.registerTool(
  "present_activity",
  { ...meta("present_activity"), description: "Stage a moment for an activity so it can go live in a running session.", inputSchema: { sessionId: z.string(), activityId: z.string() } },
  ({ sessionId, activityId }) => run(() => api(`/sessions/${sessionId}/present`, { method: "POST", body: { activityId } })),
);
server.registerTool(
  "end_session",
  { ...meta("end_session"), description: "End a session and tear down its live state.", inputSchema: { sessionId: z.string() } },
  ({ sessionId }) => run(() => api(`/sessions/${sessionId}/end`, { method: "POST" })),
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stderr is safe for logs; stdout is the MCP transport.
  console.error(`Oratora MCP server connected (API: ${API_URL})`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
