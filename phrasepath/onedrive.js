/** The backend owns Microsoft credentials; this UI only receives selected file bytes. */
export function mountOneDrive({ request, account, api, getEmail, importFiles, mimeFor, document = globalThis.document, window = globalThis.window }) {
  const $ = selector => document.querySelector(selector);
  // Cached Notes markup can update after this module. Keep its existing flows usable.
  const controls = ['oneDriveStatus', 'oneDrivePickerStatus', 'connectOneDrive', 'chooseOneDriveFolder', 'importOneDriveFiles',
    'disconnectOneDrive', 'oneDriveFolderState', 'oneDrivePicker', 'oneDriveCurrentFolder', 'oneDriveMore', 'oneDriveBack',
    'oneDriveItems', 'oneDriveCancel', 'oneDriveRoot', 'oneDriveUseFolder', 'oneDriveImportSelected', 'noteSource'];
  if (!controls.every(id => $('#' + id))) return { load: async () => {}, reset() {} };
  let owner = '', accountId = '', version = 0, settings = null, popup = null, poll = null;
  let path = [], currentFolder = null, nextCursor = null, selected = new Map(), pickerMode = 'files';
  const status = text => { $('#oneDriveStatus').textContent = text; };
  const pickerStatus = text => { $('#oneDrivePickerStatus').textContent = text; };
  const valid = () => owner && owner === getEmail() && accountId;
  function check(expectedVersion = version) {
    if (!valid() || version !== expectedVersion) throw new Error('Your LWL account changed. Select the OneDrive files again from the original account.');
  }
  async function boundRequest(route, options = {}) {
    check();
    const run = version;
    const data = await request('/onedrive' + route, { ...options, headers: { ...options.headers, 'X-LWL-Account-ID': accountId,
      ...(settings?.connectionAttempt ? { 'X-PhrasePath-OneDrive-Connection': settings.connectionAttempt } : {}) } });
    check(run);
    if (data.accountId && data.accountId !== accountId) throw new Error('Your LWL account changed. Reopen OneDrive.');
    return data;
  }
  function render(config) {
    if (settings && settings.connectionAttempt !== config.connectionAttempt) { version++; selected.clear(); $('#oneDrivePicker').close(); }
    settings = config;
    $('#connectOneDrive').disabled = !config.enabled;
    $('#chooseOneDriveFolder').disabled = !config.enabled || !config.connected;
    $('#importOneDriveFiles').disabled = !config.enabled || !config.connected;
    $('#disconnectOneDrive').hidden = !config.enabled || !config.connected;
    $('#oneDriveFolderState').textContent = !config.enabled
      ? 'OneDrive import is waiting for its Microsoft read-access setup. No connection is enabled.'
      : config.connected ? (config.folder ? 'Selected folder: ' + config.folder.name : 'Connected. Choose a folder or browse your files.')
        : 'Connect Microsoft OneDrive to select files. Your LWL sign-in stays the same.';
    $('#connectOneDrive').textContent = config.connected ? 'Reconnect Microsoft OneDrive' : 'Connect Microsoft OneDrive';
  }
  function reset() {
    version++; owner = ''; accountId = ''; settings = null; selected.clear(); path = [];
    if (poll) window.clearInterval(poll); poll = null;
    $('#oneDrivePicker').close();
    render({ enabled: false, connected: false });
    status('');
  }
  async function load() {
    const email = getEmail(), run = ++version;
    owner = email; accountId = ''; selected.clear();
    if (!email) { reset(); return; }
    try {
      const data = await request('/onedrive/config');
      if (run !== version || email !== getEmail()) return;
      accountId = data.accountId;
      render(data);
    } catch { if (run === version) { render({ enabled: false, connected: false }); status('OneDrive setup could not be checked. Existing Notes imports remain available.'); } }
  }
  $('#connectOneDrive').addEventListener('click', async () => {
    if (!settings?.enabled) return;
    let navigated = false;
    try {
      check();
      $('#connectOneDrive').disabled = true;
      const run = version;
      popup = window.open('about:blank', 'phrasepath-onedrive', 'popup,width=640,height=760');
      if (!popup) throw new Error('Allow the Microsoft connection popup, then try again.');
      const result = await boundRequest('/connect', { method: 'POST', credentials: 'include', body: '{}' });
      const target = new URL(result.authorizationUrl);
      if (target.origin !== 'https://login.microsoftonline.com' || target.pathname !== '/common/oauth2/v2.0/authorize') throw new Error('The Microsoft connection could not be opened.');
      popup.location = target.href;
      navigated = true;
      status('Complete Microsoft sign-in and read-access consent in the popup, then return here.');
      if (poll) window.clearInterval(poll);
      const deadline = Date.now() + 5 * 60000;
      let busy = false;
      poll = window.setInterval(async () => {
        if (busy) return;
        if (run !== version || !valid() || Date.now() > deadline) { window.clearInterval(poll); poll = null; if (valid()) { $('#connectOneDrive').disabled = false; status('The connection window expired. Reconnect OneDrive when ready.'); } return; }
        busy = true;
        try {
          const config = await boundRequest('/config');
          if (config.connected && config.connectionAttempt === result.connectionAttempt) {
            window.clearInterval(poll); poll = null; render(config);
            status('OneDrive connected. Choose the files to import. No files have been imported yet.');
          } else if (popup?.closed) {
            window.clearInterval(poll); poll = null; $('#connectOneDrive').disabled = false;
            status('OneDrive connection was not completed. No files were imported.');
          }
        } catch (error) { window.clearInterval(poll); poll = null; $('#connectOneDrive').disabled = !settings?.enabled; status(error.message); }
        finally { busy = false; }
      }, 1500);
    } catch (error) { if (popup && !navigated) popup.close(); $('#connectOneDrive').disabled = !settings?.enabled; status(error.message); }
  });
  async function showFolder(folderId, append = false) {
    const run = version;
    pickerStatus('Loading your OneDrive folder…');
    const query = new URLSearchParams();
    if (folderId) query.set('folder', folderId);
    if (append && nextCursor) query.set('cursor', nextCursor);
    const data = await boundRequest('/items?' + query);
    check(run); currentFolder = data.folder; nextCursor = data.nextCursor;
    $('#oneDriveCurrentFolder').textContent = data.folder.name;
    $('#oneDriveMore').hidden = !nextCursor;
    $('#oneDriveBack').disabled = path.length === 0;
    const list = $('#oneDriveItems');
    if (!append) list.replaceChildren();
    for (const item of data.items || []) {
      const row = document.createElement('div'); row.className = 'row';
      if (item.folder) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'btn'; button.textContent = 'Open folder: ' + item.name;
        button.addEventListener('click', async () => { try { path.push(currentFolder); selected.clear(); await showFolder(item.id); } catch (error) { pickerStatus(error.message); } });
        row.append(button);
      } else if (pickerMode === 'files') {
        const label = document.createElement('label'), checkbox = document.createElement('input'), copy = document.createElement('span');
        checkbox.type = 'checkbox'; checkbox.disabled = item.size > 40 * 1024 * 1024;
        copy.textContent = item.name + (checkbox.disabled ? ' · exceeds the 40 MB import limit' : '');
        checkbox.addEventListener('change', () => { if (checkbox.checked) selected.set(item.id, item); else selected.delete(item.id); });
        label.append(checkbox, copy); row.append(label);
      }
      list.append(row);
    }
    pickerStatus('Choose files to import, or open another folder.');
  }
  async function openPicker(mode) {
    try {
      check(); pickerMode = mode; path = []; selected.clear(); nextCursor = null;
      $('#oneDriveUseFolder').hidden = mode !== 'folder';
      $('#oneDriveImportSelected').hidden = mode !== 'files';
      $('#oneDrivePicker').showModal();
      await showFolder(settings?.folder?.id || null);
    } catch (error) { status(error.message); }
  }
  $('#chooseOneDriveFolder').addEventListener('click', () => openPicker('folder'));
  $('#importOneDriveFiles').addEventListener('click', () => openPicker('files'));
  $('#oneDriveCancel').addEventListener('click', () => $('#oneDrivePicker').close());
  $('#oneDriveBack').addEventListener('click', async () => {
    try { selected.clear(); const previous = path.pop(); await showFolder(previous?.id || null); } catch (error) { pickerStatus(error.message); }
  });
  $('#oneDriveRoot').addEventListener('click', async () => {
    try { path = []; selected.clear(); await showFolder(null); } catch (error) { pickerStatus(error.message); }
  });
  $('#oneDriveMore').addEventListener('click', async () => {
    try { await showFolder(currentFolder?.id, true); } catch (error) { pickerStatus(error.message); }
  });
  $('#oneDriveUseFolder').addEventListener('click', async () => {
    try { const data = await boundRequest('/folder', { method: 'PUT', body: JSON.stringify({ id: currentFolder.id }) }); settings.folder = data.folder; render(settings); $('#oneDrivePicker').close(); status('Your OneDrive folder choice is saved to this LWL account.'); }
    catch (error) { pickerStatus(error.message); }
  });
  $('#oneDriveImportSelected').addEventListener('click', async () => {
    const chosen = [...selected.values()];
    if (!chosen.length || chosen.length > 100) { pickerStatus('Select between 1 and 100 files.'); return; }
    const button = $('#oneDriveImportSelected'); button.disabled = true;
    try {
      check(); const run = version, expectedAccountId = accountId, expectedConnection = settings.connectionAttempt, files = [];
      for (const [index, item] of chosen.entries()) {
        check(run); pickerStatus('Reading ' + (index + 1) + ' of ' + chosen.length + ': ' + item.name);
        const token = await account.accessToken(); check(run);
        if (!token) throw new Error('Sign in to the original LWL account before importing.');
        const response = await window.fetch(api + '/onedrive/content/' + encodeURIComponent(item.id), {
          headers: { Authorization: 'Bearer ' + token, 'X-LWL-Account-ID': expectedAccountId, 'X-PhrasePath-OneDrive-Connection': expectedConnection }, credentials: 'omit',
          cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' });
        check(run);
        if (!response.ok) throw new Error(response.status === 409 ? 'Your account or OneDrive connection changed. Reconnect and select files again.' : 'Could not download ' + item.name + '. No files from this selection were imported.');
        const blob = await response.blob(); check(run);
        if (blob.size > 40 * 1024 * 1024) throw new Error(item.name + ' exceeds the 40 MB import limit.');
        const file = new File([blob], item.name, { type: mimeFor(item.name), lastModified: Date.now() });
        file.phrasePathDriveFileId = item.sourceKey;
        file.phrasePathRelativePath = 'OneDrive/' + (currentFolder?.name || 'My files') + '/' + item.name;
        files.push(file);
      }
      check(run); $('#noteSource').value = 'Microsoft OneDrive';
      $('#oneDrivePicker').close();
      await importFiles(files, expectedAccountId, () => check(run));
      check(run); status('Selected OneDrive files were processed. Check the import result below for successful and failed originals.');
    } catch (error) { pickerStatus(error.message); status(error.message); }
    finally { selected.clear(); button.disabled = false; }
  });
  $('#disconnectOneDrive').addEventListener('click', async () => {
    try { await boundRequest('/connection', { method: 'DELETE' }); if (poll) window.clearInterval(poll); poll = null; await load(); status('OneDrive credentials and folder choice were removed from LWL. Imported notes remain in your library.'); }
    catch (error) { status(error.message); }
  });
  return { load, reset };
}
