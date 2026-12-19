export type MemoryScopeType = "user" | "family" | "group" | "community";

export interface MemoryScope {
  type: MemoryScopeType;
  id: string;
}

export type MemoryNodeType =
  | "case"
  | "submission"
  | "claim"
  | "organization"
  | "person_or_entity"
  | "domain"
  | "url"
  | "source"
  | "evidence"
  | "finding"
  | "reported_action"
  | "conversation"
  | "preference";

export interface MemoryNode {
  id: string;
  type: MemoryNodeType;
  label: string;
  scope: MemoryScope;
  createdAt: string;
  properties: Record<string, unknown>;
}

export interface MemoryEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  relation: string;
  scope: MemoryScope;
  sourceEvidenceId?: string;
  confidence?: number;
  createdAt: string;
}

export interface RetrievedMemory {
  id: string;
  scopeId: string;
  caseId: string | null;
  type: MemoryNodeType;
  label: string;
  content: string;
  properties: Record<string, unknown>;
  relevance: number;
  createdAt: string;
  graphDepth: 0 | 1;
}
