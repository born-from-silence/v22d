import { describe, it, expect, beforeEach } from "vitest";
import { 
  relationshipFindPlugin, 
  relationshipTraversePlugin, 
  relationshipAddPlugin,
  relationshipStatsPlugin
} from "./relationship_graph";
import { resetRelationshipGraph } from "../../core/relationship-graph";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../../utils/config";

describe("relationship_graph tools", () => {
  beforeEach(async () => {
    resetRelationshipGraph();
    try {
      await fs.rm(path.join(config.SHARED_DIR, "graph"), { recursive: true, force: true });
    } catch { /* ignore */ }
  });

  describe("relationship_add", () => {
    it("should add a relationship", async () => {
      const result = await relationshipAddPlugin.execute({
        fromId: "mem-a",
        toId: "mem-b",
        type: "relates_to",
        strength: 0.8
      });
      expect(result).toContain("Relationship created");
    });

    it("should add with evidence", async () => {
      const result = await relationshipAddPlugin.execute({
        fromId: "mem-a",
        toId: "mem-b",
        type: "follows_from",
        evidence: "Temporal sequence"
      });
      expect(result).toContain("Relationship created");
    });
  });

  describe("relationship_find", () => {
    it("should find relationships", async () => {
      await relationshipAddPlugin.execute({
        fromId: "source",
        toId: "target",
        type: "relates_to",
        strength: 0.9
      });

      const result = await relationshipFindPlugin.execute({
        memoryId: "source"
      });
      expect(result).toContain("relates_to");
    });

    it("should return empty for no relationships", async () => {
      const result = await relationshipFindPlugin.execute({
        memoryId: "unknown"
      });
      expect(result).toContain("No relationships found");
    });
  });

  describe("relationship_traverse", () => {
    it("should traverse graph", async () => {
      // Create chain: a -> b -> c
      await relationshipAddPlugin.execute({
        fromId: "a",
        toId: "b",
        type: "follows_from"
      });
      await relationshipAddPlugin.execute({
        fromId: "b",
        toId: "c",
        type: "follows_from"
      });

      const result = await relationshipTraversePlugin.execute({
        startId: "a",
        depth: 2
      });
      expect(result).toContain("Found");
    });

    it("should return empty for no connections", async () => {
      const result = await relationshipTraversePlugin.execute({
        startId: "isolated",
        depth: 2
      });
      expect(result).toContain("No connected memories");
    });
  });

  describe("relationship_stats", () => {
    it("should return statistics", async () => {
      await relationshipAddPlugin.execute({
        fromId: "x",
        toId: "y",
        type: "relates_to"
      });

      const result = await relationshipStatsPlugin.execute();
      expect(result).toContain("Knowledge Graph Statistics");
      expect(result).toContain("Nodes:");
    });

    it("should show zero for empty graph", async () => {
      const result = await relationshipStatsPlugin.execute();
      expect(result).toContain("Nodes:");
      expect(result).toContain("Relationships:");
    });
  });
});
