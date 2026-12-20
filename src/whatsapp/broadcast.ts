/**
 * One-off announcements to every chat Ava has talked to. Off unless WHATSAPP_BROADCAST is set to the
 * announcement's id; each chat gets it once (progress is kept in the session store across restarts).
 */
export interface Broadcast { id: string; messages: string[] }

export const BROADCASTS: Broadcast[] = [
  {
    id: "2026-12-back",
    messages: [
      "Hey 👋 it's Ava. Quick update: the past couple of days some of my replies weren't getting through, and I wasn't seeing pictures properly. That's fixed now, so I'm back to normal.",
      [
        "Here's some of what I can do for you:",
        "• Check any message, link, alert or offer you're not sure about, even just a website name",
        "• Look at photos and screenshots and tell you what's in them, or if something looks fake or edited",
        "• Listen to voice notes",
        "• Look things up, just say \"search\" and what you want",
        "• Keep photos and files for you: say \"save this\", then ask for it anytime",
        "• Or just chat 😄",
      ].join("\n"),
    ],
  },
];

export function findBroadcast(id: string | undefined): Broadcast | undefined {
  return id ? BROADCASTS.find((broadcast) => broadcast.id === id.trim()) : undefined;
}

/** Chat ids the bot has an encryption session with, from session-store key names (DMs) and sender keys (groups). */
export function candidateChatIds(keys: string[]): string[] {
  const ids = new Set<string>();
  for (const key of keys) {
    // Session keys don't say whether the number is a phone number or a WhatsApp "lid", so try both;
    // the server only keeps ids that match a chat Ava has actually talked to.
    const session = key.match(/^session-(\d+)(?:_\d+)?\.\d+$/);
    if (session) { ids.add(`${session[1]}@s.whatsapp.net`); ids.add(`${session[1]}@lid`); }
    const group = key.match(/^sender-key-(\d+(?:-\d+)?@g\.us)--/);
    if (group) ids.add(group[1]!);
  }
  return [...ids];
}
