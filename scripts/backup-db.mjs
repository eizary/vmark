#!/usr/bin/env node
/**
 * Creates a consistent snapshot of the VMark SQLite database with VACUUM INTO.
 * Usage: npm run backup [-- <directory>]
 * Environment: VW_DB_PATH, VW_BACKUP_DIR, VW_BACKUP_KEEP_DAYS
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const source = path.resolve(process.env.VW_DB_PATH ?? "data/vmark.db");
if (!fs.existsSync(source)) {
  console.error(`Database not found at ${source}. Set VW_DB_PATH to point at the live database.`);
  process.exit(1);
}

const targetDir = path.resolve(process.argv[2] ?? process.env.VW_BACKUP_DIR ?? "data/backups");
fs.mkdirSync(targetDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const target = path.join(targetDir, `vmark-${stamp}.db`);

const db = new DatabaseSync(source);
try {
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
} finally {
  db.close();
}

const keepDays = Number(process.env.VW_BACKUP_KEEP_DAYS ?? 14);
if (Number.isFinite(keepDays) && keepDays > 0) {
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  for (const entry of fs.readdirSync(targetDir)) {
    if (!/^vmark-.*\.db$/.test(entry)) {
      continue;
    }
    const fullPath = path.join(targetDir, entry);
    if (fs.statSync(fullPath).mtimeMs < cutoff) {
      fs.rmSync(fullPath, { force: true });
      console.log(`Removed expired backup ${entry}`);
    }
  }
}

console.log(`Backup written to ${target}`);
