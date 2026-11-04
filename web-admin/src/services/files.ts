import { uid } from "../utils/money";
const DB = "lingfei-business-files";
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(new Error("浏览器附件存储不可用"));
  });
}
export async function saveFile(file: Blob, id = uid("file")) {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put(file, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(new Error("文件保存失败，请检查浏览器存储空间"));
    });
    return id;
  } finally {
    db.close();
  }
}
export async function getFile(id: string): Promise<Blob | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const r = db.transaction("files").objectStore("files").get(id);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(new Error("读取原文件失败"));
    });
  } finally {
    db.close();
  }
}
export async function removeFile(id: string) {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error("清理文件失败"));
    });
  } finally {
    db.close();
  }
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function downloadStoredFile(id: string, name: string) {
  const file = await getFile(id);
  if (!file) throw new Error("当前浏览器未保存该原文件，请向原业务归档处获取");
  downloadBlob(file, name);
}
