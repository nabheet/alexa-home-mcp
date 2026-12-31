#!/usr/bin/env node
import { main } from "./cli-main.ts";
import { sanitizeErrorMessage } from "./errors.ts";

main().catch((error: unknown) => {
  process.stderr.write(`${sanitizeErrorMessage(error)}\n`);
  process.exitCode = 1;
});
