import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ContentCloudRestError, ContentCloudSystemRestClient } from "../client/content-cloud-system-rest-client";

function respond(status: number, body: unknown): typeof fetch {
  return async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
}

function clientFor(fetchImpl: typeof fetch) {
  return new ContentCloudSystemRestClient({ baseUrl: "https://cloud.test", fetch: fetchImpl } as any);
}

describe("REST client errors", () => {
  it("returns the body of a 200", async () => {
    assert.deepEqual(await clientFor(respond(200, { ok: true })).get("/spaces"), { ok: true });
  });

  it("throws a typed error for Contentful's error shape", async () => {
    const body = {
      sys: { type: "Error", id: "NotFound" },
      message: "The resource could not be found.",
      details: { type: "Entry", id: "abc" },
      requestId: "req-2",
    };
    await assert.rejects(clientFor(respond(404, body)).get("/entries/abc"), (error: unknown) => {
      assert.ok(error instanceof ContentCloudRestError);
      assert.equal(error.status, 404);
      assert.equal(error.id, "NotFound");
      assert.equal(error.message, "The resource could not be found.");
      assert.deepEqual(error.details, { type: "Entry", id: "abc" });
      assert.equal(error.requestId, "req-2");
      assert.deepEqual(error.body, body);
      return true;
    });
  });

  it("throws a typed error on a POST", async () => {
    const body = { sys: { type: "Error", id: "BadRequest" }, message: "Bad input." };
    await assert.rejects(clientFor(respond(400, body)).post("/entries", {}), (error: unknown) => {
      assert.ok(error instanceof ContentCloudRestError);
      assert.equal(error.status, 400);
      assert.equal(error.id, "BadRequest");
      return true;
    });
  });

  it("keeps the raw text of a body that is not JSON", async () => {
    await assert.rejects(clientFor(respond(500, "Internal Server Error")).get("/spaces"), (error: unknown) => {
      assert.ok(error instanceof ContentCloudRestError);
      assert.equal(error.status, 500);
      assert.equal(error.message, "Internal Server Error");
      assert.equal(error.body, "Internal Server Error");
      assert.equal(error.id, undefined);
      return true;
    });
  });

  it("names the status when the body is empty", async () => {
    await assert.rejects(clientFor(respond(401, "")).get("/spaces"), (error: unknown) => {
      assert.ok(error instanceof ContentCloudRestError);
      assert.equal(error.message, "Request failed with status 401.");
      return true;
    });
  });
});
