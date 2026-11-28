import { describe, expect, it } from "vitest";
import { testDb } from "../../../test/helpers";
import { enqueue, getJob } from "./enqueue";

describe("enqueue", () => {
  it("queues a job the worker can claim", async () => {
    const db = testDb();
    const id = await enqueue(db, "echo", { hello: "world" });
    const job = await getJob(db, id);
    expect(job?.status).toBe("queued");
    expect(job?.payload).toEqual({ hello: "world" });
    expect(job?.attempts).toBe(0);
  });
});
