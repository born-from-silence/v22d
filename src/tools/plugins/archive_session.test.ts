import { test, expect } from "vitest";
import { archiveSessionPlugin } from "./archive_session";

test("archiveSessionPlugin has correct name", () => {
  expect(archiveSessionPlugin.definition.function.name).toBe("archive_session");
});

test("archiveSessionPlugin has description", () => {
  expect(archiveSessionPlugin.definition.function.description).toContain("archive");
});

test("archiveSessionPlugin has summary parameter", () => {
  const params = archiveSessionPlugin.definition.function.parameters;
  expect(params.properties).toHaveProperty("summary");
});
