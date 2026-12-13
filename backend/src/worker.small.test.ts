import { expect, mock, test } from "bun:test";
import { Hono } from "hono";

import { createWorkerHandler, type WorkerAppFactory } from "./worker";

test("returns the health response and closes request resources after handling a Worker request", async () => {
  // Arrange
  const close = mock(() => Promise.resolve());
  const waitUntil = mock(() => {});
  const createRequestApp: WorkerAppFactory = () => {
    const app = new Hono();
    app.get("/health", (c) => c.json({ status: "ok" }));
    return Promise.resolve({ app, close });
  };
  const worker = createWorkerHandler({ createRequestApp });

  // Act
  const response = await worker.fetch(
    new Request("https://api.example.com/health"),
    {
      databaseUrl: "postgresql://worker.test/diary",
      jwtSecret: "test-secret",
    },
    { waitUntil },
  );

  // Assert
  expect(response.status).toBe(200);
  expect(await response.text()).toBe('{"status":"ok"}');
  expect(close).toHaveBeenCalledTimes(1);
});

test("returns the diary response while database cleanup is still pending", async () => {
  // Arrange
  const cleanup = Promise.withResolvers<void>();
  const close = mock(() => cleanup.promise);
  const waitUntil = mock(() => {});
  const createRequestApp: WorkerAppFactory = () => {
    const app = new Hono();
    app.get("/api/diaries", (c) => c.json({ diaries: [] }));
    return Promise.resolve({ app, close });
  };
  const worker = createWorkerHandler({ createRequestApp });

  // Act
  const response = await Promise.race([
    worker.fetch(
      new Request("https://api.example.com/api/diaries"),
      {
        databaseUrl: "postgresql://worker.test/diary",
        jwtSecret: "test-secret",
      },
      { waitUntil },
    ),
    Bun.sleep(100).then(() => null),
  ]);
  cleanup.resolve();

  // Assert
  expect(response?.status).toBe(200);
  expect(await response?.text()).toBe('{"diaries":[]}');
  expect(close).toHaveBeenCalledTimes(1);
  expect(waitUntil).toHaveBeenCalledTimes(1);
});
