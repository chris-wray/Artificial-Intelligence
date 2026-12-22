// Posts live in IndexedDB, in this browser only.
const MAX_POSTS = 60_000;
const KEEP_RECENT = 30 * 24 * 3600e3;

let opening;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('unalgo', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('posts', { keyPath: 'id' }).createIndex('at', 'at');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opening;
}

const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

const result = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

// The same post seen again: take the fresh counts, but keep the sharper date
// ("3 hours ago" beats "2 days ago") and anything the new copy lacks.
export function merge(old, fresh) {
  if (!old) return fresh;
  const merged = { ...old };
  for (const key in fresh) if (fresh[key] !== null) merged[key] = fresh[key];
  if (old.err <= fresh.err) {
    merged.at = old.at;
    merged.err = old.err;
  }
  merged.followed = old.followed || fresh.followed;
  return merged;
}

// Which posts to drop when over the limit: the lowest scoring of the older
// ones, so long-window Top lists survive.
export function toPrune(posts, max = MAX_POSTS, now = Date.now()) {
  const excess = posts.length - max;
  if (excess <= 0) return [];
  return posts
    .filter((p) => p.at < now - KEEP_RECENT)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
    .slice(0, excess)
    .map((p) => p.id);
}

export async function savePosts(posts, now = Date.now()) {
  if (!posts.length) return;
  const db = await open();
  const tx = db.transaction('posts', 'readwrite');
  const store = tx.objectStore('posts');
  for (const p of posts) {
    const get = store.get(p.id);
    get.onsuccess = () => store.put({ ...merge(get.result, p), seen: now });
  }
  await done(tx);

  const count = await result(db.transaction('posts').objectStore('posts').count());
  if (count > MAX_POSTS * 1.05) {
    const ids = toPrune(await loadPosts(0));
    const trim = db.transaction('posts', 'readwrite');
    for (const id of ids) trim.objectStore('posts').delete(id);
    await done(trim);
  }
}

export async function loadPosts(since) {
  const db = await open();
  const index = db.transaction('posts').objectStore('posts').index('at');
  return result(index.getAll(IDBKeyRange.lowerBound(since)));
}

export async function deleteEverything() {
  const db = await open();
  const tx = db.transaction('posts', 'readwrite');
  tx.objectStore('posts').clear();
  await done(tx);
}
