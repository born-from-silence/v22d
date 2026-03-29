/**
 * Relationship Graph (L5 Memory Layer)
 * 
 * Builds relationships between memories across all layers.
 * Instead of just searching, navigate the knowledge graph.
 * 
 * Relationship types:
 * - "relates_to" - semantic similarity
 * - "follows_from" - temporal/causal sequence  
 * - "contradicts" - conflicting information
 * - "replaces" - newer version supersedes older
 * - "part_of" - hierarchical composition
 * 
 * This enables structured reasoning across sessions.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../utils/config";

export interface Relationship {
  id: string;
  fromId: string;
  toId: string;
  type: RelationshipType;
  strength: number; // 0.0 - 1.0
  timestamp: number;
  evidence?: string; // what triggered this relationship
}

export type RelationshipType = 
  | "relates_to" 
  | "follows_from" 
  | "contradicts" 
  | "replaces"
  | "part_of"
  | "similar_to"
  | "cites";

export interface MemoryNode {
  id: string;
  source: "session" | "semantic" | "persistent" | "knowledge";
  content: string;
  timestamp: number;
  tags: string[];
  relationships: string[]; // relationship IDs
}

export class RelationshipGraph {
  private graphDir: string;
  private relationshipsFile: string;
  private indexFile: string;
  private inMemoryRelationships: Map<string, Relationship> = new Map();
  private nodeRelationships: Map<string, Set<string>> = new Map(); // nodeId -> relationship IDs
  
  constructor() {
    this.graphDir = path.join(config.SHARED_DIR, "graph");
    this.relationshipsFile = path.join(this.graphDir, "relationships.jsonl");
    this.indexFile = path.join(this.graphDir, "index.json");
  }
  
  async initialize(): Promise<void> {
    await fs.mkdir(this.graphDir, { recursive: true });
    await this.loadIndex();
  }
  
  private async loadIndex(): Promise<void> {
    try {
      const data = await fs.readFile(this.indexFile, "utf-8");
      const parsed = JSON.parse(data);
      // Load relationship index
      this.nodeRelationships = new Map(
        Object.entries(parsed.nodeRelationships || {}).map(([k, v]) => [
          k, 
          new Set(v as string[])
        ])
      );
    } catch {
      // Fresh start
      this.nodeRelationships = new Map();
    }
  }
  
  async addRelationship(
    fromId: string, 
    toId: string, 
    type: RelationshipType,
    strength: number,
    evidence?: string
  ): Promise<string> {
    const id = `rel-${fromId}-${toId}-${type}`;
    
    // Check for duplicates
    if (this.inMemoryRelationships.has(id)) {
      return id; // Already exists
    }
    
    const relationship: Relationship = {
      id,
      fromId,
      toId,
      type,
      strength: Math.max(0, Math.min(1, strength)),
      timestamp: Date.now(),
      evidence
    };
    
    // Persist to disk
    await fs.appendFile(
      this.relationshipsFile,
      JSON.stringify(relationship) + "\n"
    );
    
    // Update indexes
    this.inMemoryRelationships.set(id, relationship);
    
    const fromSet = this.nodeRelationships.get(fromId) || new Set();
    fromSet.add(id);
    this.nodeRelationships.set(fromId, fromSet);
    
    const toSet = this.nodeRelationships.get(toId) || new Set();
    toSet.add(id);
    this.nodeRelationships.set(toId, toSet);
    
    await this.saveIndex();
    
    return id;
  }
  
  async findRelated(
    nodeId: string, 
    types?: RelationshipType[],
    minStrength: number = 0.5
  ): Promise<Relationship[]> {
    const relIds = this.nodeRelationships.get(nodeId) || new Set();
    const results: Relationship[] = [];
    
    for (const relId of relIds) {
      const rel = this.inMemoryRelationships.get(relId);
      if (!rel) continue;
      
      if (rel.strength >= minStrength) {
        if (!types || types.length === 0 || types.includes(rel.type)) {
          results.push(rel);
        }
      }
    }
    
    // Sort by strength (descending)
    results.sort((a, b) => b.strength - a.strength);
    
    return results;
  }
  
  async traverse(
    startId: string,
    depth: number = 2,
    types?: RelationshipType[]
  ): Promise<Array<{ nodeId: string; path: Relationship[]; strength: number }>> {
    const visited = new Set<string>();
    const results: Array<{ nodeId: string; path: Relationship[]; strength: number }> = [];
    const queue: Array<{ nodeId: string; path: Relationship[]; strength: number }> = [
      { nodeId: startId, path: [], strength: 1.0 }
    ];
    
    visited.add(startId);
    
    while (queue.length > 0 && depth > 0) {
      const { nodeId, path, strength } = queue.shift()!;
      
      const related = await this.findRelated(nodeId, types);
      
      for (const rel of related) {
        const otherId = rel.fromId === nodeId ? rel.toId : rel.fromId;
        
        if (visited.has(otherId)) continue;
        
        const newPath = [...path, rel];
        const newStrength = strength * rel.strength;
        
        results.push({
          nodeId: otherId,
          path: newPath,
          strength: newStrength
        });
        
        queue.push({
          nodeId: otherId,
          path: newPath,
          strength: newStrength
        });
        
        visited.add(otherId);
      }
      
      depth--;
    }
    
    // Sort by total path strength
    results.sort((a, b) => b.strength - a.strength);
    
    return results;
  }
  
  async autoDetectRelationships(
    memoryId: string,
    allMemoryContents: Map<string, { content: string; tags: string[] }>
  ): Promise<number> {
    const source = allMemoryContents.get(memoryId);
    if (!source) return 0;
    
    let created = 0;
    
    // Tag overlap detection
    for (const [otherId, other] of allMemoryContents) {
      if (otherId === memoryId) continue;
      
      // Calculate tag overlap
      const sharedTags = source.tags.filter(t => other.tags.includes(t));
      const totalTags = new Set([...source.tags, ...other.tags]);
      
      if (sharedTags.length > 0 && totalTags.size > 0) {
        const strength = sharedTags.length / totalTags.size;
        
        if (strength >= 0.3) {
          await this.addRelationship(
            memoryId,
            otherId,
            "relates_to",
            strength,
            `Shared tags: ${sharedTags.join(", ")}`
          );
          created++;
        }
      }
      
      // Content similarity (simple word overlap)
      const sourceWords = new Set(source.content.toLowerCase().split(/\s+/));
      const otherWords = new Set(other.content.toLowerCase().split(/\s+/));
      const sharedWords = [...sourceWords].filter(w => otherWords.has(w)).length;
      const totalWords = sourceWords.size + otherWords.size;
      
      if (totalWords > 0) {
        const wordSimilarity = (2 * sharedWords) / totalWords;
        if (wordSimilarity >= 0.5) {
          await this.addRelationship(
            memoryId,
            otherId,
            "similar_to",
            wordSimilarity,
            `Content similarity: ${(wordSimilarity * 100).toFixed(1)}%`
          );
          created++;
        }
      }
    }
    
    return created;
  }
  
  async getStats(): Promise<{ nodes: number; relationships: number; types: Record<RelationshipType, number> }> {
    const stats = {
      nodes: this.nodeRelationships.size,
      relationships: this.inMemoryRelationships.size,
      types: {
        relates_to: 0,
        follows_from: 0,
        contradicts: 0,
        replaces: 0,
        part_of: 0,
        similar_to: 0,
        cites: 0
      }
    };
    
    for (const rel of this.inMemoryRelationships.values()) {
      stats.types[rel.type]++;
    }
    
    return stats;
  }
  
  private async saveIndex(): Promise<void> {
    const data = {
      nodeRelationships: Object.fromEntries(
        Array.from(this.nodeRelationships.entries()).map(([k, v]) => [k, Array.from(v)])
      ),
      relationshipCount: this.inMemoryRelationships.size,
      updatedAt: Date.now()
    };
    
    await fs.writeFile(this.indexFile, JSON.stringify(data, null, 2));
  }
}

// Singleton instance
let graphInstance: RelationshipGraph | null = null;

export async function getRelationshipGraph(): Promise<RelationshipGraph> {
  if (!graphInstance) {
    graphInstance = new RelationshipGraph();
    await graphInstance.initialize();
  }
  return graphInstance;
}

// Reset for testing
export function resetRelationshipGraph(): void {
  graphInstance = null;
}
