import { decodeSyncdMutations, downloadExternalPatch, extractSyncdPatches, newLTHashState, proto, type BinaryNode, type WASocket } from "@whiskeysockets/baileys";

/** One change to a contact in Ava's WhatsApp address book, as WhatsApp's sync history recorded it. */
export interface ContactChange {
  jid: string;
  at: number;
  version: number;
  removed: boolean;
  action?: proto.SyncActionValue.IContactAction;
}

const COLLECTION = "critical_unblock_low";

/**
 * Reads the whole contact history (snapshot + every later edit) without touching the bot's own sync
 * state, so we can see what a contact was called before a given moment.
 */
export async function readContactHistory(socket: WASocket): Promise<{ changes: ContactChange[]; snapshotVersion: number | null; latestVersion: number }> {
  const getKey = async (id: string) => (await socket.authState.keys.get("app-state-sync-key", [id]))[id];
  const changes: ContactChange[] = [];
  const collect = (version: number, removed: boolean) => (mutation: { syncAction: proto.ISyncActionData; index: string[] }) => {
    if (mutation.index?.[0] !== "contact" || !mutation.index[1]) return;
    const value = mutation.syncAction.value;
    changes.push({
      jid: mutation.index[1],
      at: Number(value?.timestamp ?? 0),
      version,
      removed: removed || !value?.contactAction,
      action: value?.contactAction ?? undefined,
    });
  };
  // Each mutation is decoded on its own: we only want its contents, and a removal of something
  // outside this one-off state would otherwise stop the walk.
  const decodeEach = async (items: Array<proto.ISyncdMutation | proto.ISyncdRecord>, version: number) => {
    for (const item of items) {
      const removed = "operation" in item && item.operation === proto.SyncdMutation.SyncdOperation.REMOVE;
      await decodeSyncdMutations([item], newLTHashState(), getKey, collect(version, removed), false).catch(() => undefined);
    }
  };

  let version = 0;
  let snapshotVersion: number | null = null;
  for (let round = 0; round < 50; round += 1) {
    const result = await socket.query({
      tag: "iq",
      attrs: { to: "s.whatsapp.net", xmlns: "w:sync:app:state", type: "set" },
      content: [{ tag: "sync", attrs: {}, content: [{ tag: "collection", attrs: { name: COLLECTION, version: String(version), return_snapshot: String(version === 0) } }] }],
    } as BinaryNode);
    const decoded = (await extractSyncdPatches(result, {}))[COLLECTION as keyof Awaited<ReturnType<typeof extractSyncdPatches>>];
    if (!decoded) break;
    if (decoded.snapshot) {
      snapshotVersion = Number(decoded.snapshot.version?.version ?? 0);
      version = Math.max(version, snapshotVersion);
      await decodeEach(decoded.snapshot.records ?? [], snapshotVersion);
    }
    for (const patch of decoded.patches) {
      const patchVersion = Number(patch.version?.version ?? 0);
      const mutations = [...(patch.mutations ?? [])];
      if (patch.externalMutations) mutations.push(...(await downloadExternalPatch(patch.externalMutations, {})).mutations ?? []);
      await decodeEach(mutations, patchVersion);
      version = Math.max(version, patchVersion);
    }
    if (!decoded.hasMorePatches) break;
  }
  return { changes, snapshotVersion, latestVersion: version };
}

const bare = (jid: string) => jid.split("@")[0]!.split(":")[0]!;

export interface RestorePlan {
  /** Contact existed before: put its earlier entry back. */
  restore: Array<{ jid: string; action: proto.SyncActionValue.IContactAction }>;
  /** Contact only exists because Ava created it under a placeholder: take it away again. */
  remove: string[];
  /** Created by Ava under their real WhatsApp name: fine to keep. */
  keep: number;
  /** History doesn't reach back far enough to know. */
  unknown: number;
}

/**
 * For contacts Ava edited after `cutoff`, works out what each looked like just before it.
 * `isPlaceholder` tells whether a name is one Ava invented ("Is It Real user 1234").
 */
export function planContactRestore(changes: ContactChange[], touched: string[], cutoff: number, snapshotVersion: number | null, isPlaceholder: (name: string) => boolean): RestorePlan {
  const plan: RestorePlan = { restore: [], remove: [], keep: 0, unknown: 0 };
  const byUser = new Map<string, ContactChange[]>();
  for (const change of changes) {
    const list = byUser.get(bare(change.jid)) ?? [];
    list.push(change);
    byUser.set(bare(change.jid), list);
  }
  const snapshotBeforeCutoff = snapshotVersion !== null
    && changes.filter((change) => change.version === snapshotVersion).every((change) => !change.at || change.at < cutoff);
  for (const jid of touched) {
    const list = (byUser.get(bare(jid)) ?? []).sort((a, b) => a.version - b.version || a.at - b.at);
    const before = list.filter((change) => change.at > 0 && change.at < cutoff);
    const latest = list[list.length - 1];
    const previous = before[before.length - 1];
    if (previous && !previous.removed && previous.action?.fullName) {
      if (latest?.action?.fullName !== previous.action.fullName) plan.restore.push({ jid: previous.jid, action: previous.action });
      continue;
    }
    if (!snapshotBeforeCutoff && !previous) { plan.unknown += 1; continue; }
    // Nothing (or a removal) before Ava's edit: she created this contact.
    const name = latest?.action?.fullName ?? "";
    if (!latest || latest.removed) continue;
    if (!name || isPlaceholder(name)) plan.remove.push(latest.jid);
    else plan.keep += 1;
  }
  return plan;
}

/** Users (phone or LID digits) who are in the address book now, by their latest change. */
export function currentContacts(changes: ContactChange[]): Set<string> {
  const latest = new Map<string, ContactChange>();
  for (const change of changes) {
    const user = bare(change.jid);
    const seen = latest.get(user);
    if (!seen || change.version > seen.version || (change.version === seen.version && change.at >= seen.at)) latest.set(user, change);
  }
  return new Set([...latest].filter(([, change]) => !change.removed).map(([user]) => user));
}
