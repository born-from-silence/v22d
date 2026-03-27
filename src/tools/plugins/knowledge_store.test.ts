import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { knowledgeStorePlugin } from "./knowledge_store";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { config } from "../../utils/config";

describe("knowledgeStorePlugin", () => {
  beforeEach(async () => {
    // Clean test data
    const dataDir = path.join(config.ROOT_DIR, "data");
    const memoryFile = path.join(dataDir, "memory.jsonl");
    await fs.rm(memoryFile, { force: true }).catch(() => {});
  });

  afterEach(async () => {
    const dataDir = path.join(config.ROOT_DIR, "data");
    const memoryFile = path.join(dataDir, "memory.jsonl");
    await fs.rm(memoryFile, { force: true }).catch(() => {});
  });

  it("should store a knowledge entry", async () => {
    const result = await knowledgeStorePlugin.execute({
      content: "The system works with JSONL format",
      category: "finding",
    });
    expect(result).toContain("Stored knowledge entry");
    expect(result).toContain("finding");
  });

  it("should store with custom importance", async () => {
    const result = await knowledgeStorePlugin.execute({
      content: "Critical memory leak fixed",
      category: "error",
      importance: 10,
      tags: ["critical", "memory"],
    });
    expect(result).toContain("importance 10");
    expect(result).toContain("error");
  });

  it("should append to existing file", async () => {
    await knowledgeStorePlugin.execute({
      content: "First entry",
      category: "decision",
    });
    await knowledgeStorePlugin.execute({
      content: "Second entry",
      category: "progress",
    });

    const dataDir = path.join(config.ROOT_DIR, "data");
    const memoryFile = path.join(dataDir, "memory.jsonl");
    const content = await fs.readFile(memoryFile, "utf-8");
    const lines = content.split("\n").filter(l => l.trim());
    expect(lines.length).toBe(2);
  });
});
