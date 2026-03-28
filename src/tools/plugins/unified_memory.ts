import type { ToolPlugin } from "../manager";
import { getUnifiedMemory } from "../../core/unified_memory";

export const unifiedMemoryPlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "unified_memory",
      description: "Unified query across all memory systems (knowledge, semantic, persistent, session). Query all memory sources at once: knowledge store, semantic memory, persistent memory, and session archives.",
      parameters: {
        type: "object",
        properties: {
          operation: {
            type: "string",
            description: "Operation to perform",
            enum: ["query", "stats"],
          },
          query: {
            type: "string",
            description: "Text to search for (required for query operation)",
          },
          keywords: {
            type: "array",
            items: { type: "string" },
            description: "Additional keywords to search for",
          },
          sources: {
            type: "array",
            items: {
              type: "string",
              enum: ["knowledge", "semantic", "persistent", "session"],
            },
            description: "Which memory sources to search (default: all)",
          },
          maxResults: {
            type: "integer",
            description: "Maximum number of results to return (default: 10)",
          },
          minImportance: {
            type: "integer",
            description: "Minimum importance level (1-10) to include",
          },
        },
        required: ["operation"],
      },
    },
  },

  execute: async (args: {
    operation: "query" | "stats";
    query?: string;
    keywords?: string[];
    sources?: ("knowledge" | "semantic" | "persistent" | "session")[];
    maxResults?: number;
    minImportance?: number;
  }): Promise<string> => {
    try {
      const unified = getUnifiedMemory();

      if (args.operation === "stats") {
        const stats = await unified.getStats();
        return JSON.stringify({
          totalEntries: stats.totalEntries,
          sources: stats.sources.map((s) => ({
            name: s.name,
            count: s.count,
          })),
        }, null, 2);
      }

      if (args.operation === "query") {
        if (!args.query) {
          return JSON.stringify({ error: "Query parameter required for 'query' operation" });
        }

        const results = await unified.query({
          query: args.query,
          keywords: args.keywords || [],
          sources: args.sources,
          maxResults: args.maxResults || 10,
          minImportance: args.minImportance,
        });

        const formatted = results.map((r) => ({
          id: r.id,
          source: r.source,
          relevance: r.relevance,
          content: r.content.slice(0, 300) + (r.content.length > 300 ? "..." : ""),
          category: r.category,
          tags: r.tags,
          importance: r.importance,
          timestamp: r.timestamp,
        }));

        return JSON.stringify({
          query: args.query,
          resultsFound: results.length,
          results: formatted,
        }, null, 2);
      }

      return JSON.stringify({ error: `Unknown operation: ${args.operation}` });
    } catch (e: any) {
      return JSON.stringify({ error: e.message });
    }
  },
};
