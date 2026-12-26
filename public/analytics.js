// Google Analytics (the MeeBG stream in the MeeBuilds Firebase project). Page views only: no photo or file is ever part of an event.
// The script is loaded with crossorigin so it is allowed under the editor's COEP header (googletagmanager.com sends access-control-allow-origin: *).
// Skipped on localhost and when the browser sends Do Not Track.
(function () {
  var ID = 'G-EHF6Y3CWCE'
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || navigator.doNotTrack === '1') return
  window.dataLayer = window.dataLayer || []
  window.gtag = function () { window.dataLayer.push(arguments) }
  window.gtag('js', new Date()); window.gtag('config', ID)
  var s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous'
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID; document.head.appendChild(s)
})()
