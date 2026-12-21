#!/usr/bin/env node
// Retain the entry point distributed in the original citation kits.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from './editorial.mjs';
export { prepare, review, pack, inspect } from './editorial.mjs';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();
