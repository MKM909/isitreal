import assert from "node:assert/strict";
import test from "node:test";

import { FileSaveTracker, RecentFileDeliveryTracker, fileSaveDisposition, isClearSavedFileRequest, isExplicitFileResend, isExplicitFileSaveRequest, needsFileClarification, shouldPauseAfterBackgroundWork, staleSaveReply } from "./file-delivery";
import { KeyedWorkQueue } from "./keyed-work-queue";

test("recognizes a clear saved-file request without confusing it with money or link requests", () => {
  assert.equal(isClearSavedFileRequest("Can you send me my UTME photo?"), true);
  assert.equal(isClearSavedFileRequest("Please pull up the saved PDF"), true);
  assert.equal(isClearSavedFileRequest("send the file over"), true);
  assert.equal(isClearSavedFileRequest("Can you show me a list of my saved files?"), false);
  assert.equal(isClearSavedFileRequest("Send the payment back to me"), false);
  assert.equal(isClearSavedFileRequest("Can you send me the link?"), false);
  assert.equal(isClearSavedFileRequest("What do you think of this photo?"), false);
});

test("a recently sent file is not sent twice unless the user explicitly asks again", () => {
  const tracker = new RecentFileDeliveryTracker<string>(30 * 60_000);
  const key = "owner|group|file";
  const now = 1_000_000;

  assert.deepEqual(tracker.begin(key, false, now), { state: "started" });
  tracker.complete(key, "sent-message", now);
  assert.deepEqual(tracker.begin(key, false, now + 5_000), { state: "recent", value: "sent-message" });
  assert.deepEqual(tracker.begin(key, true, now + 5_000), { state: "started" });
  tracker.fail(key);
  assert.deepEqual(tracker.begin(key, false, now + 6_000), { state: "recent", value: "sent-message" });
  assert.deepEqual(tracker.begin(key, false, now + 31 * 60_000), { state: "started" });
});

test("an in-flight retrieval is claimed once even when two messages ask for the same file", () => {
  const tracker = new RecentFileDeliveryTracker<string>(30 * 60_000);
  assert.deepEqual(tracker.begin("owner|group|file", false), { state: "started" });
  assert.deepEqual(tracker.begin("owner|group|file", true), { state: "pending" });
  tracker.fail("owner|group|file");
  assert.deepEqual(tracker.begin("owner|group|file", false), { state: "started" });
});

test("only clear resend wording overrides the recent-file duplicate guard", () => {
  assert.equal(isExplicitFileResend("Can you send it again?"), true);
  assert.equal(isExplicitFileResend("Please resend that photo"), true);
  assert.equal(isExplicitFileResend("What did the photo look like?"), false);
});

test("ambiguous singular file requests ask which file instead of sending several", () => {
  assert.equal(needsFileClarification("send me that photo", 2), true);
  assert.equal(needsFileClarification("send the file", 3), true);
  assert.equal(needsFileClarification("send me the photos", 2), false);
  assert.equal(needsFileClarification("send all the files", 5), false);
  assert.equal(needsFileClarification("send the photo", 2, true), false);
});

test("a detached task never clears typing over a newer message in progress", () => {
  assert.equal(shouldPauseAfterBackgroundWork(1, 0, 0), false);
  assert.equal(shouldPauseAfterBackgroundWork(0, 0, 0), true);
  assert.equal(shouldPauseAfterBackgroundWork(0, 1, 0), false);
  assert.equal(shouldPauseAfterBackgroundWork(0, 0, 1), false);
});

test("only a current explicit request can start a save, and saved files do not ask for the attachment again", () => {
  assert.equal(isExplicitFileSaveRequest("Can you store it?"), true);
  assert.equal(isExplicitFileSaveRequest("Please keep this photo for me"), true);
  assert.equal(isExplicitFileSaveRequest("hold on to that picture"), true);
  assert.equal(isExplicitFileSaveRequest("Can you see this?"), false);
  assert.equal(isExplicitFileSaveRequest("Faith, another bug"), false);
  assert.equal(fileSaveDisposition(false, true), "ignore");
  assert.equal(fileSaveDisposition(true, true), "save");
  assert.equal(fileSaveDisposition(true, false, "Micah's retaliation selfie"), "already-saved");
  assert.equal(fileSaveDisposition(true, false), "needs-file");
  assert.equal(staleSaveReply("Can you see this?", true), "I can see it. What would you like to know about the picture?");
  assert.equal(staleSaveReply("Faith, another bug", false), "Another bug? Tell me what happened.");
});

test("one attachment can only have one save upload in flight", () => {
  const tracker = new FileSaveTracker();
  assert.equal(tracker.begin("group|person|message-id"), true);
  assert.equal(tracker.begin("group|person|message-id"), false);
  tracker.complete("group|person|message-id");
  assert.equal(tracker.begin("group|person|message-id"), true);
});

test("a slow file download does not hold the conversation lane for the next message", async () => {
  const queue = new KeyedWorkQueue(10);
  const download = deferred();
  let downloadFinished = false;
  const first = queue.enqueue("group", async () => {
    // The file task is deliberately detached from the per-chat message task.
    void download.promise.finally(() => { downloadFinished = true; });
    return "file retrieval started";
  });
  const followUp = queue.enqueue("group", async () => "answered follow-up");

  assert.equal(first.accepted, true);
  assert.equal(followUp.accepted, true);
  assert.equal(await first.done, "file retrieval started");
  assert.equal(await followUp.done, "answered follow-up");
  assert.equal(downloadFinished, false);

  download.resolve();
  await download.promise;
  assert.equal(downloadFinished, true);
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((accept) => { resolve = accept; });
  return { promise, resolve };
}
