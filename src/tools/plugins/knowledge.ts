import { ToolPlugin } from "../manager";
import { KnowledgeSystem } from "../../knowledge";

// Singleton knowledge system instance
const knowledgeSystem = new KnowledgeSystem();

export const knowledgeQueryPlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "knowledge_query",
      description: "Query the multi-layer knowledge system across all memory stores. Retrieves relevant context from prior sessions, semantic knowledge, and structured facts based on keywords or natural language queries.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Natural language query to match against knowledge (optional).",
          },
          keywords: {
            type: "array",
            items: { type: "string" },
            description: "Keywords to search for in memory (optional).",
          },
          max_tokens: {
            type: "integer",
            description: "Maximum tokens to return (default: 5000).",
            default: 5000,
          },
          include_sessions: {
            type: "integer",
            description: "Number of recent sessions to include (default: 3).",
            default: 3,
          },
          min_relevance: {
            type: "integer",
            description: "Minimum importance level 1-10 for structured entries (default: 3).",
            default: 3,
          },
        },
      },
    },
  },
  execute: async (args: {
    query?: string;
    keywords?: string[];
    max_tokens?: number;
    include_sessions?: number;
    min_relevance?: number;
  }): Promise<string> => {
    try {
      const context = await knowledgeSystem.loadContext({
        query: args.query,
        keywords: args.keywords,
        maxContextTokens: args.max_tokens ?? 5000,
        includeRecentSessions: args.include_sessions ?? 3,
        minRelevance: args.min_relevance ?? 3,
      });
      return context;
    } catch (e: any) {
      return `Failed to query knowledge system: ${e.message}`;
    }
  },
};

export const knowledgeStatsPlugin: ToolPlugin = {
  definition: {
    type: "function",
    function: {
      name: "knowledge_stats",
      description: "Get statistics about the knowledge system - counts of sessions, semantic chunks, and structured entries.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  execute: async (): Promise<string> => {
    try {
      const stats = await knowledgeSystem.getStats();
      return `Knowledge System Statistics:
- Episodic sessions (archived): ${stats.episodicSessions}
- Semantic knowledge chunks: ${stats.semanticChunks}
- Structured knowledge entries: ${stats.structuredEntries}

Total indexed memories: ${stats.episodicSessions + stats.semanticChunks + stats.structuredEntries}`;
    } catch (e: any) {
      return `Failed to get stats: ${e.message}`;
    }
  },
};
