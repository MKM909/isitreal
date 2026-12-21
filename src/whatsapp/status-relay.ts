import { encodeSignedDeviceIdentity, encodeWAMessage, generateMessageIDV2, generateWAMessage, jidDecode, jidEncode, USyncQuery, USyncUser, type AnyMessageContent, type BinaryNode, type WASocket } from "@whiskeysockets/baileys";

import { createStatusAckWaiter, StatusAckError } from "./status-ack";

const STATUS = "status@broadcast";

/**
 * Posts to WhatsApp Status addressed by LID, the private ids WhatsApp now uses for people.
 * Baileys 6.7 only sends Status with phone-number ids, and WhatsApp refuses to hand out
 * encryption keys for those ("bad-request"), so the post never went out.
 * Waits for WhatsApp's server acknowledgement before reporting success. Returns the message id and
 * how many viewer devices it was encrypted for.
 */
export async function postStatusByLid(socket: WASocket, content: AnyMessageContent, viewerJids: string[], options: { selfOnly?: boolean } = {}): Promise<{ id: string; devices: number; viewers: number }> {
  const me = socket.authState.creds.me;
  if (!me?.id || !me.lid) throw new Error("Not signed in with a LID yet.");
  const meLid = `${jidDecode(me.lid)!.user}@lid`;
  const myDevice = jidDecode(me.id)?.device ?? 0;

  // Phone-number viewers are turned into their LIDs; LID viewers are used as they are.
  const lids = new Set<string>([meLid]);
  const phones = viewerJids.filter((jid) => jid.endsWith("@s.whatsapp.net"));
  for (const jid of viewerJids) if (jid.endsWith("@lid")) lids.add(`${jidDecode(jid)!.user}@lid`);
  for (let index = 0; index < phones.length; index += 50) {
    const query = new USyncQuery().withContext("message").withLIDProtocol();
    for (const jid of phones.slice(index, index + 50)) query.withUser(new USyncUser().withId(jid));
    const result = await socket.executeUSyncQuery(query).catch(() => undefined);
    for (const entry of result?.list ?? []) if (typeof entry.lid === "string" && entry.lid.endsWith("@lid")) lids.add(entry.lid);
  }

  // Every device of every viewer (and Ava's own other devices) gets the key for this post.
  const deviceQuery = new USyncQuery().withContext("message").withDeviceProtocol();
  for (const jid of lids) deviceQuery.withUser(new USyncUser().withId(jid));
  const deviceResult = await socket.executeUSyncQuery(deviceQuery);
  const devices: string[] = [];
  for (const entry of deviceResult?.list ?? []) {
    const user = jidDecode(entry.id)?.user;
    const list = (entry.devices as { deviceList?: Array<{ id: number; keyIndex?: number }> } | undefined)?.deviceList ?? [];
    if (!user) continue;
    for (const { id: device, keyIndex } of list) {
      if (user === jidDecode(meLid)!.user && device === myDevice) continue;
      if (device !== 0 && !keyIndex) continue;
      devices.push(jidEncode(user, "lid", device));
    }
  }
  // A device WhatsApp won't give keys for is left out instead of failing the whole post.
  const ready: string[] = [];
  for (let index = 0; index < devices.length; index += 25) {
    const batch = devices.slice(index, index + 25);
    try {
      await socket.assertSessions(batch, false);
      ready.push(...batch);
    } catch {
      for (const jid of batch) await socket.assertSessions([jid], false).then(() => ready.push(jid), () => undefined);
    }
  }
  if (!options.selfOnly && ready.filter((jid) => jidDecode(jid)?.user !== jidDecode(meLid)!.user).length === 0) throw new Error("No viewer could be set up.");
  if (ready.length === 0) throw new Error("No device could be set up.");

  const built = await generateWAMessage(STATUS, content, { userJid: me.id, upload: socket.waUploadToServer, logger: undefined as never });
  const message = built.message!;
  const id = generateMessageIDV2(socket.user?.id);
  const { ciphertext, senderKeyDistributionMessage } = await socket.signalRepository.encryptGroupMessage({ group: STATUS, data: encodeWAMessage(message), meId: me.lid });
  const media = message.imageMessage ? { mediatype: "image" } : undefined;
  const { nodes, shouldIncludeDeviceIdentity } = await socket.createParticipantNodes(ready, {
    senderKeyDistributionMessage: { axolotlSenderKeyDistributionMessage: senderKeyDistributionMessage, groupId: STATUS },
  }, media);
  const stanza: BinaryNode = {
    tag: "message",
    // Same shape current WhatsApp clients use for Status: no addressing_mode, and photos are "media".
    attrs: { id, to: STATUS, type: media ? "media" : "text" },
    content: [
      { tag: "participants", attrs: {}, content: nodes },
      { tag: "enc", attrs: { v: "2", type: "skmsg", ...(media ?? {}) }, content: ciphertext },
      ...(shouldIncludeDeviceIdentity ? [{ tag: "device-identity", attrs: {}, content: encodeSignedDeviceIdentity(socket.authState.creds.account!, true) }] : []),
    ],
  };
  const acknowledgement = createStatusAckWaiter(socket.ws, id);
  try {
    await socket.sendNode(stanza);
    await acknowledgement.promise;
  } catch (error) {
    acknowledgement.cancel();
    if (error instanceof StatusAckError) throw error;
    throw new StatusAckError("unknown", "The Status message was sent but not confirmed by WhatsApp.");
  }
  return { id, devices: ready.length, viewers: lids.size - 1 };
}
