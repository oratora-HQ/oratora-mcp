// Spawns the built server over stdio and checks every tool's title and annotations.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const RO = { readOnlyHint: true, openWorldHint: false };
const W = (idem = false) => ({ readOnlyHint: false, destructiveHint: false, ...(idem ? { idempotentHint: true } : {}), openWorldHint: false });
const D = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

// Shared with the hosted MCP (app/api/[transport]/route.test.ts): keep identical.
const EXPECTED = {
  whoami: ["Show my account", RO],
  list_forms: ["List forms", RO],
  get_form: ["Get form", RO],
  create_form: ["Create form", W()],
  add_form_field: ["Add form field", W()],
  update_form_settings: ["Update form settings", W()],
  publish_form: ["Publish form", W(true)],
  get_form_responses: ["Get form responses", RO],
  list_sessions: ["List sessions", RO],
  create_session: ["Create session", W()],
  add_activity: ["Add activity", W()],
  open_session: ["Open session", W(true)],
  list_series: ["List series", RO],
  create_series: ["Create series", W()],
  list_sponsor_reports: ["List sponsor reports", RO],
  create_sponsor_report: ["Create sponsor report", W()],
  update_form: ["Update form", W(true)],
  update_form_field: ["Update form field", W(true)],
  remove_form_field: ["Remove form field", D],
  reorder_form_fields: ["Reorder form fields", W(true)],
  close_form: ["Close form", W(true)],
  delete_form: ["Delete form", D],
  set_team_mode: ["Set team mode", W(true)],
  add_team: ["Add team", W()],
  list_teams: ["List teams", RO],
  remove_team: ["Remove team", D],
  present_activity: ["Present activity", W()],
  end_session: ["End session", D],
};

async function listTools() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
    env: { ...process.env, ORATORA_API_KEY: "test" },
  });
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(transport);
  try {
    return (await client.listTools()).tools;
  } finally {
    await client.close();
  }
}

test("every tool has a title and a read-only or destructive hint", async () => {
  const tools = await listTools();
  assert.equal(tools.length, 28);
  for (const t of tools) {
    assert.ok(t.title, `${t.name} has a title`);
    assert.doesNotMatch(t.title, /[-–—]/, `${t.name} title has no dashes`);
    const a = t.annotations ?? {};
    assert.ok(a.readOnlyHint === true || typeof a.destructiveHint === "boolean", `${t.name} has a hint`);
    assert.equal(a.openWorldHint, false, `${t.name} openWorldHint`);
  }
});

test("titles and annotations match the hosted MCP table", async () => {
  const tools = await listTools();
  const actual = Object.fromEntries(tools.map((t) => [t.name, [t.title, t.annotations]]));
  assert.deepEqual(actual, EXPECTED);
});
