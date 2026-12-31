/* Local image library API. Stores image data as data URLs for iOS private browsing compatibility. */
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

  function fileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error('Lecture du fichier impossible')); };
      reader.readAsDataURL(file);
    });
  }

  function save(locator, file) {
    return fileToDataUrl(file).then(function (dataUrl) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(DB_STORE, 'readwrite');
          tx.objectStore(DB_STORE).put({
            locator: locator,
            dataUrl: dataUrl,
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