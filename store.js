import { assertValidWorkspace } from "./model.js?v=0.3.3";

const DATABASE_NAME = "volcano-walking-skeleton";
const STORE_NAME = "workspace";

export const LOCAL_KEYS = Object.freeze({
  legacyWorkspace: "current",
  calibrationState: "calibrationState",
  settings: "settings",
  deviceMetadata: "deviceMetadata",
  localPresets: "localPresets",
  bleDiagnostics: "bleDiagnostics"
});

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB is blocked by another tab."));
  });
}

async function readValue(key) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

async function writeValue(key, value) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function readLocalValue(key, fallback = null) {
  const value = await readValue(key);
  return value === undefined ? fallback : value;
}

export async function writeLocalValue(key, value) {
  await writeValue(key, value);
}

export async function loadStoredWorkspace() {
  return readLocalValue(LOCAL_KEYS.legacyWorkspace);
}

export async function storeWorkspace(workspace) {
  assertValidWorkspace(workspace);
  await writeLocalValue(LOCAL_KEYS.legacyWorkspace, workspace);
}
