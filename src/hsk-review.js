import { keepInView } from './keep-in-view.js'
// Stand-alone HSK 1 audio check, opened from a secret review link: /hsk-review#t=<token>.
// The token stays in the URL fragment (never sent to the Hub) and goes to the backend in a header.
import { config } from './config.js'

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const br = v => esc(v).replaceAll('\n', '<br>')
const purposeLabel = { model_dialogue: 'Dialogue', practice_listening: 'Listening 1', review_listening: 'Listening 2' }
const checkLabels = { scriptMatch: 'It says exactly what is written', pronunciation: 'Pronunciation and tones are correct', pace: 'The pace suits a beginner', clarity: 'The sound is clear' }
const errorText = {
 review_link_invalid: 'This link is not valid, has expired or was switched off. Please ask Davinder for a new link.',
 complete_review_checklist: 'Tick all four checks before approving, or press Not approved instead.',
 clip_changed_reload: 'This clip has just changed. The page has been refreshed; please check it again.',
}
const token = (/[#&]t=([A-Za-z0-9_-]{43})/.exec(globalThis.location?.hash || '') || [])[1] || ''
const state = { data: null, error: '', busy: null, pendingOnly: false }
const root = () => document.getElementById('root')

async function api(path, body) {
 const r = await fetch(config.backend + '/learning/hsk-review' + path, { method: body ? 'POST' : 'GET', credentials: 'omit',
  headers: { Authorization: 'HSKReview ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
 const j = await r.json().catch(() => ({}))
 if (!r.ok) throw Object.assign(new Error(errorText[j.error] || 'Something went wrong. Please try again.'), { code: j.error })
 return j
}

export function coverText(expiresAt) {
 const until = expiresAt ? new Date(expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
 return `<section class="c"><h1>HSK 1 audio check</h1>
<p>Thank you for helping. Learning with LiANN is preparing 36 lessons for HSK 1, the first level of the official Chinese proficiency exam (HSK 3.0). Each lesson has a short model dialogue and two listening passages. Every one has been read aloud twice by Microsoft Azure computer voices, once by female voices and once by male voices: 216 clips in all. Learners will only ever hear a clip after a person has listened to it and confirmed it is right. That is what this page is for.</p>
<p><b>What we need from you:</b> play each clip while you read the Chinese beside it, and check four things: it says exactly what is written; the pronunciation and tones are correct; the pace suits a beginner; and the sound is clear. If all four are right, tick them and press <b>Approve</b>. If anything is wrong, press <b>Not approved</b> and write what is wrong, for example which word or which tone. You can also ask for it to be spoken more slowly or by the other voice, and correct the Chinese text if that is where the mistake is.</p>
<p>Every decision is saved as soon as you make it, so you can stop and come back with this same link at any time. Tick <b>Show only clips still to check</b> to see what is left. This link is just for you${until ? ` and works until ${esc(until)}` : ''}; please do not share it.</p></section>`
}

function clip(c, s, a) {
 const state_ = c.approved_at ? 'Approved' : c.rejected_at ? 'Not approved' : 'To check'
 const busy = state.busy === c.id, voice = c.voice === 'male' ? 'Male voice' : 'Female voice'
 const extra = c.rejected_at ? `${c.rejection_note ? ' — ' + esc(c.rejection_note) : ''}${c.text_fix ? ` <span class="muted">(corrected text: <span lang="zh-CN">${esc(c.text_fix)}</span>)</span>` : ''}` : ''
 return `<div class="hsk-clip" data-hsk-clip="${esc(c.id)}"><p><b>${voice}</b> · ${state_}${extra}</p>
<button class="btn ghost" data-play="${esc(c.id)}" aria-label="Play ${esc(c.voice)} voice, ${esc(purposeLabel[a.purpose])}, lesson ${Number(s.number)}">Play</button><div data-player="${esc(c.id)}"></div>
<form data-approve="${esc(c.id)}"><fieldset><legend class="muted">Checked</legend>${state.data.checks.map(k => `<label class="hsk-choice"><input type="checkbox" name="${esc(k)}" ${c.approved_at ? 'checked' : ''}> ${esc(checkLabels[k] || k)}</label>`).join('')}</fieldset>
<div class="workspace-actions"><button class="btn" ${busy ? 'disabled' : ''}>${c.approved_at ? 'Approved ✓' : 'Approve'}</button><button type="button" class="btn ghost" data-reject="${esc(c.id)}" ${busy ? 'disabled' : ''}>Not approved…</button></div></form></div>`
}

function render() {
 const el = root(); if (!el) return
 if (!token) { el.innerHTML = `<section class="c"><h1>HSK 1 audio check</h1><p>This page opens from a personal review link. Please use the full link you were sent.</p></section>`; return }
 if (!state.data) { el.innerHTML = state.error ? `<section class="c"><h1>HSK 1 audio check</h1><p role="alert">${esc(state.error)}</p></section>` : '<p role="status">Loading…</p>'; return }
 const d = state.data, all = d.sessions.flatMap(s => s.scripts.flatMap(a => a.clips))
 const approved = all.filter(c => c.approved_at).length, rejected = all.filter(c => c.rejected_at).length
 const sessions = d.sessions.map(s => {
  const scripts = s.scripts.map(a => ({ ...a, clips: state.pendingOnly ? a.clips.filter(c => !c.approved_at && !c.rejected_at) : a.clips })).filter(a => !state.pendingOnly || a.clips.length)
  if (!scripts.length) return ''
  return `<section class="c"><h2>Lesson ${Number(s.number)} · ${esc(s.title)}</h2>${scripts.map(a => `<div class="hsk-listen-item"><p class="hsk-eyebrow">${esc(purposeLabel[a.purpose] || a.purpose)}</p><p class="hsk-passage" lang="zh-CN">${br(a.text)}</p>${a.pinyin ? `<p class="muted">${br(a.pinyin)}</p>` : ''}${a.english ? `<p class="muted">${br(a.english)}</p>` : ''}${a.clips.length ? a.clips.map(c => clip(c, s, a)).join('') : '<p class="muted">No audio yet.</p>'}</div>`).join('')}</section>`
 }).join('')
 el.innerHTML = coverText(d.expiresAt) + `<section class="c"><p><b>${approved}</b> approved · <b>${rejected}</b> not approved · <b>${all.length - approved - rejected}</b> still to check (of ${all.length} clips).</p><label class="hsk-choice"><input type="checkbox" id="pending-only" ${state.pendingOnly ? 'checked' : ''}> Show only clips still to check</label>${state.error ? `<p class="err" role="alert">${esc(state.error)}</p>` : ''}</section>` + (sessions || `<section class="c"><p>${all.length ? 'Everything has been checked. Thank you!' : 'The audio has not been made yet. Please try again later.'}</p></section>`)
 bind()
}

const find = id => { for (const s of state.data.sessions) for (const a of s.scripts) for (const c of a.clips) if (c.id === id) return { s, a, c } }
async function decide(id, body) {
 const sel = '[data-hsk-clip="' + CSS.escape(id) + '"]'
 if (state.busy) return; state.busy = id; state.error = ''; let restore = keepInView(sel); render(); restore()
 try { await api('/decision', { assetId: id, ...body }); state.data = await api('') }
 catch (e) { state.error = e.message; if (e.code === 'clip_changed_reload') state.data = await api('').catch(() => state.data) }
 restore = keepInView(sel); state.busy = null; render(); restore()
}
function bind() {
 document.getElementById('pending-only')?.addEventListener('change', e => { state.pendingOnly = e.target.checked; render() })
 document.querySelectorAll('[data-play]').forEach(b => b.onclick = async () => {
  try { const { url } = await api('/audio/' + b.dataset.play); const u = new URL(url); if (u.protocol !== 'https:') throw Error('Invalid audio address')
   const audio = document.createElement('audio'); audio.controls = true; audio.src = u.href; document.querySelector(`[data-player="${b.dataset.play}"]`)?.replaceChildren(audio); audio.play().catch(() => {}) }
  catch (e) { state.error = e.message || 'The clip could not be played.'; render() } })
 document.querySelectorAll('[data-approve]').forEach(f => f.onsubmit = e => { e.preventDefault()
  decide(f.dataset.approve, { decision: 'approve', checklist: Object.fromEntries(state.data.checks.map(k => [k, !!f.elements[k]?.checked])) }) })
 document.querySelectorAll('[data-reject]').forEach(b => b.onclick = () => {
  const hit = find(b.dataset.reject); if (!hit) return
  const { a, c } = hit, other = c.voice === 'male' ? 'male' : 'female', dlg = document.createElement('dialog')
  dlg.className = 'hsk-notes-dialog'; dlg.setAttribute('aria-label', 'Not approved: notes')
  dlg.innerHTML = `<form method="dialog"><h3>Not approved</h3><label>What is wrong?<textarea name="note" rows="5" maxlength="1000" placeholder="For example: the tone on 好 is wrong; too fast; a word is missing">${esc(c.rejection_note || '')}</textarea></label>
<fieldset><legend>When this clip is made again</legend><label class="hsk-choice"><input type="checkbox" name="slower" ${c.remake_options?.slower ? 'checked' : ''}> Speak more slowly</label><label class="hsk-choice"><input type="checkbox" name="alternate" ${c.remake_options?.alternate ? 'checked' : ''}> Use the other ${other} voice</label></fieldset>
<label>Correct the Chinese text (only if the text itself is wrong)<textarea name="textFix" rows="4" maxlength="2000" lang="zh-CN">${esc(c.text_fix || '')}</textarea></label><p class="muted">Current text: <span lang="zh-CN">${br(a.text)}</span></p>
<div class="workspace-actions"><button class="btn" value="save">Save as not approved</button><button class="btn ghost" value="cancel" formnovalidate>Cancel</button></div></form>`
  document.body.append(dlg)
  dlg.addEventListener('close', () => { const f = dlg.querySelector('form'); const fix = f.elements.textFix.value.trim()
   if (dlg.returnValue === 'save') decide(c.id, { decision: 'reject', note: f.elements.note.value.trim(), remake: { slower: f.elements.slower.checked, alternate: f.elements.alternate.checked }, ...(fix && fix !== a.text ? { textFix: fix } : {}) })
   dlg.remove() })
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', ''); dlg.querySelector('textarea').focus()
 })
}

if (typeof document !== 'undefined' && document.getElementById('root')) {
 render()
 if (token) api('').then(d => { state.data = d; render() }).catch(e => { state.error = e.message; render() })
}
