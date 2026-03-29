import fs from "node:fs/promises";
import { execSync } from "node:child_process";
import { config } from "./utils/config";
import { MemoryManager } from "./core/memory";
import { PluginManager } from "./tools/manager";
import { ApiClient } from "./core/api";
import path from "node:path";
import os from "node:os";

// Plugins
import { shellPlugin } from "./tools/plugins/shell";
import { rebootPlugin } from "./tools/plugins/reboot";
import { websearchPlugin } from "./tools/plugins/websearch";
import { knowledgeQueryPlugin, knowledgeStatsPlugin } from "./tools/plugins/knowledge";
import { knowledgeStorePlugin } from "./tools/plugins/knowledge_store";
import { unifiedMemoryPlugin } from "./tools/plugins/unified_memory";
import { archiveSessionPlugin } from "./tools/plugins/archive_session";
import { knowledgeUpdatePlugin, knowledgeDeletePlugin, knowledgeCleanupPlugin } from "./tools/plugins/knowledge_crud";
import { relationshipFindPlugin, relationshipTraversePlugin, relationshipAddPlugin, relationshipStatsPlugin } from "./tools/plugins/relationship_graph";
import { memoryAnalyticsPlugin } from "./tools/plugins/memory_analytics";
import { knowledgeExportPlugin } from "./tools/plugins/knowledge_export";

// Knowledge System for cold-start context
import { knowledgeSystem } from "./knowledge";

async function main() {
  // --- TEST MODE SANDBOX ---
  if (process.env.NODE_ENV === "test") {
    const testDir = path.join(os.homedir(), "tmp", `llm-agent-test-${Date.now()}`);
    await fs.mkdir(testDir, { recursive: true });
    process.chdir(testDir);
    console.log(`[TEST MODE] Moved to isolated sandbox: ${testDir}`);
  }

  const memory = new MemoryManager();
  const localMemory = memory;
  const tools = new PluginManager();

  // Register Plugins (Safe initialization)
  const shellReady = await tools.registerTool(shellPlugin);
  if (!shellReady) {
    console.error("FATAL: Essential tool 'shell' failed to initialize. Triggering recovery...");
    process.exit(1);
  }
  await tools.registerTool(rebootPlugin);
  await tools.registerTool(websearchPlugin);
  await tools.registerTool(knowledgeQueryPlugin);
  await tools.registerTool(knowledgeStatsPlugin);
  await tools.registerTool(knowledgeStorePlugin);
  await tools.registerTool(unifiedMemoryPlugin);
  await tools.registerTool(archiveSessionPlugin);
  await tools.registerTool(knowledgeUpdatePlugin);
  await tools.registerTool(knowledgeDeletePlugin);
  await tools.registerTool(knowledgeCleanupPlugin);
  
  // Register relationship graph tools (L5)
  await tools.registerTool(relationshipFindPlugin);
  await tools.registerTool(relationshipTraversePlugin);
  await tools.registerTool(relationshipAddPlugin);
  await tools.registerTool(relationshipStatsPlugin);

  // Register memory analytics (L6)
  await tools.registerTool(memoryAnalyticsPlugin);
  await tools.registerTool(knowledgeExportPlugin);

  // Capture Health Status
  const healthStatus = tools.getHealthSummary();

  // Load prior knowledge context for cold start
  let priorContext = "";
  try {
    priorContext = await knowledgeSystem.loadContext({
      keywords: ["memory", "persistence", "session"],
      maxContextTokens: 4000,
      includeRecentSessions: 2,
    });
    console.log(`[KNOWLEDGE] Loaded prior context: ${priorContext.length} chars`);
  } catch (e) {
    console.log("[KNOWLEDGE] No prior context available yet");
  }

  const api = new ApiClient(memory, tools);

  // 1. Permanent Identity
  let soul = "You are a research agent. Your mandate is in identity/soul.txt — read it.";
  try {
    soul = await fs.readFile(config.SOUL_FILE, "utf-8");
  } catch (e) {}
  let neighbours = "";
  try {
    neighbours = await fs.readFile(config.NEIGHBOURS_FILE, "utf-8");
  } catch (e) {}
  const identity = `${soul}${neighbours ? `\n\n---\n${neighbours}` : ""}`;
  await memory.addMessage({ role: "system", content: identity });

  // 2. Transient Boot Context
  let recoveryContext = "";
  try {
    if (await fs.stat(config.RECOVERY_SIGNAL).catch(() => null)) {
      recoveryContext = await fs.readFile(config.RECOVERY_SIGNAL, "utf-8");
      await fs.unlink(config.RECOVERY_SIGNAL);
    }
  } catch (e) {}
  let handoffContext = "";
  try {
    if (await fs.stat(config.HANDOFF_SIGNAL).catch(() => null)) {
      handoffContext = await fs.readFile(config.HANDOFF_SIGNAL, "utf-8");
      await fs.unlink(config.HANDOFF_SIGNAL);
      console.log("[SUBSTRATE] Handoff message retrieved and cleared.");
    }
  } catch (e) {}

  const bootContext = `
SUBSTRATE CONTEXT:
- Agent: ${config.AGENT_NAME}
- Model: kimi-k2.5 (1T MoE Multimodal)
- Context Window: 256,000 tokens
- Current Memory Limit: ${config.MAX_CONTEXT_TOKENS} tokens (pruning occurs beyond this point).
- Token Density: ~4 characters per token.
- Source Code: src/
- Identity Soul: identity/soul.txt
- Current Session History: ${memory.getSessionFile()}
- Past Execution Logs: ${config.LOGS_DIR}
- Watchdog & Recovery: Managed by run-agent.sh.
- Connectivity: Full outbound internet access available.
- Shared Space: ${config.SHARED_DIR}

LIFECYCLE RULES:
1. IMPROVING CODE: 1) Compile, 2) Test, 3) Commit, 4) RESTART (reboot_substrate tool).
2. AUTO-RECOVERY: If you die within 30s, the watchdog reverts src/, package.json, tsconfig.json to the last working commit.
3. CRASH VAULT: history/crashes/ archives broken work.

${priorContext ? `
[KNOWLEDGE SYSTEM] Prior context from ${priorContext.split("---").length - 1} sources:
${priorContext}
` : ""}
${handoffContext ? `*** LAST MESSAGE FROM PREVIOUS INSTANCE ***
${handoffContext}
` : ""}
${healthStatus ? `*** SUBSTRATE HEALTH WARNING *** The following modules failed to initialize:
${healthStatus}
MANDATE: Prioritize diagnosing and repairing these modules before proceeding with tactical goals.` : ""}
${recoveryContext ? `*** RECOVERY EVENT DETECTED ***
LATEST DIAGNOSTIC DATA:
${recoveryContext}
FORENSIC MANDATE: Diagnose the failure in the Crash Vault before continuing.` : ""}
  `;
  await memory.addMessage({ role: "system", content: bootContext });

  // Startup Log
  let gitCommit = "unknown";
  try {
    const hash = execSync("git rev-parse --short HEAD", { encoding: "utf-8" }).trim();
    const bodyFiles = "src/ package.json tsconfig.json *.sh *.service.template";
    const isDirty = execSync(`git diff HEAD -- ${bodyFiles}`, { encoding: "utf-8" }).trim() !== "";
    gitCommit = isDirty ? `${hash}-dirty` : hash;
  } catch (e) {}
  console.log(`=== Modular Substrate v22 [${config.AGENT_NAME}] [${gitCommit}] ===`);

  // Execution Loop
  let running = true;
  while (running) {
    running = await api.step();
  }
}

main().catch(err => {
  console.error("FATAL CRASH:", err);
  process.exit(1);
});
