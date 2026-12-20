import assert from "node:assert/strict";
import test from "node:test";

import { CloudinaryFileStore } from "./cloudinary-files";

test("creates a short signed upload ticket for one private Cloudinary asset", () => {
  const store = new CloudinaryFileStore({ cloudName: "demo", apiKey: "key", apiSecret: "secret", now: () => 1_700_000_000_000 });
  const ticket = store.signedUpload("isitreal-files/user/file.pdf", "application/pdf");

  assert.equal(ticket.uploadUrl, "https://api.cloudinary.com/v1_1/demo/raw/upload");
  assert.equal(ticket.resourceType, "raw");
  assert.equal(ticket.fields.public_id, "isitreal-files/user/file.pdf");
  assert.equal(ticket.fields.type, "authenticated");
  assert.equal(ticket.fields.api_key, "key");
  assert.equal(ticket.fields.overwrite, "false");
  assert.equal(ticket.fields.timestamp, "1700000000");
  assert.equal(ticket.fields.signature, store.sign({
    overwrite: "false", public_id: "isitreal-files/user/file.pdf", timestamp: "1700000000", type: "authenticated", unique_filename: "false",
  }));
});
