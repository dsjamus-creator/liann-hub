// Independent of the module graph: recovery still works if an app module fails
// to download, parse or start. Reload never clears the saved session or data.
(() => {
  // Optional web fonts must not hold up scripts on an unavailable font host.
  const fonts = document.getElementById('hub-fonts')
  const useFonts = () => { fonts.media = 'all' }
  if (fonts?.sheet) useFonts()
  else fonts?.addEventListener('load', useFonts, { once: true })
  const root = document.getElementById('root')
  if (!root?.querySelector('.hub-loading')) return
  function recover() {
    const loading = root.querySelector('.hub-loading')
    if (!loading || loading.querySelector('.hub-loading-recovery')) return
    loading.setAttribute('aria-busy', 'false')
    const status = loading.querySelector('[role="status"]')
    if (status) status.textContent = 'LiANN is taking longer to open.'
    const recovery = document.createElement('div')
    recovery.className = 'hub-loading-recovery'
    const message = document.createElement('p')
    message.textContent = 'Check your internet connection, then try again. Your saved account and data will be kept.'
    const retry = document.createElement('button')
    retry.type = 'button'
    retry.textContent = 'Try again'
    retry.addEventListener('click', () => location.reload())
    recovery.append(message, retry)
    loading.append(recovery)
  }
  const timer = setTimeout(recover, 20000)
  const observer = new MutationObserver(() => {
    if (!root.querySelector('.hub-loading')) { clearTimeout(timer); observer.disconnect() }
  })
  observer.observe(root, { childList: true })
  window.addEventListener('liann-hub-startup-failed', recover)
  window.addEventListener('error', event => {
    if (event instanceof ErrorEvent || event.target?.tagName === 'SCRIPT') recover()
  }, true)
})()
