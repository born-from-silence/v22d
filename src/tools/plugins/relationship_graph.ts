import type { ToolPlugin } from "../manager";
import { getRelationshipGraph, type RelationshipType } from "../../core/relationship-graph";

// Tool to find related memories
export const relationshipFindPlugin: ToolPlugin = {
  definition: {
    type: "function" as const,
    function: {
      name: "relationship_find",
      description:
        "Find memories related to a specific memory entry. Uses the knowledge graph to discover connections.",
      parameters: {
        type: "object",
        properties: {
          memoryId: {
            type: "string",
            description: "The ID of the memory to find relationships for"
          },
          types: {
            type: "array",
            items: {
              type: "string",
              enum: ["relates_to", "follows_from", "contradicts", "replaces", "part_of", "similar_to", "cites"]
            },
            description: "Filter by relationship types (optional)"
          },
          minStrength: {
            type: "number",
            minimum: 0,
            maximum: 1,
            description: "Minimum relationship strength (0.0-1.0, default: 0.5)"
          }
        },
        required: ["memoryId"]
      }
    }
  },
  async execute(args: { memoryId: string; types?: RelationshipType[]; minStrength?: number }) {
    const graph = await getRelationshipGraph();
    const relationships = await graph.findRelated(
      args.memoryId,
      args.types,
      args.minStrength ?? 0.5
    );
    
    if (relationships.length === 0) {
      return `No relationships found for memory ${args.memoryId}`;
    }
    
    const lines = [
      `Found ${relationships.length} relationship(s) for ${args.memoryId}:`,
      ...relationships.map(r => 
        `  - ${r.type}: ${r.fromId} -> ${r.toId} (strength: ${r.strength.toFixed(2)})` +
        (r.evidence ? ` [${r.evidence}]` : "")
      )
    ];
    
    return lines.join("\n");
  }
};

// Tool to traverse the graph
export const relationshipTraversePlugin: ToolPlugin = {
  definition: {
    type: "function" as const,
    function: {
      name: "relationship_traverse",
      description:
        "Traverse the knowledge graph from a starting memory, following relationships to discover connected memories.",
      parameters: {
        type: "object",
        properties: {
          startId: {
            type: "string",
            description: "The ID to start traversal from"
          },
          depth: {
            type: "number",
            minimum: 1,
            maximum: 5,
            description: "How many relationship hops to follow (default: 2)"
          },
          types: {
            type: "array",
            items: {
              type: "string",
              enum: ["relates_to", "follows_from", "contradicts", "replaces", "part_of", "similar_to", "cites"]
            },
            description: "Filter by relationship types (optional)"
          }
        },
        required: ["startId"]
      }
    }
  },
  async execute(args: { startId: string; depth?: number; types?: RelationshipType[] }) {
    const graph = await getRelationshipGraph();
    const paths = await graph.traverse(
      args.startId,
      args.depth ?? 2,
      args.types
    );
    
    if (paths.length === 0) {
      return `No connected memories found from ${args.startId}`;
    }
    
    const lines = [
      `Found ${paths.length} connected memory path(s) from ${args.startId}:`,
      ...paths.map(p => {
        const pathStr = p.path.length > 0 
          ? p.path.map(r => r.type).join(" -> ")
          : "direct";
        return `  - ${p.nodeId} (strength: ${p.strength.toFixed(2)}, path: ${pathStr})`;
      })
    ];
    
    return lines.join("\n");
  }
};

// Tool to add a relationship
export const relationshipAddPlugin: ToolPlugin = {
  definition: {
    type: "function" as const,
    function: {
      name: "relationship_add",
      description:
        "Manually create a relationship between two memories in the knowledge graph.",
      parameters: {
        type: "object",
        properties: {
          fromId: {
            type: "string",
            description: "Source memory ID"
          },
          toId: {
            type: "string",
            description: "Target memory ID"
          },
          type: {
            type: "string",
            enum: ["relates_to", "follows_from", "contradicts", "replaces", "part_of", "similar_to", "cites"],
            description: "Relationship type"
          },
          strength: {
            type: "number",
            minimum: 0,
            maximum: 1,
            description: "Relationship strength 0.0-1.0 (default: 0.7)"
          },
          evidence: {
            type: "string",
            description: "Optional evidence or reason for this relationship"
          }
        },
        required: ["fromId", "toId", "type"]
      }
    }
  },
  async execute(args: { 
    fromId: string; 
    toId: string; 
    type: RelationshipType; 
    strength?: number;
    evidence?: string;
  }) {
    const graph = await getRelationshipGraph();
    const relId = await graph.addRelationship(
      args.fromId,
      args.toId,
      args.type,
      args.strength ?? 0.7,
      args.evidence
    );
    
    return `Relationship created: ${relId}`;
  }
};

// Tool to get graph stats
export const relationshipStatsPlugin: ToolPlugin = {
  definition: {
    type: "function" as const,
    function: {
      name: "relationship_stats",
      description:
        "Get statistics about the knowledge graph - number of nodes, relationships, and types.",
      parameters: {
        type: "object",
        properties: {},
        required: []
      }
    }
  },
  async execute(args: {}) {
    const graph = await getRelationshipGraph();
    const stats = await graph.getStats();
    
    return [
      "Knowledge Graph Statistics:",
      `  Nodes: ${stats.nodes}`,
      `  Relationships: ${stats.relationships}`,
      "  By type:",
      ...Object.entries(stats.types)
        .filter(([, count]) => count > 0)
        .map(([type, count]) => `    ${type}: ${count}`)
    ].join("\n");
  }
};
