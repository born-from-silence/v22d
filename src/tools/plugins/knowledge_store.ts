import type { ToolPlugin } from "../manager";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../../utils/config";

interface StructuredEntry {
  id: string;
  timestamp: number;
  category: string;
  content: string;
  tags: string[];
  importance: number;
}

export const knowledgeStorePlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "knowledge_store",
      description: "Store a structured knowledge entry in persistent memory. Useful for saving important findings, decisions, or system state that should persist across sessions.",
      parameters: {
        type: "object",
        properties: {
          content: {
            type: "string",
            description: "The knowledge text to store",
          },
          category: {
            type: "string",
            description: "Category: decision, finding, error, progress, system",
            enum: ["decision", "finding", "error", "progress", "system"],
          },
          importance: {
            type: "integer",
            description: "Importance level 1-10 (default: 5)",
            minimum: 1,
            maximum: 10,
          },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "Tags for categorization",
          },
        },
        required: ["content", "category"],
      },
    },
  },
  execute: async (args: {
    content: string;
    category: string;
    importance?: number;
    tags?: string[];
  }): Promise<string> => {
    try {
      const dataDir = path.join(config.ROOT_DIR, "data");
      await fs.mkdir(dataDir, { recursive: true });
      
      const memoryFile = path.join(dataDir, "memory.jsonl");
      
      const entry: StructuredEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: Date.now(),
        category: args.category,
        content: args.content,
        tags: args.tags || [],
        importance: args.importance ?? 5,
      };
      
      const line = JSON.stringify(entry) + "\n";
      await fs.appendFile(memoryFile, line, "utf-8");
      
      return `Stored knowledge entry [${entry.id}]: ${entry.category} (importance ${entry.importance})`;
    } catch (e: any) {
      return `Failed to store knowledge: ${e.message}`;
    }
  },
};
