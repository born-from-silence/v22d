/**
 * Memory Analytics Plugin (L6 Layer)
 * 
 * Provides comprehensive analytics on the memory system:
 * - Overview: Total stats, distributions, health metrics
 * - Cluster detection: Find related knowledge groups
 * - Orphaned entries: Identify isolated memories that need linking
 * - Trends: Temporal analysis of knowledge creation
 * - Cross-layer analysis: How different memory layers interact
 */

import type { ToolPlugin } from "../manager";
import fs from "node:fs/promises";
import path from "node:path";

const KNOWLEDGE_FILE = "/shared/structured/knowledge.jsonl";
const RELATIONSHIPS_FILE = "/shared/graph/relationships.jsonl";
const SESSION_DIR = "/shared/sessions";

interface KnowledgeEntry {
  id: string;
  timestamp: number;
  category: string;
  content: string;
  tags: string[];
  importance: number;
  confidence?: number;
}

interface Relationship {
  id: string;
  fromId: string;
  toId: string;
  type: string;
  strength: number;
  timestamp: number;
  evidence?: string;
}

async function loadStructuredKnowledge(): Promise<KnowledgeEntry[]> {
  const entries: KnowledgeEntry[] = [];
  try {
    const content = await fs.readFile(KNOWLEDGE_FILE, "utf-8");
    const lines = content.split("\n").filter(Boolean);
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (entry.id && entry.content) entries.push(entry);
      } catch { /* skip invalid */ }
    }
  } catch { /* file doesn't exist */ }
  return entries;
}

async function loadRelationships(): Promise<Relationship[]> {
  const rels: Relationship[] = [];
  try {
    const content = await fs.readFile(RELATIONSHIPS_FILE, "utf-8");
    const lines = content.split("\n").filter(Boolean);
    for (const line of lines) {
      try {
        const rel = JSON.parse(line);
        if (rel.fromId && rel.toId) rels.push(rel);
      } catch { /* skip invalid */ }
    }
  } catch { /* file doesn't exist */ }
  return rels;
}

async function getSessionCount(): Promise<number> {
  try {
    const files = await fs.readdir(SESSION_DIR);
    return files.filter(f => f.endsWith(".json")).length;
  } catch { return 0; }
}

async function getOverview(entries: KnowledgeEntry[], relationships: Relationship[]): Promise<Record<string, unknown>> {
  // Category distribution
  const categories: Record<string, number> = {};
  entries.forEach(e => {
    categories[e.category] = (categories[e.category] || 0) + 1;
  });

  // Importance distribution
  const importanceDist: Record<string, number> = {};
  entries.forEach(e => {
    const bucket = Math.floor(e.importance / 2) * 2; // 0-2, 2-4, 4-6, etc.
    const key = `${bucket}-${bucket + 2}`;
    importanceDist[key] = (importanceDist[key] || 0) + 1;
  });

  // Connection analysis
  const connectionCounts: Record<string, number> = {};
  relationships.forEach(r => {
    connectionCounts[r.fromId] = (connectionCounts[r.fromId] || 0) + 1;
    connectionCounts[r.toId] = (connectionCounts[r.toId] || 0) + 1;
  });

  const mostConnected = Object.entries(connectionCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, count]) => ({ id, connections: count }));

  // Relationship type distribution
  const relTypes: Record<string, number> = {};
  relationships.forEach(r => {
    relTypes[r.type] = (relTypes[r.type] || 0) + 1;
  });

  const orphanedCount = entries.filter(e => !connectionCounts[e.id]).length;
  const avgConnections = entries.length > 0 
    ? Object.values(connectionCounts).reduce((a, b) => a + b, 0) / entries.length 
    : 0;

  return {
    totalStructuredEntries: entries.length,
    totalRelationships: relationships.length,
    averageConnectionsPerEntry: avgConnections.toFixed(2),
    orphanedEntries: orphanedCount,
    orphanPercentage: entries.length > 0 ? ((orphanedCount / entries.length) * 100).toFixed(1) : "0",
    categories,
    importanceDistribution: importanceDist,
    relationshipTypes: relTypes,
    mostConnectedEntries: mostConnected
  };
}

async function getClusters(entries: KnowledgeEntry[], relationships: Relationship[]): Promise<Record<string, unknown>> {
  // Build adjacency list
  const adjacency: Record<string, Set<string>> = {};
  relationships.forEach(r => {
    if (!adjacency[r.fromId]) adjacency[r.fromId] = new Set();
    if (!adjacency[r.toId]) adjacency[r.toId] = new Set();
    adjacency[r.fromId].add(r.toId);
    adjacency[r.toId].add(r.fromId);
  });

  // Find connected components using BFS
  const visited = new Set<string>();
  const clusters: { name: string; count: number; tags: string[]; sampleIds: string[] }[] = [];

  for (const entry of entries) {
    if (visited.has(entry.id) || !adjacency[entry.id]) continue;

    const clusterIds: string[] = [];
    const clusterTags = new Set<string>();
    const queue = [entry.id];
    visited.add(entry.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      clusterIds.push(current);
      
      const currentEntry = entries.find(e => e.id === current);
      currentEntry?.tags.forEach(t => clusterTags.add(t));

      for (const neighbor of adjacency[current] || []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    const name = Array.from(clusterTags).slice(0, 2).join("/") || `Cluster ${clusters.length + 1}`;
    clusters.push({
      name,
      count: clusterIds.length,
      tags: Array.from(clusterTags).slice(0, 5),
      sampleIds: clusterIds.slice(0, 3)
    });
  }

  clusters.sort((a, b) => b.count - a.count);

  return {
    clusterCount: clusters.length,
    largestCluster: clusters[0]?.count || 0,
    averageClusterSize: clusters.length > 0 
      ? (clusters.reduce((sum, c) => sum + c.count, 0) / clusters.length).toFixed(1)
      : "0",
    topClusters: clusters.slice(0, 5)
  };
}

async function getOrphanedRecommendations(entries: KnowledgeEntry[], relationships: Relationship[]): Promise<Record<string, unknown>> {
  const connectedIds = new Set<string>();
  relationships.forEach(r => {
    connectedIds.add(r.fromId);
    connectedIds.add(r.toId);
  });

  const orphaned = entries.filter(e => !connectedIds.has(e.id));
  const byCategory: Record<string, number> = {};
  orphaned.forEach(e => {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
  });

  // Find potential links for high-importance orphans based on tag similarity
  const highImportanceOrphans = orphaned.filter(e => e.importance >= 7);
  const linkSuggestions: Record<string, string[]> = {};

  for (const orphan of highImportanceOrphans.slice(0, 5)) {
    const orphanTags = new Set(orphan.tags);
    const matches = entries
      .filter(e => e.id !== orphan.id && connectedIds.has(e.id))
      .map(e => ({
        id: e.id,
        overlap: e.tags.filter(t => orphanTags.has(t)).length
      }))
      .filter(m => m.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap)
      .slice(0, 3);
    
    if (matches.length > 0) {
      linkSuggestions[orphan.id] = matches.map(m => m.id);
    }
  }

  return {
    totalOrphaned: orphaned.length,
    byCategory,
    highImportanceOrphans: highImportanceOrphans.length,
    linkSuggestions
  };
}

async function getHealthScore(entries: KnowledgeEntry[], relationships: Relationship[]): Promise<Record<string, unknown>> {
  // Calculate overall system health metrics
  const metrics: Record<string, number> = {};
  
  // Coverage: % of entries with tags
  const taggedCount = entries.filter(e => e.tags && e.tags.length > 0).length;
  metrics.tagCoverage = entries.length > 0 ? (taggedCount / entries.length) * 100 : 0;
  
  // Connectivity: % of entries with relationships
  const connectedIds = new Set<string>();
  relationships.forEach(r => {
    connectedIds.add(r.fromId);
    connectedIds.add(r.toId);
  });
  metrics.connectivity = entries.length > 0 ? (connectedIds.size / entries.length) * 100 : 0;
  
  // Cross-layer: entries from different sources
  const sources = new Set(entries.map(e => e.id.split("-")[0]));
  metrics.sourceDiversity = sources.size;
  
  // Overall health score (0-100)
  const healthScore = Math.round(
    (metrics.tagCoverage * 0.3) +
    (metrics.connectivity * 0.5) +
    (Math.min(metrics.sourceDiversity * 20, 100) * 0.2)
  );

  return {
    healthScore,
    metrics: {
      tagCoverage: `${metrics.tagCoverage.toFixed(1)}%`,
      connectivity: `${metrics.connectivity.toFixed(1)}%`,
      sourceDiversity: metrics.sourceDiversity
    },
    status: healthScore >= 80 ? "healthy" : healthScore >= 60 ? "moderate" : "needs_attention",
    recommendations: healthScore < 80 ? [
      healthScore < 80 && metrics.connectivity < 60 ? "Add relationships between related entries" : null,
      healthScore < 80 && metrics.tagCoverage < 80 ? "Tag entries more consistently" : null,
      healthScore < 60 ? "Consider consolidating or archiving old entries" : null
    ].filter(Boolean) : []
  };
}

export const memoryAnalyticsPlugin: ToolPlugin = {
  definition: {
    type: "function" as const,
    function: {
      name: "memory_analytics",
      description: "Analyze memory system structure: clusters, orphaned entries, connection patterns, trends, and health metrics",
      parameters: {
        type: "object",
        properties: {
          operation: {
            type: "string",
            enum: ["overview", "clusters", "orphaned", "health"],
            description: "Type of analysis to perform"
          }
        },
        required: ["operation"]
      }
    }
  },
  async execute(args: { operation: "overview" | "clusters" | "orphaned" | "health" }) {
    try {
      const [entries, relationships] = await Promise.all([
        loadStructuredKnowledge(),
        loadRelationships()
      ]);

      let result: Record<string, unknown>;

      switch (args.operation) {
        case "overview":
          result = await getOverview(entries, relationships);
          break;
        case "clusters":
          result = await getClusters(entries, relationships);
          break;
        case "orphaned":
          result = await getOrphanedRecommendations(entries, relationships);
          break;
        case "health":
          result = await getHealthScore(entries, relationships);
          break;
        default:
          return `Unknown operation: ${args.operation}`;
      }

      return JSON.stringify(result, null, 2);
    } catch (e: any) {
      return `Memory analytics failed: ${e.message}`;
    }
  }
};

export default memoryAnalyticsPlugin;
