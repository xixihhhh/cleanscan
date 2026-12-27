import { comparePageNames } from '../engine/booklet.js';

/** Chromium returns at most one chunk per readEntries call. Read until empty. */
export async function readFolderEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.name.startsWith('.')) return [];
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject));
    return [file];
  }
  if (!entry.isDirectory) return [];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const children: FileSystemEntry[] = [];
  while (true) {
    const entries = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject));
    if (!entries.length) break;
    children.push(...entries);
  }
  const files: File[] = [];
  for (const child of children.sort((a, b) => comparePageNames(a.name, b.name))) {
    files.push(...await readFolderEntry(child));
  }
  return files;
}

export async function droppedFiles(transfer: DataTransfer): Promise<File[]> {
  // DataTransfer is readable only during the drop event. Capture all handles before awaiting.
  const fallback = Array.from(transfer.files);
  const items = Array.from(transfer.items ?? []).filter(i => i.kind === 'file')
    .map(i => ({ entry: i.webkitGetAsEntry?.(), file: i.getAsFile() }));
  if (!items.some(i => i.entry)) return fallback.sort((a, b) => comparePageNames(a.name, b.name));
  const name = (item: typeof items[number]) => item.entry?.name ?? item.file?.name ?? '';
  const files: File[] = [];
  for (const { entry, file } of items.sort((a, b) => comparePageNames(name(a), name(b)))) {
    if (entry) files.push(...await readFolderEntry(entry));
    else if (file) files.push(file);
  }
  return files;
}
