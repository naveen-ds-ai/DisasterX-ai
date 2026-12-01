import { describe, expect, it } from "vitest";
import { parseRedisConnection } from "@/lib/jobs/queue";

describe("analysis queue connection", () => {
  it("parses authenticated TLS Redis URLs", () => {
    expect(parseRedisConnection("rediss://worker:p%40ss@redis.example:6380/2")).toMatchObject({
      host: "redis.example",
      port: 6380,
      username: "worker",
      password: "p@ss",
      db: 2,
      maxRetriesPerRequest: null,
      tls: {},
    });
  });

  it("rejects unsupported Redis URL schemes", () => {
    expect(() => parseRedisConnection("https://redis.example")).toThrow(
      "REDIS_URL must use redis:// or rediss://."
    );
  });
});
