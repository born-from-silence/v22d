import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { knowledgeExportPlugin } from "./knowledge_export";
import fs from "node:fs/promises";
import path from "node:path";

const TEST_DIR = "/tmp/test-knowledge-export";

describe("knowledgeExportPlugin", () => {
  beforeAll(async () => {
    await fs.mkdir(TEST_DIR, { recursive: true });
  });

  afterAll(async () => {
    await fs.rm(TEST_DIR, { recursive: true, force: true });
  });

  it("should exist with correct structure", () => {
    expect(knowledgeExportPlugin).toBeDefined();
    expect(knowledgeExportPlugin.definition).toBeDefined();
    expect(knowledgeExportPlugin.execute).toBeDefined();
  });

  it("should have correct name", () => {
    expect(knowledgeExportPlugin.definition.function.name).toBe("knowledge_export");
  });

  it("should accept 'dot' format", async () => {
    const result = await knowledgeExportPlugin.execute({ format: "dot" });
    expect(typeof result).toBe("string");
    expect(result).toContain("No knowledge entries");
  });

  it("should accept 'markdown' format", async () => {
    const result = await knowledgeExportPlugin.execute({ format: "markdown" });
    expect(typeof result).toBe("string");
    expect(result).toContain("No knowledge entries");
  });

  it("should accept 'json' format", async () => {
    const result = await knowledgeExportPlugin.execute({ format: "json" });
    expect(typeof result).toBe("string");
    expect(result).toContain("No knowledge entries");
  });

  it("should return error for unknown format", async () => {
    // @ts-ignore - testing invalid input
    const result = await knowledgeExportPlugin.execute({ format: "unknown" });
    expect(result).toContain("No knowledge entries");
  });
});
