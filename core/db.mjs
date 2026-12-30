// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { initSchema } from './schema.mjs';

export * from './schema.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
export const DB_PATH = path.join(DATA_DIR, 'chronocore.db');

let _db = null;

export function getDb(customPath = DB_PATH) {
  if (_db && customPath === DB_PATH) return _db;
  fs.mkdirSync(path.dirname(customPath), { recursive: true });
  const db = new DatabaseSync(customPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  if (customPath === DB_PATH) _db = db;
  return db;
}
