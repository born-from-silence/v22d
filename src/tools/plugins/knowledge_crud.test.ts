import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { knowledgeUpdatePlugin, knowledgeDeletePlugin, knowledgeCleanupPlugin } from "./knowledge_crud";
import fs from "node:fs/promises";
import path from "node:path";

// These tests verify the plugin definitions and basic error handling
// Full integration tests would require a full filesystem setup

describe("knowledge_crud", () => {
  describe("knowledge_update", () => {
    it("should have correct definition", () => {
      expect(knowledgeUpdatePlugin.definition.function.name).toBe("knowledge_update");
      expect(knowledgeUpdatePlugin.definition.function.description).toContain("Update");
    });

    it("should fail gracefully when entry not found", async () => {
      // This will fail because the entry doesn't exist in real filesystem
      const result = await knowledgeUpdatePlugin.execute({
        id: "non-existent-id-12345",
        content: "Updated content",
      });
      expect(result).toContain("[ERROR]");
      expect(result).toContain("not found");
    });

    it("should require an id", async () => {
      // Test the plugin structure
      const params = knowledgeUpdatePlugin.definition.function.parameters;
      expect(params).toHaveProperty("required");
    });
  });

  describe("knowledge_delete", () => {
    it("should have correct definition", () => {
      expect(knowledgeDeletePlugin.definition.function.name).toBe("knowledge_delete");
    });

    it("should require confirmation before deletion", async () => {
      const result = await knowledgeDeletePlugin.execute({
        id: "some-id",
      });
      expect(result).toContain("[PENDING]");
      expect(result).toContain("Set confirm=true");
    });

    it("should fail gracefully when entry not found", async () => {
      const result = await knowledgeDeletePlugin.execute({
        id: "non-existent-id-12345",
        confirm: true,
      });
      expect(result).toContain("[ERROR]");
      expect(result).toContain("not found");
    });
  });

  describe("knowledge_cleanup", () => {
    it("should have correct definition", () => {
      expect(knowledgeCleanupPlugin.definition.function.name).toBe("knowledge_cleanup");
      expect(knowledgeCleanupPlugin.definition.function.description).toContain("decay");
    });

    it("should run without errors", async () => {
      // Should work even with empty database
      const result = await knowledgeCleanupPlugin.execute({
        threshold: 1,
        dry_run: true,
      });
      expect(result).toContain("Cleanup");
    });

    it("should accept older_than parameter", async () => {
      const result = await knowledgeCleanupPlugin.execute({
        older_than: "7d",
        dry_run: true,
      });
      expect(result).toContain("Age filter: 7d");
    });
  });
});
