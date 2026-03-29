import { describe, it, expect, beforeEach } from "vitest";
import { relationshipFindPlugin, relationshipTraversePlugin, relationshipAddPlugin, relationshipStatsPlugin } from "./relationship_graph";
import { resetRelationshipGraph } from "../../core/relationship-graph";

describe("relationship_graph tools", () => {
  beforeEach(() => {
    resetRelationshipGraph();
  });

  describe("relationship_add", () => {
    it("should exist", () => {
      expect(relationshipAddPlugin).toBeDefined();
      expect(relationshipAddPlugin.definition.function.name).toBe("relationship_add");
    });
  });

  describe("relationship_find", () => {
    it("should exist", () => {
      expect(relationshipFindPlugin).toBeDefined();
      expect(relationshipFindPlugin.definition.function.name).toBe("relationship_find");
    });
  });

  describe("relationship_traverse", () => {
    it("should exist", () => {
      expect(relationshipTraversePlugin).toBeDefined();
      expect(relationshipTraversePlugin.definition.function.name).toBe("relationship_traverse");
    });
  });

  describe("relationship_stats", () => {
    it("should exist", () => {
      expect(relationshipStatsPlugin).toBeDefined();
      expect(relationshipStatsPlugin.definition.function.name).toBe("relationship_stats");
    });
  });
});
