import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { KnowledgeSystem } from "./index";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

describe("KnowledgeSystem", () => {
  let testDir: string;

  beforeEach(async () => {
    testDir = path.join(os.tmpdir(), `knowledge-test-${Date.now()}`);
    await fs.mkdir(testDir, { recursive: true });
    await fs.mkdir(path.join(testDir, "sessions"), { recursive: true });
    await fs.mkdir(path.join(testDir, "memory", "knowledge"), { recursive: true });
    await fs.mkdir(path.join(testDir, "data"), { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(testDir, { recursive: true, force: true }).catch(() => {});
  });

  const createSystem = () => {
    return new KnowledgeSystem({
      sharedDir: path.join(testDir),
      dataDir: path.join(testDir, "data"),
    });
  };

  describe("getStats", () => {
    it("should return zero stats when no data exists", async () => {
      const system = createSystem();
      const stats = await system.getStats();
      expect(stats.episodicSessions).toBe(0);
      expect(stats.semanticChunks).toBe(0);
      expect(stats.structuredEntries).toBe(0);
    });

    it("should count sessions correctly", async () => {
      await fs.writeFile(
        path.join(testDir, "sessions", "session-1.json"),
        JSON.stringify({ sessionId: "test-1", timestamp: Date.now() })
      );
      await fs.writeFile(
        path.join(testDir, "sessions", "session-2.json"),
        JSON.stringify({ sessionId: "test-2", timestamp: Date.now() })
      );
      
      const system = createSystem();
      const stats = await system.getStats();
      expect(stats.episodicSessions).toBe(2);
    });

    it("should count semantic chunks correctly", async () => {
      await fs.writeFile(
        path.join(testDir, "memory", "knowledge", "chunk-1.json"),
        JSON.stringify({ id: "c1", priority: 5 })
      );
      
      const system = createSystem();
      const stats = await system.getStats();
      expect(stats.semanticChunks).toBe(1);
    });

    it("should count structured entries correctly", async () => {
      await fs.writeFile(
        path.join(testDir, "data", "memory.jsonl"),
        JSON.stringify({ id: "e1", importance: 5 }) + "\n" +
        JSON.stringify({ id: "e2", importance: 3 }) + "\n"
      );
      
      const system = createSystem();
      const stats = await system.getStats();
      expect(stats.structuredEntries).toBe(2);
    });
  });

  describe("loadContext", () => {
    it("should return empty message when no data exists", async () => {
      const system = createSystem();
      const context = await system.loadContext();
      expect(context).toContain("No relevant prior context");
    });

    it("should load episodic context", async () => {
      await fs.writeFile(
        path.join(testDir, "sessions", "session-1.json"),
        JSON.stringify({
          sessionId: "test-1",
          timestamp: Date.now(),
          agentName: "test-agent",
          messages: [
            { role: "user", content: "Hello world" },
            { role: "assistant", content: "Hi there" },
          ],
        })
      );
      
      const system = createSystem();
      const context = await system.loadContext();
      expect(context).toContain("RECENT SESSIONS");
      expect(context).toContain("test-agent");
    });

    it("should load semantic context", async () => {
      await fs.writeFile(
        path.join(testDir, "memory", "knowledge", "chunk-1.json"),
        JSON.stringify({
          id: "c1",
          priority: 8,
          tags: ["test", "important"],
          summary: "This is an important test summary",
        })
      );
      
      const system = createSystem();
      const context = await system.loadContext({ keywords: ["test"] });
      expect(context).toContain("important test summary");
    });

    it("should load structured context", async () => {
      await fs.writeFile(
        path.join(testDir, "data", "memory.jsonl"),
        JSON.stringify({
          id: "e1",
          importance: 8,
          category: "discovery",
          content: "Critical discovery made",
          tags: ["key", "finding"],
          timestamp: Date.now(),
        }) + "\n"
      );
      
      const system = createSystem();
      const context = await system.loadContext({ keywords: ["critical"] });
      expect(context).toContain("discovery");
      expect(context).toContain("Critical discovery");
    });

    it("should respect token budgets", async () => {
      for (let i = 0; i < 20; i++) {
        await fs.writeFile(
          path.join(testDir, "memory", "knowledge", `chunk-${i}.json`),
          JSON.stringify({
            id: `c${i}`,
            priority: 5,
            tags: ["test"],
            summary: `This is test summary number ${i} with enough content to consume tokens when packed together`,
          })
        );
      }
      
      const system = createSystem();
      const smallBudget = 400;
      const context = await system.loadContext({
        maxContextTokens: smallBudget,
        keywords: ["test"],
      });
      
      // Budget is bytes/4 roughly, context.length is chars
      expect(context.length).toBeLessThan(smallBudget * 4 + 200);
    });

    it("should rank by relevance (higher importance first)", async () => {
      // Both entries pass minRelevance filter (default 3)
      await fs.writeFile(
        path.join(testDir, "data", "memory.jsonl"),
        JSON.stringify({
          id: "low",
          importance: 3,
          category: "note",
          content: "Low importance note",
          tags: ["misc"],
          timestamp: Date.now(),
        }) + "\n" +
        JSON.stringify({
          id: "high",
          importance: 9,
          category: "discovery",
          content: "High importance discovery",
          tags: ["critical"],
          timestamp: Date.now(),
        }) + "\n"
      );
      
      const system = createSystem();
      const context = await system.loadContext();
      // High importance (9) should appear before low (3)
      const idxHigh = context.indexOf("High importance discovery");
      const idxLow = context.indexOf("Low importance note");
      expect(idxHigh).toBeGreaterThan(-1);
      expect(idxLow).toBeGreaterThan(-1);
      expect(idxLow).toBeGreaterThan(idxHigh);
    });
  });

  describe("keyword scoring", () => {
    it("should boost relevance for keyword matches", async () => {
      await fs.writeFile(
        path.join(testDir, "memory", "knowledge", "chunk-matched.json"),
        JSON.stringify({
          id: "matched",
          priority: 3,
          tags: ["searchme"],
          summary: "This matches the search query perfectly",
        })
      );
      
      await fs.writeFile(
        path.join(testDir, "memory", "knowledge", "chunk-unmatched.json"),
        JSON.stringify({
          id: "unmatched",
          priority: 5,
          tags: ["other"],
          summary: "This is unrelated content",
        })
      );
      
      const system = createSystem();
      const context = await system.loadContext({ keywords: ["searchme"] });
      // The matched entry should have higher relevance (3 + 3 for keyword = 6) 
      // vs unmatched (5 + 0 = 5), so it should appear first
      const idxMatched = context.indexOf("perfectly");
      const idxUnmatched = context.indexOf("unrelated");
      expect(idxMatched).toBeGreaterThan(-1);
      expect(idxUnmatched).toBeGreaterThan(-1);
      expect(idxMatched).toBeLessThan(idxUnmatched);
    });
  });

  describe("budget allocation", () => {
    it("should use custom budget if provided", () => {
      const customSystem = new KnowledgeSystem({
        sharedDir: testDir,
        dataDir: path.join(testDir, "data"),
        budget: { working: 1000, episodic: 500, semantic: 500, structured: 500 },
      });
      
      expect(customSystem).toBeDefined();
    });
  });
});
