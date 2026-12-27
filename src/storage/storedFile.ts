/**
 * Safari's private windows can store plain data but not files. When storing files
 * fails, their contents are stored instead.
 */
interface Contents {
  type: string;
  data: ArrayBuffer;
}

export type Stored = Blob | Contents;

/** Contents have to pass through memory, which large videos would fill. */
const MAX_CONTENTS = 300_000_000;

export const asFile = (stored: Stored): Blob => (stored instanceof Blob ? stored : new Blob([stored.data], { type: stored.type }));

const contentsOf = async (file: Blob): Promise<Contents> => ({ type: file.type, data: await file.arrayBuffer() });

interface WithFiles {
  file: Blob;
  thumbnail: Blob | null;
}

/** Tries `store` with the files themselves, then with their contents. */
export async function storeFiles<T extends WithFiles>(
  records: T[],
  store: (records: (Omit<T, 'file' | 'thumbnail'> & { file: Stored; thumbnail: Stored | null })[]) => Promise<void>,
): Promise<void> {
  try {
    await store(records);
  } catch (error) {
    const isFull = error instanceof DOMException && error.name === 'QuotaExceededError';
    const total = records.reduce((sum, { file }) => sum + file.size, 0);
    if (isFull || total > MAX_CONTENTS) throw error;
    const unpacked = await Promise.all(
      records.map(async (record) => ({ ...record, file: await contentsOf(record.file), thumbnail: record.thumbnail && (await contentsOf(record.thumbnail)) })),
    );
    await store(unpacked);
  }
}
