import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BookProject, FontAsset, TypographyPreset } from '../types/book';

export interface MediaAsset {
  /** Virtual path used inside Markdown, e.g. "assets/diagram-1.png" */
  path: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  uploadedAt: string;
  buffer: ArrayBuffer;
}

interface MdBookDBSchema extends DBSchema {
  projects: {
    key: string;
    value: BookProject;
    indexes: { 'by-updated': string };
  };
  media: {
    key: string;
    value: MediaAsset;
  };
  fonts: {
    key: string;
    value: FontAsset;
    indexes: { 'by-family': string };
  };
  custom_presets: {
    key: string;
    value: TypographyPreset;
  };
}

const DB_NAME = 'md-book-studio-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<MdBookDBSchema>> | null = null;

export function getDB(): Promise<IDBPDatabase<MdBookDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<MdBookDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
          projectStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('media')) {
          db.createObjectStore('media', { keyPath: 'path' });
        }
        if (!db.objectStoreNames.contains('fonts')) {
          const fontStore = db.createObjectStore('fonts', { keyPath: 'id' });
          fontStore.createIndex('by-family', 'family');
        }
        if (!db.objectStoreNames.contains('custom_presets')) {
          db.createObjectStore('custom_presets', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveProject(project: BookProject): Promise<void> {
  const db = await getDB();
  await db.put('projects', {
    ...project,
    updatedAt: new Date().toISOString(),
  });
}

export async function getProject(id: string): Promise<BookProject | undefined> {
  const db = await getDB();
  return db.get('projects', id);
}

export async function listProjects(): Promise<BookProject[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('projects', 'by-updated');
  return all.reverse();
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('projects', id);
}

export async function saveCustomPreset(preset: TypographyPreset): Promise<void> {
  const db = await getDB();
  await db.put('custom_presets', preset);
}

export async function listCustomPresets(): Promise<TypographyPreset[]> {
  const db = await getDB();
  return db.getAll('custom_presets');
}

export async function deleteCustomPreset(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('custom_presets', id);
}
