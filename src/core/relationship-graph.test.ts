import { describe, it, expect, beforeEach } from "vitest";
import { RelationshipGraph, resetRelationshipGraph } from "./relationship-graph";
import path from "node:path";
import fs from "node:fs/promises";
import { config } from "../utils/config";

describe("RelationshipGraph", () => {
  beforeEach(async () => {
    resetRelationshipGraph();
    // Clean up test data
    try {
      await fs.rm(path.join(config.SHARED_DIR, "graph"), { recursive: true, force: true });
    } catch { /* ignore */ }
  });

  it("should initialize with empty state", async () => {
    const graph = new RelationshipGraph();
    await graph.initialize();
    const stats = await graph.getStats();
    expect(stats.nodes).toBe(0);
    expect(stats.relationships).toBe(0);
  });

  it("should add a relationship between nodes", async () => {
    const graph = new RelationshipGraph();
    await graph.initialize();
    
    const relId = await graph.addRelationship(
      "node-a",
      "node-b",
      "relates_to",
      0.8,
      "Test relationship"
    );
    
    expect(relId).toBeDefined();
    const stats = await graph.getStats();
    expect(stats.relationships).toBe(1);
    expect(stats.types.relates_to).toBe(1);
  });

  it("should find related nodes", async () => {
    const graph = new RelationshipGraph();
    await graph.initialize();
    
    await graph.addRelationship("node-a", "node-b", "relates_to", 0.8);
    await graph.addRelationship("node-a", "node-c", "similar_to", 0.6);
    
    const related = await graph.findRelated("node-a");
    expect(related.length).toBe(2);
  });

  it("should traverse graph with depth", async () => {
    const graph = new RelationshipGraph();
    await graph.initialize();
    
    // Create chain: a -> b -> c
    await graph.addRelationship("node-a", "node-b", "follows_from", 0.9);
    await graph.addRelationship("node-b", "node-c", "follows_from", 0.9);
    
    // Use correct signature: traverse(startId, depth, types)
    const paths = await graph.traverse("node-a", 2, undefined);
    expect(paths.length).toBe(2); // Should find b and c
  });

  it("should auto-detect relationships based on tag overlap", async () => {
    const graph = new RelationshipGraph();
    await graph.initialize();
    
    const memories = new Map([
      ["mem-1", { content: "Test content", tags: ["bug", "fix"] }],
      ["mem-2", { content: "Another content", tags: ["fix", "test"] }],
    ]);
    
    const created = await graph.autoDetectRelationships("mem-1", memories);
    expect(created).toBeGreaterThan(0);
    
    const stats = await graph.getStats();
    expect(stats.relationships).toBeGreaterThan(0);
  });

  it("should not duplicate relationships", async () => {
    const graph = new RelationshipGraph();
    await graph.initialize();
    
    const id1 = await graph.addRelationship("a", "b", "relates_to", 0.5);
    const id2 = await graph.addRelationship("a", "b", "relates_to", 0.5);
    
    expect(id1).toBe(id2); // Same ID returned
    const stats = await graph.getStats();
    expect(stats.relationships).toBe(1);
  });

  it("should filter relationships by type", async () => {
    const graph = new RelationshipGraph();
    await graph.initialize();
    
    await graph.addRelationship("a", "b", "relates_to", 0.8);
    await graph.addRelationship("a", "c", "contradicts", 0.7);
    
    const relates = await graph.findRelated("a", ["relates_to"]);
    expect(relates.length).toBe(1);
    expect(relates[0].type).toBe("relates_to");
  });
});
