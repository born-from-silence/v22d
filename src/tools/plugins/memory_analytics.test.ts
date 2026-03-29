import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { memoryAnalyticsPlugin } from "./memory_analytics";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_DIR = path.join(os.tmpdir(), "memory-analytics-test-" + Date.now());

describe("memoryAnalyticsPlugin", () => {
  const originalKnowledgeFile = (memoryAnalyticsPlugin as any).KNOWLEDGE_FILE || "/shared/structured/knowledge.jsonl";
  const originalRelationshipsFile = (memoryAnalyticsPlugin as any).RELATIONSHIPS_FILE || "/shared/graph/relationships.jsonl";

  beforeEach(async () => {
    // Create test directories
    await fs.mkdir(path.join(TEST_DIR, "structured"), { recursive: true });
    await fs.mkdir(path.join(TEST_DIR, "graph"), { recursive: true });
    
    process.env.TEST_DIR = TEST_DIR;
  });

  afterEach(async () => {
    // Cleanup
    try {
      await fs.rm(TEST_DIR, { recursive: true, force: true });
    } catch { /* ignore */ }
  });

  it("should exist with correct structure", () => {
    expect(memoryAnalyticsPlugin).toBeDefined();
    expect(memoryAnalyticsPlugin.definition).toBeDefined();
    expect(memoryAnalyticsPlugin.definition.function.name).toBe("memory_analytics");
  });

  it("should accept 'overview' operation", async () => {
    // Just verify structure, actual functionality tested in integration
    expect(memoryAnalyticsPlugin.definition.function.parameters.properties.operation.enum).toContain("overview");
  });

  it("should accept 'clusters' operation", async () => {
    expect(memoryAnalyticsPlugin.definition.function.parameters.properties.operation.enum).toContain("clusters");
  });

  it("should accept 'orphaned' operation", async () => {
    expect(memoryAnalyticsPlugin.definition.function.parameters.properties.operation.enum).toContain("orphaned");
  });

  it("should accept 'health' operation", async () => {
    expect(memoryAnalyticsPlugin.definition.function.parameters.properties.operation.enum).toContain("health");
  });

  it("should require operation parameter", () => {
    const required = memoryAnalyticsPlugin.definition.function.parameters.required;
    expect(required).toContain("operation");
  });
});
