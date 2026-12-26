const DB_NAME = 'vyro-studio';
const DB_VERSION = 4;

let connection: Promise<IDBDatabase> | null = null;

export const settle = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const finished = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });

export function openDb(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion < 1) db.createObjectStore('projects', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      if (event.oldVersion < 2) db.createObjectStore('media', { keyPath: 'id' });
      if (event.oldVersion < 3) db.createObjectStore('waveforms');
      if (event.oldVersion < 4) db.createObjectStore('covers');
    };
    request.onsuccess = () => {
      // Let another tab upgrade the database instead of blocking it.
      request.result.onversionchange = () => {
        request.result.close();
        connection = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other VYRO Studio tabs, then reload.'));
  }).catch((error: unknown) => {
    connection = null;
    throw error;
  });
  return connection;
}
