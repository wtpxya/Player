/* Local image library API. Loaded before the EOS outer bridge. */
(function () {
  var DB_NAME = 'eos-local-image-library';
  var DB_STORE = 'images';

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('IndexedDB indisponible'));
      var request = window.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'locator' });
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error('Ouverture IndexedDB impossible')); };
    });
  }

  function save(locator, file) {
    // iOS Safari can reject File objects in IndexedDB. Store a plain Blob instead.
    return file.arrayBuffer().then(function (buffer) {
      var blob = new Blob([buffer], { type: file.type || 'image/jpeg' });
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(DB_STORE, 'readwrite');
          tx.objectStore(DB_STORE).put({
            locator: locator,
            blob: blob,
            name: file.name,
            type: file.type || 'image/jpeg',
            updatedAt: Date.now()
          });
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { reject(tx.error || new Error('Enregistrement impossible')); };
          tx.onabort = function () { reject(tx.error || new Error('Enregistrement annulé')); };
        }).finally(function () { db.close(); });
      });
    });
  }

  function count() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).count();
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error || new Error('Lecture impossible')); };
      }).finally(function () { db.close(); });
    });
  }

  window.EOSLocalImages = { save: save, count: count };
})();