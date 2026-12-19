export function selectCaseCitationIds(candidateIds: string[], citableCaseNodeIds: ReadonlySet<string>): string[] {
  return [...new Set(candidateIds.filter((id) => citableCaseNodeIds.has(id)))].slice(0, 8);
}
