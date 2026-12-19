import assert from "node:assert/strict";
import test from "node:test";

import { CloudinaryScreenshotStore } from "./cloudinary-screenshots";

const publicId = "isitreal/00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000001";

test("uploads screenshots as authenticated Cloudinary assets", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const store = new CloudinaryScreenshotStore({
    cloudName: "test-cloud",
    apiKey: "test-key",
    apiSecret: "test-secret",
    fetchImpl: async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({ public_id: publicId, bytes: 13, type: "authenticated" });
    },
  });

  const uploaded = await store.upload(new Uint8Array([1, 2, 3]), "image/png", publicId);
  const form = requestInit?.body as FormData;
  assert.equal(requestUrl, "https://api.cloudinary.com/v1_1/test-cloud/image/upload");
  assert.equal(requestInit?.method, "POST");
  assert.match(new Headers(requestInit?.headers).get("authorization") ?? "", /^Basic /);
  assert.equal(form.get("type"), "authenticated");
  assert.equal(form.get("public_id"), publicId);
  assert.equal(uploaded.publicId, publicId);
});

test("deletes only an authenticated asset and reports API failures", async () => {
  let requestUrl = "";
  let form: FormData | undefined;
  const store = new CloudinaryScreenshotStore({
    cloudName: "test-cloud",
    apiKey: "test-key",
    apiSecret: "test-secret",
    fetchImpl: async (input, init) => {
      requestUrl = String(input);
      form = init?.body as FormData;
      return Response.json({ result: "ok" });
    },
  });

  await store.delete(publicId);
  assert.equal(requestUrl, "https://api.cloudinary.com/v1_1/test-cloud/image/destroy");
  assert.equal(form?.get("public_id"), publicId);
  assert.equal(form?.get("type"), "authenticated");
});
