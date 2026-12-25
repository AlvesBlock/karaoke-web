export class MemoryStore {
  records = new Map();
  version = 0;
  async getWithMetadata(key) {
    return this.records.has(key)
      ? structuredClone(this.records.get(key))
      : null;
  }
  async setJSON(key, data, opts = {}) {
    const old = this.records.get(key);
    if (
      (opts.onlyIfNew && old) ||
      (opts.onlyIfMatch && old?.etag !== opts.onlyIfMatch)
    )
      return { modified: false };
    const etag = String(++this.version);
    this.records.set(key, { data: structuredClone(data), etag });
    return { modified: true, etag };
  }
}
