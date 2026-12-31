/* Milovana.com Resource File - Copyright 2006-2022 Milovana.com !modified*/
/* Local image library extension: keeps original Milovana locators and EOS RPC API. */
jQuery(function () {
  var iframe = document.getElementsByClassName('eosIframe')[0]
  var script

  // Local images are indexed by the exact Milovana locator, e.g. gallery:UUID/123.
  var DB_NAME = 'eos-local-image-library'
  var DB_STORE = 'images'
  function openImageDb() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = function () {
        var db = request.result
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'locator' })
      }
      request.onsuccess = function () { resolve(request.result) }
      request.onerror = function () { reject(request.error) }
    })
  }
  function getLocalImage(locator) {
    return openImageDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(locator)
        request.onsuccess = function () { resolve(request.result || null) }
        request.onerror = function () { reject(request.error) }
      }).finally(function () { db.close() })
    })
  }
  function saveLocalImage(locator, file) {
    return openImageDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).put({
          locator: locator, blob: file, name: file.name, type: file.type || 'image/jpeg', updatedAt: Date.now()
        })
        request.onsuccess = function () { resolve(true) }
        request.onerror = function () { reject(request.error) }
      }).finally(function () { db.close() })
    })
  }
  function countLocalImages() {
    return openImageDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).count()
        request.onsuccess = function () { resolve(request.result) }
        request.onerror = function () { reject(request.error) }
      }).finally(function () { db.close() })
    })
  }
  window.EOSLocalImages = {
    save: saveLocalImage,
    count: countLocalImages
  }

  var rpcMethods = {
    load: function (params) {
      var searchParams = new URLSearchParams(window.location.search)
      var teaseId = Number(document.body.getAttribute('data-tease-id'))
      var title = document.body.getAttribute('data-title')
      var author = document.body.getAttribute('data-author')
      var preview = document.body.getAttribute('data-preview') === 'true' || searchParams.has('preview')
      return getUploadedJson().then(function (json) {
        if (json.hasOwnProperty("oeosmeta")) {
          if (json["oeosmeta"].hasOwnProperty("typ") && json['oeosmeta']['typ'] == 'classic') {
            alert("Classic Teases are not supported")
            location.reload()
          }
          if (json["oeosmeta"].hasOwnProperty("title")) title = json['oeosmeta']['title']
          if (json["oeosmeta"].hasOwnProperty("teaseId")) teaseId = json['oeosmeta']['teaseId']
          if (json["oeosmeta"].hasOwnProperty("author")) author = json['oeosmeta']['author']
        }
        document.title = title
        script = json
        return { title: title, author: author, script: script, preview: preview }
      })
    },
    queryMedia: function (params) {
      var authorId = Number(document.body.getAttribute('data-author-id'))
      var teaseId = Number(document.body.getAttribute('data-tease-id'))
      var locator = params.locator
      var size = params.size
      var type = params.type
      var wildcard = locator.indexOf('*') !== -1

      // Exact local match takes priority. If absent, retain the original Milovana lookup.
      if (!wildcard) {
        return getLocalImage(locator).then(function (localImage) {
          if (localImage) {
            // Use a data URL rather than a Blob URL: the EOS player runs in an
            // iframe and may not be able to resolve a Blob URL created by its parent.
            if (localImage.dataUrl) {
              return { url: localImage.dataUrl, src: localImage.dataUrl, type: localImage.type || 'image/jpeg', local: true }
            }
            // Backward compatibility with earlier Blob-based library entries.
            return new Promise(function (resolve, reject) {
              var reader = new FileReader()
              reader.onload = function () { resolve({ url: reader.result, src: reader.result, type: localImage.type || 'image/jpeg', local: true }) }
              reader.onerror = function () { reject(reader.error || new Error('Lecture de l’image locale impossible')) }
              reader.readAsDataURL(localImage.blob)
            })
          }
          return fetch('https://milovana.com/media/query.php' + '?url=' + encodeURIComponent(locator) + '&size=' + encodeURIComponent(size) + '&type=' + encodeURIComponent(type) + '&context=timg://' + authorId + '/' + teaseId + '/', { cache: 'no-store' })
            .then(function (res) { if (!res.ok) throw new Error('Milovana media lookup failed: ' + res.status); return res.json() })
        })
      }
      return fetch('https://milovana.com/media/query.php' + '?url=' + encodeURIComponent(locator) + '&size=' + encodeURIComponent(size) + '&type=' + encodeURIComponent(type) + '&context=timg://' + authorId + '/' + teaseId + '&random=' + Math.random())
        .then(function (res) { if (!res.ok) throw new Error('Milovana media lookup failed: ' + res.status); return res.json() })
    },
    goToAuthor: function () { return !0 },
    loadStorage: function () {
      var teaseId = Number(document.body.getAttribute('data-tease-id'))
      if (!script) throw new Error('script has not been loaded yet')
      if (!script.modules || !script.modules.storage) throw new Error('storage module is not enabled for this script')
      return localStorage['teaseStorage_' + teaseId] || '{}'
    },
    saveStorage: function (params) {
      var teaseId = Number(document.body.getAttribute('data-tease-id'))
      if (!script) throw new Error('script has not been loaded yet')
      if (!script.modules || !script.modules.storage) throw new Error('storage module is not enabled for this script')
      localStorage['teaseStorage_' + teaseId] = params.state
      return !0
    },
    openRatingDialog: function () {
      var dialog = document.getElementById('eosRatingDialog')
      dialog.style.display = 'flex'
      var messageEl = document.querySelector('.eosRatingDialog .message')
      messageEl.innerHTML = 'Thanks for playing!<br><br><div style="font-size: 80%">You can <a style="color:white" href="#" onclick="window.location.reload()">reload</a> if you want.</div>'
      return !0
    }
  }

  window.addEventListener('message', function (event) {
    if (event.source !== iframe.contentWindow) return
    var method = event.data.method, params = event.data.params, id = event.data.id
    if (Object.keys(rpcMethods).indexOf(method) === -1) return
    Promise.resolve(rpcMethods[method](params)).then(function (result) {
      iframe.contentWindow.postMessage({ jsonrpc: '2.0', result: result, id: id }, '*')
    }).catch(function (error) {
      iframe.contentWindow.postMessage({ jsonrpc: '2.0', error: { message: error.message }, id: id }, '*')
    })
  })
  document.querySelector('.eosRatingDialog').addEventListener('click', function (e) {
    if (e.currentTarget === e.target) e.currentTarget.style.display = 'none'
  })
  document.querySelector('.eosRatingDialog .close').addEventListener('click', function () {
    document.querySelector('.eosRatingDialog').style.display = 'none'
  })
})
