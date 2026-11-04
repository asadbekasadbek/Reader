import { t } from './i18n.js';
let opening;
function database() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('reader-local', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('voices');
      request.result.createObjectStore('pdfs');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = undefined; reject(request.error); };
  });
  return opening;
}
export async function stored(store, key) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function put(store, key, value) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error(t("Не удалось сохранить файл.")));
  });
}
export async function remove(store, key) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error(t("Не удалось удалить файл.")));
  });
}
export async function keys(store) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAllKeys();
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
}
export async function savePdf(file) {
  if (!file || !file.name.toLowerCase().endsWith('.pdf')) throw new Error(t("Выберите PDF-файл."));
  if (file.size > 150 * 1024 * 1024) throw new Error(t("Выберите PDF размером до 150 МБ."));
  const id = crypto.randomUUID();
  await put('pdfs', id, { name: file.name, blob: file, saved: Date.now() });
  return id;
}
