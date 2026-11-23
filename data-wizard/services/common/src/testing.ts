import express from "express";
import { withServer } from "./index";

/** Test helper: run fn with the URL of a fake Trino coordinator reporting the given state. */
export function withFakeTrino(starting: boolean, fn: (url: string) => Promise<void>): Promise<void> {
  const app = express();
  app.get("/v1/info", (_req, res) => {
    res.json({ starting });
  });
  return withServer(app, fn);
}

/** A URL that refuses connections (port 9 is the discard port and is not listening locally). */
export const UNREACHABLE_URL = "http://127.0.0.1:9";
