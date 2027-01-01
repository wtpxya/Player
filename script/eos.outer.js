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
      var request = indexedDB.open(DB_NAME, 2)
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


  var localObjectLocators = Object.create(null)
  var localHashLocators = Object.create(null)
  var indexedImageCount = 0
  window.EOSCurrentImageLocator = null
  window.EOSLocalImageLookups = []

  function indexScenarioImages(json) {
    var galleries = json && json.galleries
    if (!galleries) return
    Object.keys(galleries).forEach(function (galleryId) {
      var gallery = galleries[galleryId]
      ;(gallery.images || []).forEach(function (image) {
        if (image && image.hash && image.id !== undefined) {
          var locator = 'gallery:' + galleryId + '/' + image.id
          localHashLocators[String(image.hash).toLowerCase()] = locator
          indexedImageCount++
          ;['s', 'm', 'l', 'xl'].forEach(function (size) {
            localObjectLocators['./timg/tb_' + size + '/' + image.hash + '.jpg'] = locator
          })
        }
      })
    })
  }

  var captureArmed = false
  window.EOSLocalImageCapture = {
    arm: function () { captureArmed = true; window.EOSImageCaptureDebug = { indexed: indexedImageCount, status: 'Sélection activée' } }
  }
  iframe.addEventListener('load', function () {
    try {
      var doc = iframe.contentDocument
      doc.addEventListener('pointerdown', function (event) {
        if (!captureArmed) return
        var node = event.target
        while (node && node !== doc && node.tagName !== 'IMG') node = node.parentNode
        if (!node || node.tagName !== 'IMG') return
        var src = node.currentSrc || node.src || ''
        var rawSrc = node.getAttribute('src') || ''
        var hashMatch = String(src || rawSrc).match(/([a-f0-9]{40})\.jpg(?:[?#].*)?$/i)
        var hash = hashMatch && hashMatch[1].toLowerCase()
        var locator = localObjectLocators[src] ||
          localObjectLocators[rawSrc] ||
          (hash && localHashLocators[hash])
        if (!locator) {
          window.dispatchEvent(new CustomEvent('eos-local-image-capture-failed'))
          captureArmed = false
          return
        }
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        captureArmed = false
        window.dispatchEvent(new CustomEvent('eos-local-image-selected', { detail: { locator: locator, previewUrl: src } }))
      }, true)
    } catch (e) {}
  })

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
        document.body.setAttribute('data-tease-id', String(teaseId))
        document.body.setAttribute('data-title', title || '')
        script = json
        try {
          indexScenarioImages(json)
        } catch (imageIndexError) {
          console.warn('Local image indexing skipped; continuing scenario load:', imageIndexError)
        }
        return { title: title, author: author, script: script, preview: preview }
      })
    },
    queryMedia: function (params) {
      window.dispatchEvent(new CustomEvent('eos-local-query-start', { detail: { locator: params && params.locator || '(locator absent)' } }))
      var authorId = Number(document.body.getAttribute('data-author-id'))
      var teaseId = Number(document.body.getAttribute('data-tease-id'))
      var locator = params.locator
      var size = params.size
      var type = params.type
      var wildcard = locator.indexOf('*') !== -1

      // Exact local match takes priority. If absent, retain the original Milovana lookup.
      if (!wildcard) {
        return getLocalImage(locator).then(function (localImage) {
          window.dispatchEvent(new CustomEvent('eos-local-image-lookup', { detail: { locator: locator, found: !!localImage } }))
          if (localImage) {
            var objectUrl = URL.createObjectURL(localImage.blob || new Blob([localImage.bytes], { type: localImage.type || 'application/octet-stream' }))
            localObjectLocators[objectUrl] = locator
            return { url: objectUrl, src: objectUrl, type: localImage.type, local: true }
          }
          return fetch('https://milovana.com/media/query.php' + '?url=' + encodeURIComponent(locator) + '&size=' + encodeURIComponent(size) + '&type=' + encodeURIComponent(type) + '&context=timg://' + authorId + '/' + teaseId)
            .then(function (res) { if (!res.ok) throw new Error('Milovana media lookup failed: ' + res.status); return res.json() })
            .then(function (result) { if (result && result.url) { localObjectLocators[result.url] = locator; localObjectLocators[new URL(result.url, 'https://milovana.com').href] = locator; } if (result && result.src) { localObjectLocators[result.src] = locator; localObjectLocators[new URL(result.src, 'https://milovana.com').href] = locator; } return result })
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


  // External player save import/export. Uses the same EOS storage methods as the scenario.
  window.EOSSaveManager = {
    exportData: function () {
      return Promise.resolve(rpcMethods.loadStorage()).then(function (state) {
        return {
          format: 'tease-player-save',
          version: 1,
          teaseId: Number(document.body.getAttribute('data-tease-id')),
          title: document.body.getAttribute('data-title') || document.title,
          exportedAt: new Date().toISOString(),
          state: typeof state === 'string' ? state : JSON.stringify(state)
        }
      })
    },
    importData: function (backup) {
      if (!script || !script.modules || !script.modules.storage) return Promise.reject(new Error('Le jeu ne prend pas en charge la sauvegarde.'))
      if (!backup || backup.format !== 'tease-player-save' || backup.version !== 1 || typeof backup.state !== 'string' || typeof backup.teaseId !== 'number') return Promise.reject(new Error('Fichier de sauvegarde invalide.'))
      var id = Number(document.body.getAttribute('data-tease-id'))
      if (backup.teaseId !== id) return Promise.reject(new Error('Cette sauvegarde appartient à un autre jeu.'))
      try {
        var parsed = JSON.parse(backup.state)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid')
      } catch (error) { return Promise.reject(new Error('Les données de sauvegarde sont endommagées.')) }
      return Promise.resolve(rpcMethods.loadStorage()).then(function (current) {
        var copy = { format:'tease-player-save', version:1, teaseId:id, title:document.title, exportedAt:new Date().toISOString(), state:typeof current === 'string' ? current : JSON.stringify(current) }
        try { localStorage.setItem('tease-player-pre-import-backup-' + id, JSON.stringify(copy)) } catch (error) {}
        return rpcMethods.saveStorage({ state: backup.state })
      })
    }
  }

  function bindSaveControls() {
    var exportButton = document.getElementById('exportSaveButton')
    var importButton = document.getElementById('importSaveButton')
    var input = document.getElementById('saveImportInput')
    var status = document.getElementById('saveStatus')
    if (!exportButton || !importButton || !input || !status) return
    function report(message) { status.textContent = message }
    exportButton.addEventListener('click', function () {
      report('Préparation de la sauvegarde…')
      window.EOSSaveManager.exportData().then(function (data) {
        var blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'})
        var url = URL.createObjectURL(blob)
        var link = document.createElement('a')
        link.href = url
        link.download = 'sauvegarde-' + data.teaseId + '.json'
        document.body.appendChild(link); link.click(); link.remove()
        setTimeout(function () { URL.revokeObjectURL(url) }, 1000)
        report('Export terminé. Vérifie le fichier dans Fichiers.')
      }).catch(function (error) { report(error.message || 'Erreur pendant l’export.') })
    })
    importButton.addEventListener('click', function () { input.click() })
    input.addEventListener('change', function () {
      var file = input.files && input.files[0]
      if (!file) return
      var reader = new FileReader()
      reader.onload = function () {
        try {
          var backup = JSON.parse(reader.result)
          if (!window.confirm('Importer cette sauvegarde remplacera la progression actuelle. Continuer ?')) { input.value = ''; return }
          report('Vérification et importation…')
          window.EOSSaveManager.importData(backup).then(function () {
            report('Import réussi. Recharge le jeu pour retrouver la progression.')
          }).catch(function (error) { report(error.message || 'Import impossible.') })
        } catch (error) { report('Fichier JSON illisible.') }
        input.value = ''
      }
      reader.onerror = function () { report('Impossible de lire ce fichier.'); input.value = '' }
      reader.readAsText(file)
    })
  }
  bindSaveControls()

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
