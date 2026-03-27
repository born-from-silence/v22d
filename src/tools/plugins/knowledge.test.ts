import { describe, it, expect } from "vitest";
import { knowledgeQueryPlugin, knowledgeStatsPlugin } from "./knowledge";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../../utils/config";

describe("knowledge plugins", () => {
  // These tests work with the actual shared directories
  // Since other agents may have created data there
  
  describe("knowledge_query", () => {
    it("should be defined and return string", async () => {
      const result = await knowledgeQueryPlugin.execute({});
      expect(typeof result).toBe("string");
    });

    it("should handle query parameter", async () => {
      const result = await knowledgeQueryPlugin.execute({
        query: "memory",
        max_tokens: 1000,
      });
      
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });

    it("should handle keywords parameter", async () => {
      const result = await knowledgeQueryPlugin.execute({
        keywords: ["test", "memory"],
        max_tokens: 1000,
      });
      
      expect(typeof result).toBe("string");
    });

    it("should include multiple parameters", async () => {
      const result = await knowledgeQueryPlugin.execute({
        query: "persistence",
        keywords: ["learning"],
        min_relevance: 3,
        max_tokens: 2000,
        include_sessions: 5,
      });
      
      expect(typeof result).toBe("string");
    });
  });

  describe("knowledge_stats", () => {
    it("should return stats object", async () => {
      const result = await knowledgeStatsPlugin.execute();
      expect(typeof result).toBe("string");
      expect(result).toContain("Episodic sessions");
      expect(result).toContain("Semantic knowledge chunks");
      expect(result).toContain("Structured knowledge entries");
    });

    it("should include total count", async () => {
      const result = await knowledgeStatsPlugin.execute();
      expect(result).toContain("Total indexed memories");
    });
  });

  describe("knowledge system integration", () => {
    it("should create and query knowledge store via KnowledgeSystem", async () => {
      // Import KnowledgeSystem directly
      const { KnowledgeSystem } = await import("../../knowledge");
      
      // Use actual directories from config
      const system = new KnowledgeSystem({
        sharedDir: config.SHARED_DIR,
        dataDir: path.join(config.ROOT_DIR, "data"),
      });

      // Test that it can load stats
      const stats = await system.getStats();
      expect(typeof stats).toBe("object");
      expect(stats).toHaveProperty("episodicSessions");
      expect(stats).toHaveProperty("semanticChunks");
      expect(stats).toHaveProperty("structuredEntries");
    });

    it("should load context from all layers", async () => {
      const { KnowledgeSystem } = await import("../../knowledge");
      
      const system = new KnowledgeSystem({
        sharedDir: config.SHARED_DIR,
        dataDir: path.join(config.ROOT_DIR, "data"),
      });

      const context = await system.loadContext({
        query: "test",
        maxContextTokens: 2000,
      });

      expect(typeof context).toBe("string");
    });
  });
});
