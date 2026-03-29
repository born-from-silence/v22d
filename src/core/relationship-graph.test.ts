import { describe, it, expect, beforeEach } from "vitest";
import { RelationshipGraph, resetRelationshipGraph } from "./relationship-graph";

describe("RelationshipGraph", () => {
  beforeEach(() => {
    resetRelationshipGraph();
  });

  // Note: File I/O tests require writable /shared directory
  // These tests focus on class structure and logic

  it("should create instance without errors", () => {
    const graph = new RelationshipGraph();
    expect(graph).toBeDefined();
  });

  it("should have expected API methods", () => {
    const graph = new RelationshipGraph();
    expect(typeof graph.initialize).toBe("function");
    expect(typeof graph.addRelationship).toBe("function");
    expect(typeof graph.findRelated).toBe("function");
    expect(typeof graph.traverse).toBe("function");
    expect(typeof graph.getStats).toBe("function");
    expect(typeof graph.autoDetectRelationships).toBe("function");
  });
});
