import { test, expect } from "vitest";
import { archiveSessionPlugin } from "./archive_session";

test("archiveSessionPlugin exists with correct structure", () => {
  expect(archiveSessionPlugin).toBeDefined();
  expect(archiveSessionPlugin.definition).toBeDefined();
  expect(typeof archiveSessionPlugin.execute).toBe("function");
});

test("archiveSessionPlugin has correct name", () => {
  const def = archiveSessionPlugin.definition as any;
  expect(def.function?.name || def.name).toBe("archive_session");
});

test("archiveSessionPlugin has description", () => {
  const def = archiveSessionPlugin.definition as any;
  expect(def.function?.description || def.description).toContain("archive");
});
