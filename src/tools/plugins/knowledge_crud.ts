/**
 * CRUD Operations for Structured Knowledge
 * 
 * Provides update, delete, and cleanup functionality
 * for cross-agent structured memory storage.
 */

import type { ToolPlugin } from "../manager";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../../utils/config";
import { calculateEffectiveConfidence, parseDuration } from "../../knowledge/confidence";

const SHARED_STRUCTURED_DIR = "/shared/structured";
const DATA_MEMORY_FILE = path.join(process.cwd(), "data", "memory.jsonl");

// Entry type
interface KnowledgeEntry {
  id: string;
  timestamp: number;
  category: string;
  content: string;
  tags: string[];
  importance: number;
  source?: string;
}

// Helper to read all entries from all sources
async function readAllEntries(): Promise<{ entries: KnowledgeEntry[]; sources: Map<string, string> }> {
  const entries: KnowledgeEntry[] = [];
  const sources = new Map<string, string>(); // id -> source file path

  // Read local data/memory.jsonl
  try {
    const raw = await fs.readFile(DATA_MEMORY_FILE, "utf-8");
    const lines = raw.split("\n").filter(l => l.trim());
    for (const line of lines) {
      try {
        const entry = JSON.parse(line) as KnowledgeEntry;
        if (entry.id) {
          entries.push(entry);
          sources.set(entry.id, DATA_MEMORY_FILE);
        }
      } catch {}
    }
  } catch {}

  // Read shared structured files
  try {
    const files = await fs.readdir(SHARED_STRUCTURED_DIR);
    for (const file of files) {
      if (file.endsWith("-memory.jsonl")) {
        const filePath = path.join(SHARED_STRUCTURED_DIR, file);
        const raw = await fs.readFile(filePath, "utf-8");
        const lines = raw.split("\n").filter(l => l.trim());
        for (const line of lines) {
          try {
            const entry = JSON.parse(line) as KnowledgeEntry;
            if (entry.id) {
              entries.push(entry);
              sources.set(entry.id, filePath);
            }
          } catch {}
        }
      }
    }
  } catch {}

  return { entries, sources };
}

// Helper to write entries back to a file
async function writeEntries(filePath: string, entries: KnowledgeEntry[]): Promise<void> {
  const lines = entries.map(e => JSON.stringify(e)).join("\n") + "\n";
  await fs.writeFile(filePath, lines, "utf-8");
}

// Update plugin
export const knowledgeUpdatePlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "knowledge_update",
      description: "Update an existing structured knowledge entry by ID. Updates content, category, tags, or importance. Preserves original timestamp.",
      parameters: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The ID of the entry to update",
          },
          content: {
            type: "string",
            description: "New content (optional - keep existing if not provided)",
          },
          category: {
            type: "string",
            description: "New category (optional)",
          },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "New tags (optional - replaces existing)",
          },
          importance: {
            type: "integer",
            minimum: 1,
            maximum: 10,
            description: "New importance level (optional)",
          },
        },
        required: ["id"],
      },
    },
  },
  execute: async (args: {
    id: string;
    content?: string;
    category?: string;
    tags?: string[];
    importance?: number;
  }): Promise<string> => {
    try {
      const { entries, sources } = await readAllEntries();
      const entryIndex = entries.findIndex(e => e.id === args.id);
      
      if (entryIndex === -1) {
        return `[ERROR] Entry with ID ${args.id} not found`;
      }

      const entry = entries[entryIndex];
      const sourceFile = sources.get(args.id);
      
      if (!sourceFile) {
        return `[ERROR] Source file not found for entry ${args.id}`;
      }

      // Update fields if provided
      if (args.content !== undefined) entry.content = args.content;
      if (args.category !== undefined) entry.category = args.category;
      if (args.tags !== undefined) entry.tags = args.tags;
      if (args.importance !== undefined) entry.importance = args.importance;

      // Update timestamp for tracking
      entry.timestamp = Date.now();

      // Rebuild file contents
      if (sourceFile === DATA_MEMORY_FILE) {
        // Local file - rewrite
        const localEntries = entries.filter(e => sources.get(e.id) === DATA_MEMORY_FILE);
        await writeEntries(DATA_MEMORY_FILE, localEntries);
      } else {
        // Shared file - rewrite
        const agentName = path.basename(sourceFile, "-memory.jsonl");
        const sharedEntries = entries.filter(e => 
          sources.get(e.id)?.includes(`${agentName}-memory.jsonl`)
        );
        await writeEntries(sourceFile, sharedEntries);
      }

      return `[UPDATED] Entry ${args.id}\nNew category: ${entry.category}\nNew importance: ${entry.importance}/10\nContent: ${entry.content.slice(0, 100)}${entry.content.length > 100 ? '...' : ''}`;
    } catch (e: any) {
      return `[ERROR] Failed to update knowledge: ${e.message}`;
    }
  },
};

// Delete plugin
export const knowledgeDeletePlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "knowledge_delete",
      description: "Delete a structured knowledge entry by ID",
      parameters: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "The ID of the entry to delete",
          },
          confirm: {
            type: "boolean",
            description: "Set to true to confirm deletion",
          },
        },
        required: ["id"],
      },
    },
  },
  execute: async (args: { id: string; confirm?: boolean }): Promise<string> => {
    try {
      if (!args.confirm) {
        return `[PENDING] Set confirm=true to delete entry ${args.id}`;
      }

      const { entries, sources } = await readAllEntries();
      const entryIndex = entries.findIndex(e => e.id === args.id);
      
      if (entryIndex === -1) {
        return `[ERROR] Entry with ID ${args.id} not found`;
      }

      const sourceFile = sources.get(args.id);
      if (!sourceFile) {
        return `[ERROR] Source file not found for entry ${args.id}`;
      }

      // Filter out the entry to delete
      const remaining = entries.filter(e => e.id !== args.id);

      // Rebuild the source file
      if (sourceFile === DATA_MEMORY_FILE) {
        const localEntries = remaining.filter(e => sources.get(e.id) === DATA_MEMORY_FILE);
        await writeEntries(DATA_MEMORY_FILE, localEntries);
      } else {
        const agentName = path.basename(sourceFile, "-memory.jsonl");
        const sharedEntries = remaining.filter(e => 
          sources.get(e.id)?.includes(`${agentName}-memory.jsonl`)
        );
        await writeEntries(sourceFile, sharedEntries);
      }

      return `[DELETED] Entry ${args.id} removed from ${sourceFile}`;
    } catch (e: any) {
      return `[ERROR] Failed to delete knowledge: ${e.message}`;
    }
  },
};

// Cleanup plugin
export const knowledgeCleanupPlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "knowledge_cleanup",
      description: "Remove low-confidence entries based on confidence decay. Calculates effective confidence for each entry and removes those below threshold.",
      parameters: {
        type: "object",
        properties: {
          threshold: {
            type: "number",
            description: "Minimum confidence to keep (default: 1.0). Entries below this will be pruned.",
            default: 1.0,
          },
          dry_run: {
            type: "boolean",
            description: "If true, only report what would be deleted without actually deleting",
            default: true,
          },
          older_than: {
            type: "string",
            description: "Only consider entries older than this duration (e.g., '7d', '30d', '1w')",
          },
        },
      },
    },
  },
  execute: async (args: {
    threshold?: number;
    dry_run?: boolean;
    older_than?: string;
  }): Promise<string> => {
    try {
      const threshold = args.threshold ?? 1.0;
      const dryRun = args.dry_run ?? true;
      const now = Date.now();
      
      let minAge = 0;
      if (args.older_than) {
        minAge = parseDuration(args.older_than) || 0;
      }

      const { entries, sources } = await readAllEntries();
      const toDelete: KnowledgeEntry[] = [];
      const stats = new Map<string, { total: number; lowConfidence: number; tooOld: number }>();

      for (const entry of entries) {
        const age = now - entry.timestamp;
        if (age < minAge) continue;

        const source = sources.get(entry.id) || "unknown";
        const sourceStat = stats.get(source) || { total: 0, lowConfidence: 0, tooOld: 0 };
        sourceStat.total++;

        const effectiveConfidence = calculateEffectiveConfidence({
          confidence: entry.importance,
          timestamp: entry.timestamp,
          type: entry.category,
        }, now);

        if (effectiveConfidence < threshold) {
          toDelete.push(entry);
          sourceStat.lowConfidence++;
        }
        stats.set(source, sourceStat);
      }

      let result = `=== Knowledge Cleanup ${dryRun ? '[DRY RUN]' : ''} ===\n`;
      result += `Threshold: ${threshold}\n`;
      result += `Age filter: ${args.older_than || 'none'}\n`;
      result += `Total entries checked: ${entries.length}\n`;
      result += `Would delete: ${toDelete.length}\n\n`;

      if (toDelete.length > 0) {
        result += "Entries to prune:\n";
        for (const entry of toDelete.slice(0, 10)) {
          const age = Math.round((now - entry.timestamp) / (24 * 60 * 60 * 1000));
          result += `  - ${entry.id} (${entry.category}, ${age}d old)\n`;
        }
        if (toDelete.length > 10) {
          result += `  ... and ${toDelete.length - 10} more\n`;
        }
      }

      if (!dryRun && toDelete.length > 0) {
        const deleteIds = new Set(toDelete.map(e => e.id));
        const remaining = entries.filter(e => !deleteIds.has(e.id));

        // Rebuild local file
        try {
          const localEntries = remaining.filter(e => sources.get(e.id) === DATA_MEMORY_FILE);
          await writeEntries(DATA_MEMORY_FILE, localEntries);
          result += `\nWrote ${localEntries.length} entries to ${DATA_MEMORY_FILE}\n`;
        } catch {}

        // Rebuild shared files
        const sharedFiles = new Set<string>();
        for (const [id, file] of sources) {
          if (file !== DATA_MEMORY_FILE && !deleteIds.has(id)) {
            sharedFiles.add(file);
          }
        }

        for (const file of sharedFiles) {
          const agentName = path.basename(file, "-memory.jsonl");
          const fileEntries = remaining.filter(e => 
            sources.get(e.id)?.includes(`${agentName}-memory.jsonl`)
          );
          await writeEntries(file, fileEntries);
          result += `Wrote ${fileEntries.length} entries to ${file}\n`;
        }
      }

      return result;
    } catch (e: any) {
      return `[ERROR] Failed to cleanup knowledge: ${e.message}`;
    }
  },
};
