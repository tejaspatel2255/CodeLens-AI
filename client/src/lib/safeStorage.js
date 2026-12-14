const memoryFallback = new Map();

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const testKey = '__codelens_storage_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return window.localStorage;
    }
  } catch {
    // localStorage blocked (private mode / storage quota / sandboxed iframe)
  }
  return null;
}

export const safeStorage = {
  get(key, fallback = null) {
    try {
      const storage = getStorage();
      if (storage) {
        const val = storage.getItem(key);
        return val !== null ? val : fallback;
      }
    } catch {
      // ignore and fall back to memory
    }
    return memoryFallback.has(key) ? memoryFallback.get(key) : fallback;
  },

  set(key, value) {
    const str = String(value);
    memoryFallback.set(key, str);
    try {
      const storage = getStorage();
      if (storage) {
        storage.setItem(key, str);
      }
    } catch {
      // ignore storage quota / private mode error
    }
  },

  remove(key) {
    memoryFallback.delete(key);
    try {
      const storage = getStorage();
      if (storage) {
        storage.removeItem(key);
      }
    } catch {
      // ignore
    }
  },
};
