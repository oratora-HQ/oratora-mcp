// update_form_settings must pass regenerateWebhookSecret through to the REST body
// and show the returned webhookSecret in the tool result.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function withClient(fn) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, body: JSON.parse(raw || "{}") });
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ form: { id: "f1", settings: {} }, webhookSecret: "whsec_once" }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
    env: { ...process.env, ORATORA_API_KEY: "test", ORATORA_API_URL: `http://127.0.0.1:${server.address().port}` },
  });
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(transport);
  try {
    await fn(client, seen);
  } finally {
    await client.close();
    server.close();
  }
}

test("update_form_settings declares regenerateWebhookSecret as a boolean", async () => {
  await withClient(async (client) => {
    const tool = (await client.listTools()).tools.find((t) => t.name === "update_form_settings");
    assert.equal(tool.inputSchema.properties.regenerateWebhookSecret.type, "boolean");
    assert.ok(!tool.inputSchema.required?.includes("regenerateWebhookSecret"));
  });
});

test("regenerateWebhookSecret is sent in the PATCH body and webhookSecret is returned", async () => {
  await withClient(async (client, seen) => {
    const out = await client.callTool({
      name: "update_form_settings",
      arguments: { formId: "f1", settings: { webhookUrl: "https://example.com/h" }, regenerateWebhookSecret: true },
    });
    assert.deepEqual(seen[0], {
      method: "PATCH",
      url: "/api/v1/forms/f1/settings",
      body: { webhookUrl: "https://example.com/h", regenerateWebhookSecret: true },
    });
    assert.match(out.content[0].text, /"webhookSecret": "whsec_once"/);
  });
});

test("the flag is left out of the body when not set", async () => {
  await withClient(async (client, seen) => {
    await client.callTool({ name: "update_form_settings", arguments: { formId: "f1", settings: { showProgress: true } } });
    assert.deepEqual(seen[0].body, { showProgress: true });
  });
});

test("settings is optional, so a rotation-only call sends just the flag and keeps the stored settings", async () => {
  await withClient(async (client, seen) => {
    const tool = (await client.listTools()).tools.find((t) => t.name === "update_form_settings");
    assert.ok(!tool.inputSchema.required?.includes("settings"));
    const out = await client.callTool({ name: "update_form_settings", arguments: { formId: "f1", regenerateWebhookSecret: true } });
    assert.deepEqual(seen[0], { method: "PATCH", url: "/api/v1/forms/f1/settings", body: { regenerateWebhookSecret: true } });
    assert.match(out.content[0].text, /"webhookSecret": "whsec_once"/);
  });
});

test("a call with neither settings nor the flag is refused without a request", async () => {
  await withClient(async (client, seen) => {
    const out = await client.callTool({ name: "update_form_settings", arguments: { formId: "f1" } });
    assert.equal(out.isError, true);
    assert.equal(seen.length, 0);
  });
});
