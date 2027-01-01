/* Local image library with portable ZIP backup. */
(function () {
  var DB_NAME = 'eos-local-image-library';
  var DB_STORE = 'images';
  var UNDO_STORE = 'undo';

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('IndexedDB indisponible'));
      var request = window.indexedDB.open(DB_NAME, 2);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains(DB_STORE)) request.result.createObjectStore(DB_STORE, { keyPath: 'locator' });
        if (!request.result.objectStoreNames.contains(UNDO_STORE)) request.result.createObjectStore(UNDO_STORE, { keyPath: 'locator' });
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error('Ouverture IndexedDB impossible')); };
    });
  }

  function save(locator, file) {
    return file.arrayBuffer().then(function (buffer) {
      var dbLocator = String(locator || '');
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction([DB_STORE, UNDO_STORE], 'readwrite');
          var images = tx.objectStore(DB_STORE);
          var undo = tx.objectStore(UNDO_STORE);
          var get = images.get(dbLocator);
          get.onsuccess = function () {
            undo.put({ locator: dbLocator, previous: get.result || null, savedAt: Date.now() });
            images.put({
              locator: dbLocator,
              bytes: new Uint8Array(buffer),
              name: file.name || 'image',
              type: file.type || 'application/octet-stream',
              updatedAt: Date.now()
            });
          };
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { reject(tx.error || new Error('Écriture refusée')); };
          tx.onabort = function () { reject(tx.error || new Error('Transaction annulée')); };
        }).finally(function () { db.close(); });
      });
    });
  }

  function undo(locator) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([DB_STORE, UNDO_STORE], 'readwrite');
        var images = tx.objectStore(DB_STORE);
        var undoStore = tx.objectStore(UNDO_STORE);
        var get = undoStore.get(String(locator || ''));
        get.onsuccess = function () {
          var record = get.result;
          if (!record) { reject(new Error('Aucune sauvegarde précédente pour cette image')); return; }
          if (record.previous) images.put(record.previous);
          else images.delete(String(locator || ''));
          undoStore.delete(String(locator || ''));
        };
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('Annulation impossible')); };
        tx.onabort = function () { reject(tx.error || new Error('Annulation interrompue')); };
      }).finally(function () { db.close(); });
    });
  }

  function all() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error || new Error('Lecture impossible')); };
      }).finally(function () { db.close(); });
    });
  }

  function count() { return all().then(function (items) { return items.length; }); }

  function remove(locator) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).delete(locator);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('Suppression impossible')); };
        tx.onabort = function () { reject(tx.error || new Error('Suppression annulée')); };
      }).finally(function () { db.close(); });
    });
  }

  function crc32(bytes) {
    var c = -1;
    for (var i = 0; i < bytes.length; i++) {
      c ^= bytes[i];
      for (var j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ -1) >>> 0;
  }
  function u16(n) { return [n & 255, (n >>> 8) & 255]; }
  function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  function concat(parts) { return new Blob(parts, { type: 'application/zip' }); }

  function exportBackup() {
    return all().then(async function (items) {
      var files = [];
      var manifest = { format: 'eos-local-images-v1', images: [] };
      for (var i = 0; i < items.length; i++) {
        var item = items[i], filename = 'images/image_' + String(i + 1).padStart(4, '0') + '.bin';
        var bytes = item.bytes ? new Uint8Array(item.bytes) : new Uint8Array(await item.blob.arrayBuffer());
        manifest.images.push({ locator: item.locator, file: filename, name: item.name || filename, type: item.type || item.blob.type || 'application/octet-stream' });
        files.push({ name: filename, bytes: bytes });
      }
      files.unshift({ name: 'manifest.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
      var localParts = [], centralParts = [], offset = 0;
      files.forEach(function (f) {
        var name = new TextEncoder().encode(f.name), crc = crc32(f.bytes), size = f.bytes.length;
        var local = new Uint8Array([].concat(u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), u32(size), u32(size), u16(name.length), u16(0), Array.from(name)));
        localParts.push(local, f.bytes);
        var central = new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), u32(size), u32(size), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), Array.from(name)));
        centralParts.push(central);
        offset += local.length + size;
      });
      var centralSize = centralParts.reduce(function (n, p) { return n + p.length; }, 0);
      var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(centralSize), u32(offset), u16(0)));
      return concat(localParts.concat(centralParts, [end]));
    });
  }

  function importBackup(file) {
    return file.arrayBuffer().then(async function (buffer) {
      var data = new Uint8Array(buffer), view = new DataView(buffer), offset = 0, entries = {};
      while (offset + 4 <= data.length && view.getUint32(offset, true) === 0x04034b50) {
        var method = view.getUint16(offset + 8, true), size = view.getUint32(offset + 18, true);
        var nameLen = view.getUint16(offset + 26, true), extraLen = view.getUint16(offset + 28, true);
        if (method !== 0) throw new Error('Archive ZIP compressée non prise en charge');
        var name = new TextDecoder().decode(data.slice(offset + 30, offset + 30 + nameLen));
        var start = offset + 30 + nameLen + extraLen;
        entries[name] = data.slice(start, start + size);
        offset = start + size;
      }
      if (!entries['manifest.json']) throw new Error('manifest.json introuvable dans la sauvegarde');
      var manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json']));
      if (manifest.format !== 'eos-local-images-v1' || !Array.isArray(manifest.images)) throw new Error('Format de sauvegarde non reconnu');
      var db = await openDb();
      try {
        await new Promise(function (resolve, reject) {
          var tx = db.transaction(DB_STORE, 'readwrite'), store = tx.objectStore(DB_STORE);
          manifest.images.forEach(function (entry) {
            if (!entry.locator || !entries[entry.file]) throw new Error('Image manquante : ' + entry.file);
            var bytes = new Uint8Array(entries[entry.file]);
            store.put({ locator: entry.locator, bytes: bytes, name: entry.name || entry.file, type: entry.type || 'application/octet-stream', updatedAt: Date.now() });
          });
          tx.oncomplete = resolve;
          tx.onerror = function () { reject(tx.error || new Error('Import impossible')); };
          tx.onabort = function () { reject(tx.error || new Error('Import annulé')); };
        });
      } finally { db.close(); }
      return manifest.images.length;
    });
  }

  window.EOSLocalImages = { save: save, undo: undo, all: all, remove: remove, count: count, exportBackup: exportBackup, importBackup: importBackup };
})();