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


  var localObjectLocators = Object.create(null)
  window.EOSCurrentImageLocator = null

  var captureArmed = false
  var captureOverlay = document.createElement('div')
  captureOverlay.style.cssText = 'display:none;position:fixed;z-index:999999;background:transparent;touch-action:pan-y'
  document.body.appendChild(captureOverlay)
  window.EOSLocalImageCapture = {
    arm: function () {
      var rect = iframe.getBoundingClientRect()
      captureOverlay.style.left = rect.left + 'px'
      captureOverlay.style.top = rect.top + 'px'
      captureOverlay.style.width = rect.width + 'px'
      captureOverlay.style.height = rect.height + 'px'
      captureOverlay.style.display = 'block'
      captureArmed = true
    }
  }
  captureOverlay.addEventListener('click', function (event) {
    if (!captureArmed) return
    var rect = iframe.getBoundingClientRect()
    var x = event.clientX - rect.left
    var y = event.clientY - rect.top
    var node = iframe.contentDocument && iframe.contentDocument.elementFromPoint(x, y)
    while (node && node.tagName !== 'IMG' && node !== iframe.contentDocument.body) node = node.parentElement
    captureArmed = false
    captureOverlay.style.display = 'none'
    if (!node || node.tagName !== 'IMG') {
      window.dispatchEvent(new CustomEvent('eos-local-image-capture-failed'))
      return
    }
    var src = node.currentSrc || node.src
    var locator = localObjectLocators[src] || localObjectLocators[node.getAttribute('src')]
    if (!locator) {
      window.dispatchEvent(new CustomEvent('eos-local-image-capture-failed'))
      return
    }
    window.dispatchEvent(new CustomEvent('eos-local-image-selected', { detail: { locator: locator } }))
  })
