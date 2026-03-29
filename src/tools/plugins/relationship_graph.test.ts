import { describe, it, expect, beforeEach } from "vitest";
import { relationshipFindPlugin, relationshipTraversePlugin, relationshipAddPlugin, relationshipStatsPlugin } from "./relationship_graph";
import { resetRelationshipGraph } from "../../core/relationship-graph";

describe("relationship_graph tools", () => {
  beforeEach(() => {
    resetRelationshipGraph();
  });

  // Structure tests - verify the tools exist and have correct definitions

describe("relationship_add", () => {
    it("should have correct structure", () => {
      expect(relationshipAddPlugin.definition.function.name).toBe("relationship_add");
      expect(relationshipAddPlugin.definition.function.description).toContain("create a relationship");
      
      const params = relationshipAddPlugin.definition.function.parameters;
      expect(params.required).toContain("fromId");
      expect(params.required).toContain("toId");
      expect(params.required).toContain("type");
      expect(params.properties.type.enum).toContain("relates_to");
      expect(params.properties.type.enum).toContain("follows_from");
    });
  });

  describe("relationship_find", () => {
    it("should have correct structure", () => {
      expect(relationshipFindPlugin.definition.function.name).toBe("relationship_find");
      expect(relationshipFindPlugin.definition.function.description).toContain("Find memories");
      
      const params = relationshipFindPlugin.definition.function.parameters;
      expect(params.required).toContain("memoryId");
      expect(params.properties.memoryId.type).toBe("string");
    });
  });

  describe("relationship_traverse", () => {
    it("should have correct structure", () => {
      expect(relationshipTraversePlugin.definition.function.name).toBe("relationship_traverse");
      expect(relationshipTraversePlugin.definition.function.description).toContain("Traverse");
      
      const params = relationshipTraversePlugin.definition.function.parameters;
      expect(params.required).toContain("startId");
      expect(params.properties.depth.type).toBe("number");
      expect(params.properties.depth.minimum).toBe(1);
      expect(params.properties.depth.maximum).toBe(5);
    });
  });

  describe("relationship_stats", () => {
    it("should have correct structure", () => {
      expect(relationshipStatsPlugin.definition.function.name).toBe("relationship_stats");
      expect(relationshipStatsPlugin.definition.function.description).toContain("statistics");
      
      const params = relationshipStatsPlugin.definition.function.parameters;
      expect(params.required).toEqual([]);
    });
  });
});
