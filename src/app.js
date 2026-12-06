import { mountPersonalCalendar } from './personal-calendar.js'
import { startHubUpdates, mountAppsUpdates } from './updates.js'
import { createHskContentController } from './hsk-content.js'
import { workspaceSection } from './workspace.js'
import { createHskController } from './hsk.js'
import { createClassroomController } from './classroom.js'
import { initInstall, currentMode, onInstallChange, promptInstall } from './pwa.js'
import { config, NAV, CODE_LENGTH, TYPO } from './config.js'
import { createAccount } from './account.js'
import { adminSection, bindAdminBridge, canUseAdmin, allowedAdminSection } from './admin.js'
import { selectedCampaign } from './campaigns.js'
import { loadDownloads } from './downloads.js'
import { createBook, webglOK } from './book3d.js'
import { createPageSigner } from './pages.js'
import { loadComics, clampPage, spreadsOf, spreadIndexOf, firstPageOf, visiblePages, lensGeometry } from './comics.js'
import { DS, vLoading, vEmail, vCode, vWho, vHub } from './views.js'
import { mountViewer, stopViewer } from './figures.js'

const account = createAccount({ pinyinApi: config.pinyinApi, backend: config.backend })
const syncAdmin = bindAdminBridge({ account, state: () => S, onDenied: () => { S.admin = null; S.adminError = 'Super Admin access has ended. Sign in again or retry the access check.'; S.page = 'home'; history.replaceState(null, '', '#home'); render() } })
const $ = sel => document.querySelector(sel)
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback } catch { return fallback } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage blocked */ } },
}
const accountKey = (key, user) => user?.email ? `${key}:${encodeURIComponent(user.email.trim().toLowerCase())}` : null

const theme = store.get('liann-hub-theme', null)
const viewId = () => 'Learning with LiANN · ' + [...crypto.getRandomValues(new Uint8Array(4))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()
const S = { viewId: viewId(),
  view: 'loading', email: '', user: null, page: pageFromHash(), appf: 'All', slim: false, appear: false, notif: false,
  theme: theme && DS.some(d => d[0] === theme.ds) && /^(light|dark)$/.test(theme.t) ? theme : { ds: 'liann', t: 'dark' },
  recent: [], downloads: null, comics: null, reader: null, progress: {}, setlists: null, learningProgress: null, classProgress: null, progressSharing: {}, institutionClasses: {}, openList: null, query: '', busy: false, error: '', fix: '',
  followups: null, followupDetail: null, followupDraft: null, followupReviewDraft: null, followupQuiz: null, followupError: '', followupBusy: false, workspaceAccess: null, workspaceData: null, workspaceRole: 'student', workspaceSection: 'overview', workspaceLoading: false, workspaceError: '', workspaceActionError: '', workspaceCalendarEmbedded: false, workspaceCalendarLoading: false, workspaceCalendarUrl: '', workspaceCalendarError: '', admin: null, adminError: '', adminSection: adminSection(hashParts()[1]), household: undefined, learner: null, hhError: '', hhBusy: false,
}
const hskContent = createHskContentController({state:S,account,render})
const hsk = createHskController({state:S,account,render})
const classroom = createClassroomController({state:S,account,render,navigate:navigateWorkspace})

function hashParts() { const [k, arg] = location.hash.slice(1).split('/'); try { return [k, arg ? decodeURIComponent(arg) : ''] } catch { return [k, ''] } }
function pageFromHash() { const [k] = hashParts(); return k === 'my-calendar' || k === 'hskcontent' || k === 'workspace' || k === 'admin' || NAV.some(([n]) => n === k) ? k : 'home' }
// A reader link: #read/<episode id> opens that comic as soon as the hub and the episodes are ready.
function openFromHash() {
  const [k, arg] = hashParts()
  if (k === 'read' && arg && S.comics && !S.reader && S.view === 'hub' && S.page === 'read') openReader(arg)
}
function applyTheme() { document.documentElement.dataset.ds = S.theme.ds; document.documentElement.dataset.t = S.theme.t; store.set('liann-hub-theme', S.theme) }
function toast(text) { const el = $('#toast'); el.textContent = text; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true }, 2200) }
function go(view, extra = {}) { Object.assign(S, { error: '', busy: false, startupRetry: false }, extra, { view }); render(); if ((view === 'who' || view === 'hub') && !S.institutional) loadHousehold() }

// Couple and Family plans (One LiANN account C3). null = AlongSide has households switched off; nothing is shown.
async function loadHousehold() {
  if (S.institutional) return
  try { S.household = await account.household() } catch (error) { if (error.code === 'signed_out') return signedOut(); S.household = null }
  if (S.household?.household?.plan === 'family' && !S.policies)
    S.policies = (await account.householdAction('GET', '/policies').catch(() => ({}))).policies || null
  if (S.learner && !S.household?.children?.some(c => c.id === S.learner.id)) { S.learner = null; if (S.view === 'hub') loadLibrary() }
  if (S.view === 'who' || S.view === 'hub') render()
}

const HH_ERRORS = { plan_required: 'Starting a household needs a Couple or Family plan.', already_in_household: 'This account is already in a household.',
  valid_email_required: 'Enter one email address.', cannot_invite_yourself: 'That is your own email.', adult_limit_reached: 'This plan has no room for another adult.',
  already_invited: 'That email already has an invitation.', owner_only: 'Only the plan holder can do that.', owner_cannot_leave: 'The plan holder cannot leave their own household.',
  name_required: 'Enter the child\u2019s first name.', valid_date_of_birth_required: 'Enter the child\u2019s date of birth.', child_must_be_under_13: 'Child profiles are for children under 13. Learners 13 and over sign in with their own LiANN account.',
  guardian_name_required: 'Enter your name as their parent or guardian.', guardian_agreement_required: 'Tick the box to agree for your child.', family_plan_required: 'Child profiles come with the Family plan.',
  child_limit_reached: 'The Family plan has room for four children.', household_required: 'Start or join a household first.' }
async function householdDo(method, path, body, done) {
  S.hhBusy = true; S.hhError = ''; render()
  try { await account.householdAction(method, path, body); if (done) toast(done) }
  catch (error) { if (error.code === 'signed_out') return signedOut(); S.hhError = HH_ERRORS[error.code] || HH_ERRORS[error.message] || error.message }
  S.hhBusy = false; await loadHousehold()
}

function render() {
  S.appsTab = ['updates','school','releases'].includes(hashParts()[1]) ? hashParts()[1] : 'all'
  const view = { loading: vLoading, email: vEmail, code: vCode, who: vWho, hub: vHub }[S.view]
  const focused = document.activeElement?.id
  const activeForm=document.activeElement?.closest('#followup-form,#followup-review')
  const formFocus=activeForm&&document.activeElement.name?{form:activeForm.id,name:document.activeElement.name,start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd}:null
  const adminFrame = $('#admin-frame')
  let parking
  if (adminFrame && S.view === 'hub' && S.page === 'admin' && canUseAdmin(S.admin) && !S.learner && document.body.moveBefore) {
    parking = document.createElement('div'); parking.hidden = true; document.body.append(parking); parking.moveBefore(adminFrame, null)
  }
  // The tutor calendar frame signs in with a one-time pass in its address. Rebuilding it from innerHTML reloads that
  // address, and the used pass is refused ("That sign-in link no longer works"). Keep the live frame across redraws
  // where the browser can move it without reloading; elsewhere, ask for a fresh pass once it has loaded.
  const calendarFrame = $('#tutor-calendar-frame')
  const onCalendar = S.view === 'hub' && S.page === 'workspace' && S.workspaceRole === 'tutor' && S.workspaceSection === 'calendar' && S.workspaceCalendarEmbedded
  let calendarParking
  if (calendarFrame && onCalendar && S.workspaceCalendarUrl && calendarFrame.getAttribute('src') === S.workspaceCalendarUrl) {
    if (document.body.moveBefore) { calendarParking = document.createElement('div'); calendarParking.hidden = true; document.body.append(calendarParking); calendarParking.moveBefore(calendarFrame, null) }
    else if (calendarFrame.dataset.loaded) S.workspaceCalendarUrl = ''
  }
  $('#root').innerHTML = view(parking ? { ...S, adminFrameParked: true } : S)
  const replacement = $('#admin-frame')
  if (parking && replacement) { replacement.parentElement.moveBefore(adminFrame, replacement); replacement.remove() }
  parking?.remove()
  const calendarReplacement = $('#tutor-calendar-frame')
  if (calendarParking && calendarReplacement) { calendarReplacement.parentElement.moveBefore(calendarFrame, calendarReplacement); calendarReplacement.remove() }
  calendarParking?.remove()
  const liveCalendar = $('#tutor-calendar-frame')
  if (liveCalendar && !liveCalendar.dataset.watched) { liveCalendar.dataset.watched = '1'; liveCalendar.addEventListener('load', () => { liveCalendar.dataset.loaded = '1' }) }
  bind()
  if (S.view === 'hub') {
    startHubUpdates(account, () => S)
    if (S.page === 'apps' && S.appsTab !== 'all') void mountAppsUpdates($('#apps-updates'), {account, tab:S.appsTab, superAdmin:canUseAdmin(S.admin)})
  }
  syncAdmin()
  const tracker = $('#campaign-tracker')
  if (tracker) selectedCampaign(S.campaignId).loadTracker(tracker, account.adminRequest)
  classroom.sync()
  if (S.view === 'hub' && S.page === 'workspace' && S.workspaceRole === 'tutor' && S.workspaceSection === 'calendar' && window.matchMedia('(min-width: 768px)').matches) { S.workspaceCalendarEmbedded = true; ensureWorkspaceCalendar() }
  if(formFocus){const field=document.getElementById(formFocus.form)?.elements.namedItem(formFocus.name);if(field){field.focus();try{field.setSelectionRange(formFocus.start,formFocus.end)}catch{}}}
  if (focused === 'q' || focused === 'ts') { const el = $('#' + focused); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) } }
}


async function sendCode(email) {
  S.busy = true; S.error = ''; render()
  try { await account.requestCode(email); go('code', { email }) }
  catch (error) { S.busy = false; S.error = error.status === 429 ? 'Too many codes requested. Wait a minute, then try again.' : error.message; render() }
}

async function enterHub(user, access, workspaceAccess) {
  classroom.close()
  hsk.reset();hskContent.reset()
  ++workspaceRequest; ++progressRequest; S.learningProgress = null; S.classProgress = null; S.progressSharing = {}; S.followups = null; S.followupDetail = null; S.followupDraft = null; S.followupReviewDraft = null; S.followupQuiz = null; S.followupError = ''; S.followupBusy = false
  S.workspaceCalendarEmbedded = false; S.workspaceCalendarLoading = false; S.workspaceCalendarUrl = ''; S.workspaceCalendarError = '';
  S.user = user; S.institutional = false; S.admin = null; S.adminError = ''; S.workspaceAccess = null; S.workspaceData = null; S.workspaceError = '';
  if (!S.learner) {
    const [adminResult, workspaceResult] = await Promise.allSettled([
      access === undefined ? account.adminAccess() : Promise.resolve(access),
      workspaceAccess === undefined ? account.workspaceAccess() : Promise.resolve(workspaceAccess),
    ])
    if (S.user !== user) return
    if (adminResult.status === 'fulfilled') S.admin = adminResult.value
    else S.adminError = adminResult.reason.message
    if (workspaceResult.status === 'fulfilled') S.workspaceAccess = workspaceResult.value?.roles?.length ? workspaceResult.value : null
    else S.workspaceError = workspaceResult.reason.message
  }
  if (S.user !== user) return
  const parts = location.hash.slice(1).split('/'), roles = S.workspaceAccess?.roles || [];
  if (S.workspaceAccess && !S.learner) {
    S.workspaceRole = roles.includes(parts[1]) ? parts[1] : roles[0] || 'student';
    S.workspaceSection = workspaceSection(S.workspaceRole, parts[2]);
  }
  if (parts[0] === 'downloads') {
    S.page = 'downloads'
  } else if (parts[0] === 'my-calendar') {
    S.page = 'my-calendar'
  } else if (canUseAdmin(S.admin)) {
    if (parts[0] === 'workspace' && roles.includes(parts[1]) && !S.learner) {
      S.page = 'workspace'; S.workspaceRole = parts[1]; S.workspaceSection = workspaceSection(parts[1], parts[2]);
      history.replaceState(null, '', '#workspace/' + S.workspaceRole + '/' + S.workspaceSection)
    } else {
      S.page = 'admin'; S.adminSection = allowedAdminSection(parts[1], S.admin); history.replaceState(null, '', '#admin/' + S.adminSection + (/^[a-f0-9-]{36}$/i.test(parts[2] || '') ? '/' + parts[2] : ''))
    }
  } else if(parts[0]==='hskcontent'&&!S.learner){
    S.page='hskcontent'
  } else if (S.workspaceAccess && !S.learner) {
    S.page = 'workspace'; history.replaceState(null, '', '#workspace/' + S.workspaceRole + '/' + S.workspaceSection)
  } else if (['admin','workspace'].includes(S.page)) S.page = 'home'
  S.user = user; S.institutional = false; S.institutions = []
  S.recent = store.get(accountKey('liann-hub-recent', user), [])
  S.progress = store.get(accountKey('liann-hub-reader', user), {})
  go('hub')
  openFromHash()
  loadLibrary()
  loadLearningProgress()
  if (S.page === 'workspace' && S.workspaceAccess && !S.learner) loadWorkspace()
}

let workspaceRequest = 0
async function loadWorkspace() {
  hsk.reset();hskContent.reset()
  const request = ++workspaceRequest, user = S.user, role = S.workspaceRole
  S.workspaceData = null; S.workspaceError = ''; S.workspaceActionError = ''; S.followups = null; S.followupDetail = null; S.followupQuiz = null; S.followupDraft = null; S.followupReviewDraft = null; S.followupError = ''; S.followupBusy = false
  if (!S.workspaceAccess?.roles?.includes(role) || S.learner) { S.workspaceLoading = false; render(); return }
  S.workspaceLoading = true; render()
  try { const result = await account.workspaceData(role); if (S.user !== user || S.learner || request !== workspaceRequest) return; S.workspaceData = result }
  catch (error) { if (S.user !== user || S.learner || request !== workspaceRequest) return; if (error.code === 'signed_out') return signedOut(); S.workspaceError = error.message }
  S.workspaceLoading = false; render(); loadFollowups(); hsk.load()
}
function navigateWorkspace(section, role = S.workspaceRole) {
  if (!S.workspaceAccess || S.learner) return
  if (role !== S.workspaceRole && !S.workspaceAccess.roles?.includes(role)) return
  const changed = role !== S.workspaceRole
  hsk.navigate(section)
  S.followupDetail = null; S.followupQuiz = null; S.followupDraft = null; S.followupReviewDraft = null; S.followupError = ''; S.notif = false
  S.workspaceRole = role; S.workspaceSection = workspaceSection(role,section); S.workspaceCalendarEmbedded = role === 'tutor' && S.workspaceSection === 'calendar' && window.matchMedia('(min-width: 768px)').matches; S.workspaceCalendarLoading = false; S.workspaceCalendarUrl = ''; S.workspaceCalendarError = ''; S.page = 'workspace'; S.more = false
  history.replaceState(null, '', '#workspace/'+role+'/'+S.workspaceSection); render()
  if (changed) loadWorkspace()
}
function switchRole(role) {
  if (S.learner || S.institutional) return
  if (role === 'super_admin') {
    if (!canUseAdmin(S.admin)) return
    classroom.close(); hsk.reset(); ++workspaceRequest; S.workspaceLoading = false; S.workspaceData = null; S.page = 'admin'; S.adminSection = adminSection(S.adminSection)
    S.more = false; S.notif = false; S.appear = false
    history.replaceState(null, '', '#admin/' + S.adminSection); render(); return
  }
  if (!S.workspaceAccess?.roles?.includes(role) || !['student','tutor','guardian'].includes(role)) return
  classroom.close(); S.followupDetail = null; S.followupQuiz = null; S.followupDraft = null; S.followupReviewDraft = null; S.followupError = ''
  S.workspaceRole = role; S.workspaceSection = workspaceSection(role, 'overview'); S.page = 'workspace'; S.more = false; S.notif = false; S.appear = false
  history.replaceState(null, '', '#workspace/' + role + '/' + S.workspaceSection); render(); loadWorkspace()
}
const followupMessage = error => ({followup_changed_reload:'This summary changed in another tab. Reload it before saving.',lesson_not_finished:'You can save a private draft now. Share the summary after the lesson ends.',summary_goal_practice_required:'Add a summary, a learning goal and practice instructions before sharing.',not_your_lesson:'You no longer have access to this lesson.',not_your_setlist:'Choose a SetList belonging to this lesson’s tutor and learner.',choose_setlist_with_1_to_200_words:'Choose a SetList containing 1–200 words.',assignment_word_too_long:'A word in this SetList exceeds the learner Library limits. Shorten its wording before assigning it.',withdraw_before_editing:'Withdraw the shared summary before revising it.'}[error.code] || error.message)
let followupListRequest=0, followupDetailRequest=0
const followupContext=()=>({user:S.user,role:S.workspaceRole,learner:S.learner?.id})
const sameFollowupContext=c=>S.user===c.user&&S.workspaceRole===c.role&&S.learner?.id===c.learner&&!S.institutional
async function loadFollowups(){
 const context=followupContext(),request=++followupListRequest
 if(!S.workspaceAccess?.roles?.includes(context.role)||S.learner)return
 S.followups={status:'loading'};render()
 try{const result=await account.followupRequest('?role='+context.role);if(!sameFollowupContext(context)||request!==followupListRequest)return;S.followups={status:'ok',items:result.items||[]}}
 catch(error){if(!sameFollowupContext(context)||request!==followupListRequest)return;S.followups={status:'error',error:followupMessage(error)}}
 render()
}
async function openFollowup(id,keepQuiz=false){
 const context=followupContext(),request=++followupDetailRequest
 S.followupDetail={status:'loading',lessonId:id};S.followupDraft=null;S.followupReviewDraft=null;S.followupError='';if(!keepQuiz)S.followupQuiz=null;render()
 try{const result=await account.followupRequest('/'+id);if(!sameFollowupContext(context)||request!==followupDetailRequest)return;S.followupDetail={status:'ok',lessonId:id,...result}}
 catch(error){if(!sameFollowupContext(context)||request!==followupDetailRequest)return;S.followupDetail={status:'error',lessonId:id,error:followupMessage(error)}}
 render()
}
async function mutateFollowup(action,body){
 const context=followupContext(),id=S.followupDetail?.lessonId;if(!id||S.followupBusy)return
 S.followupBusy=true;S.followupError='';render()
 try{await account.followupRequest('/'+id+(action?'/'+action:''),body);if(!sameFollowupContext(context)||S.followupDetail?.lessonId!==id)return;S.followupBusy=false;await openFollowup(id);loadFollowups();loadLibrary()}
 catch(error){if(!sameFollowupContext(context)||S.followupDetail?.lessonId!==id)return;S.followupBusy=false;S.followupError=followupMessage(error);render()}
}
function nextPracticeWord(){
 const quiz=S.followupQuiz;if(!quiz)return
 const unique=[...new Map(quiz.words.filter(w=>w.gl?.trim()).map(w=>[w.gl.trim().toLocaleLowerCase(),w])).values()]
 if(unique.length<2){quiz.target=null;return render()}
 const eligible=quiz.words.filter(w=>w.gl?.trim());quiz.index=((quiz.index??-1)+1)%eligible.length;quiz.target=eligible[quiz.index];quiz.eventId=crypto.randomUUID();quiz.result=null
 const shuffled=items=>items.map(v=>({v,n:crypto.getRandomValues(new Uint32Array(1))[0]})).sort((a,b)=>a.n-b.n).map(x=>x.v)
 quiz.choices=shuffled([quiz.target,...shuffled(unique.filter(w=>w.gl.trim().toLocaleLowerCase()!==quiz.target.gl.trim().toLocaleLowerCase())).slice(0,3)]);render()
}
async function startAssignedPractice(){
 const context=followupContext(),id=S.followupDetail?.lessonId
 try{const result=await account.followupRequest('/'+id+'/words');if(!sameFollowupContext(context)||S.followupDetail?.lessonId!==id)return;S.followupQuiz={words:result.words||[],index:-1};nextPracticeWord()}
 catch(error){if(sameFollowupContext(context)){S.followupError=followupMessage(error);render()}}
}
async function answerPractice(choiceId){
 const quiz=S.followupQuiz,context=followupContext(),id=S.followupDetail?.lessonId
 if(!quiz?.target||quiz.result||S.followupBusy)return
 S.followupBusy=true;S.followupError='';render()
 try{const result=await account.followupRequest('/'+id+'/attempt',{wordId:quiz.target.id,choiceId,eventId:quiz.eventId});if(!sameFollowupContext(context)||S.followupQuiz!==quiz)return;quiz.result=result;S.followupBusy=false;render();loadLearningProgress();account.followupRequest('/'+id).then(detail=>{if(sameFollowupContext(context)&&S.followupQuiz===quiz&&S.followupDetail?.lessonId===id){S.followupDetail={status:'ok',lessonId:id,...detail};render()}}).catch(()=>{})}
 catch(error){if(!sameFollowupContext(context)||S.followupQuiz!==quiz)return;S.followupBusy=false;S.followupError=followupMessage(error);render()}
}

async function ensureWorkspaceCalendar() {
  if (S.workspaceCalendarLoading || S.workspaceCalendarUrl || S.workspaceCalendarError || !S.workspaceCalendarEmbedded || S.view !== 'hub' || S.page !== 'workspace' || S.workspaceRole !== 'tutor' || S.workspaceSection !== 'calendar') return
  const user = S.user
  S.workspaceCalendarLoading = true
  try {
    const target = await account.workspaceLink('/calendar')
    if (S.user !== user || S.view !== 'hub' || S.page !== 'workspace' || S.workspaceRole !== 'tutor' || S.workspaceSection !== 'calendar') return
    S.workspaceCalendarUrl = target
  } catch (error) {
    if (S.user !== user) return
    S.workspaceCalendarError = `${error.message} You can open the calendar in a separate browser tab.`
  } finally {
    S.workspaceCalendarLoading = false
    if (S.view === 'hub' && S.page === 'workspace' && S.workspaceRole === 'tutor' && S.workspaceSection === 'calendar') render()
  }
}

async function openWorkspaceAction(path) {
  const user = S.user, tab = window.open('', '_blank')
  if (!tab) { S.workspaceActionError = 'Allow a new tab to open your secure AlongSide workspace.'; render(); return }
  tab.opener = null
  try { const target = await account.workspaceLink(path); if (S.user !== user || S.learner) { tab.close(); return } tab.location.href = target }
  catch (error) { tab.close(); S.workspaceActionError = error.message; render() }
}

async function enterInstitutionHub(session) {
  classroom.close()
  hsk.reset();hskContent.reset()
  ++workspaceRequest; S.workspaceAccess = null; S.workspaceData = null; S.admin = null; S.adminError = ''; S.user = session.user; S.institutional = true; S.learner = null; S.household = null
  S.institutions = await account.schoolMemberships()
  S.institutionClasses = {}
  for (const m of S.institutions) {
    if (m.role === 'teacher' || m.role === 'institution_admin') {
      try { S.institutionClasses[m.institutionId] = await account.institutionClasses(m.institutionId) } catch { S.institutionClasses[m.institutionId] = [] }
    }
  }
  S.page = hashParts()[0] === 'downloads' ? 'downloads' : 'home'; history.replaceState(null, '', '#' + S.page)
  go('hub')
  loadLearningProgress()
}

let progressRequest = 0
async function loadLearningProgress(profileId) {
  const request = ++progressRequest, user = S.user, learner = S.learner?.id
  const current = () => request === progressRequest && S.user === user && S.learner?.id === learner
  S.learningProgress = { status: 'loading' }
  if (S.view === 'hub') render()
  try {
    const result = await account.learningProgress(profileId)
    if (!current()) return
    S.learningProgress = { status: 'ok', ...result }
  } catch (error) {
    if (!current()) return
    S.learningProgress = { status: error.code === 'learner_profile_required' ? 'needs_profile' : 'error', error: error.message }
    if (error.code === 'signed_out' && !S.institutional) return signedOut()
  }
  try {
    const shares = await account.progressSharingOptions(profileId)
    if (!current()) return
    S.progressSharing = Object.fromEntries(shares.map(x => [x.institutionId, !!x.enabled]))
  } catch { if (current()) S.progressSharing = {} }
  if (current() && S.view === 'hub') render()
}

async function openClassProgress(classId) {
  S.classProgress = { status: 'loading', classId }; render()
  try { S.classProgress = { status: 'ok', classId, ...(await account.classProgress(classId)) } }
  catch (error) { S.classProgress = { status: 'error', classId, error: error.message } }
  render()
}

async function setSharing(institutionId, enabled) {
  try {
    await account.setProgressSharing(institutionId, enabled, S.learner?.id)
    S.progressSharing = { ...S.progressSharing, [institutionId]: enabled }
    toast(enabled ? 'Progress sharing enabled for this institution' : 'Progress sharing turned off')
  } catch (error) { toast(error.message) }
  render()
}

async function loadLibrary() {
  if (S.institutional) return
  S.setlists = { status: 'loading' }
  if (S.view === 'hub') render()
  try { S.setlists = { status: 'ok', items: await account.setlists(S.learner?.id) } }
  catch (error) {
    if (error.code === 'signed_out') return signedOut()
    S.setlists = error.code === 'not_a_student' ? { status: 'needs_profile', profile: error.profile } : { status: 'error', error: error.message }
  }
  if (S.view === 'hub') render()
}

async function openList(id) {
  const name = S.setlists?.items?.find(l => l.id === id)?.name
  S.openList = { id, name, status: 'loading' }; render()
  try { const r = await account.setlistWords(id); if (S.openList?.id === id) S.openList = { id, name: r.name || name, status: 'ok', words: r.words } }
  catch (error) { if (S.openList?.id === id) S.openList = { id, name, status: 'error', error: error.message } }
  render()
}

// The tab is opened during the click, so pop-up blockers allow it; the address follows once the pass arrives.
async function finishProfile() {
  const tab = window.open('', '_blank')
  S.setlists = { ...S.setlists, opening: true, error: null }; render()
  try {
    const link = await account.profileLink(S.setlists.profile)
    if (tab) { tab.opener = null; tab.location.href = link } else location.assign(link)
    S.setlists = { ...S.setlists, opening: false, opened: true }
  } catch (error) {
    if (tab) tab.close()
    if (error.code === 'signed_out') return signedOut()
    S.setlists = { ...S.setlists, opening: false, error: error.message }
  }
  render()
}

async function signedOut() {
  classroom.close()
  hsk.reset();hskContent.reset()
  S.reader = null; dropBook()
  ++workspaceRequest; ++progressRequest; S.learningProgress = null; S.classProgress = null; S.progressSharing = {}; S.followups = null; S.followupDetail = null; S.followupDraft = null; S.followupReviewDraft = null; S.followupQuiz = null; S.followupError = ''; S.followupBusy = false
  go('loading', { workspaceAccess: null, workspaceData: null, workspaceError: '', workspaceLoading: false, admin: null, adminError: '', learner: null, user: null, recent: [], progress: {}, setlists: null, openList: null })
  let revoked = false
  try { revoked = (await fetch('/comic/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' })).ok } catch { /* explain below */ }
  go('email', revoked ? {} : { error: 'Could not confirm comic sign-out. Close this browser and try again.' })
  return revoked
}

// Comic reader. Progress (last page seen per episode), the one/two-page choice and the magnifier switch stay on this device.
const LENS_ZOOM = 2.5, LENS_SIZE = 190
const prefs = store.get('liann-hub-reader-prefs', {})
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
let book = null, bookFor = ''
function dropBook() { if (book) { book.destroy(); book = null; bookFor = '' } }
// 3D book: the WebGL scene lives outside the re-rendered markup and is moved into each new stage by bindReader.
async function startBook() {
  const r = S.reader, ep = readerEp(); if (!r || !ep || !r.d3) return
  if (book && bookFor === ep.id) { r.d3state = 'ready'; return }
  dropBook(); r.d3state = 'loading'
  const id = ep.id
  try {
    const b = await createBook({ pages: ep.pages, alts: ep.alts, onFail: () => { if (S.reader?.d3) { S.reader.d3 = false; dropBook(); toast('3D book is not available for these pages'); S.reader.spread = wantSpread(S.reader, ep.pages.length); render() } } })
    if (!S.reader || !S.reader.d3 || S.reader.id !== id) { b.destroy(); return }
    book = b; bookFor = id; b.goTo(spreadIndexOf(S.reader.i, ep.pages.length), false)
    S.reader.d3state = 'ready'; render()
  } catch { if (S.reader?.id === id) { S.reader.d3 = false; S.reader.spread = wantSpread(S.reader, ep.pages.length); prefs.d3 = false; store.set('liann-hub-reader-prefs', prefs); toast('3D book is not available here'); render() } }
}
function readerEp() { return S.comics?.find(e => e.id === S.reader?.id) }
// Two pages side by side on a wide landscape screen (unless the reader chose otherwise); one page elsewhere.
function wantSpread(r, n) {
  if (n < 2) return false
  if (r.mode === 'spread') return true
  if (r.mode === 'single') return false
  return innerWidth >= 900 && innerWidth > innerHeight * 1.15
}
// Protected pages: the hub's Worker hands out short-lived signed links to signed-in users (see src/pages.js).
const signer = createPageSigner({ getToken: () => account.accessToken() })
async function signPages(ep) {
  try { ep.pages = await signer.pagesOf(ep); return true }
  catch (error) { if (error.code === 'signed_out') await signedOut(); else toast(error.message); return false }
}
setInterval(() => { const ep = S.reader && S.comics?.find(e => e.id === S.reader.id); if (ep) signer.pagesOf(ep).then(p => { ep.pages = p }, () => {}) }, 120000)
async function openReader(id) {
  const ep = S.comics?.find(e => e.id === id); if (!ep) return
  if (!await signPages(ep)) return
  const saved = S.progress[id]
  S.reader = { id, i: Number.isInteger(saved) && saved < ep.pages.length - 1 ? clampPage(saved, ep.pages.length) : 0, z: 1, mode: prefs.mode || 'auto', lens: prefs.lens !== false, flip: null, can3d: webglOK() && ep.pages.length > 1 }
  S.reader.spread = wantSpread(S.reader, ep.pages.length)
  if (bookFor !== id) dropBook()
  S.reader.d3 = !!(prefs.d3 && S.reader.can3d && !S.noCors); if (S.reader.d3) { S.reader.spread = true; S.reader.d3state = book && bookFor === id ? 'ready' : 'loading' }
  S.more = false; S.notif = false; S.appear = false; history.replaceState(null, '', `#read/${encodeURIComponent(id)}`); render()
  if (S.reader.d3) startBook()
}
// Zoom the comic: mouse wheel or the Up / Down arrow keys. The point under the pointer stays put. Flat pages scroll inside the
// stage (drag to pan); the 3D book moves its camera.
const ZMAX = 4
function zoomBy(factor, cx, cy) {
  const r = S.reader; if (!r) return
  if (r.d3) { if (book) { book.zoomAt(factor, cx, cy); r.z = book.zoom; const b = $('#rzoom'); if (b) b.textContent = r.z > 1 ? 'Fit page' : 'Zoom' } return }
  const stage = $('#rstage'); if (!stage) return
  const old = r.z, z = Math.min(Math.max(old * factor, 1), ZMAX); if (z === old) return
  const box = stage.getBoundingClientRect()
  const px = (cx ?? box.left + box.width / 2) - box.left, py = (cy ?? box.top + box.height / 2) - box.top
  const fx = (stage.scrollLeft + px) / old, fy = (stage.scrollTop + py) / old
  r.z = z; r.flip = null
  stage.style.setProperty('--z', z); stage.classList.toggle('zoom', z > 1)
  stage.scrollLeft = fx * z - px; stage.scrollTop = fy * z - py
  $('#rlens').hidden = true; $('.flip')?.remove()
  const b = $('#rzoom'); if (b) { b.textContent = z > 1 ? 'Fit page' : 'Zoom'; b.setAttribute('aria-pressed', z > 1) }
}
function closeReader() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); S.reader = null; dropBook(); if (hashParts()[1]) history.replaceState(null, '', '#read'); render() }
// Go to page `to`; dir (+1 / -1) plays the page-turn when it is a single step.
function showPage(to, dir) {
  const ep = readerEp(); if (!ep) return
  const r = S.reader, n = ep.pages.length, from = visiblePages(r.i, n, r.spread)
  r.i = clampPage(to, n)
  r.flip = dir && !(r.z > 1) && !r.d3 && !reduceMotion() ? { dir, from } : null
  if (r.d3 && book) book.goTo(spreadIndexOf(r.i, n))
  S.progress = { ...S.progress, [ep.id]: r.i }
  const progressKey = accountKey('liann-hub-reader', S.user)
  if (progressKey) store.set(progressKey, S.progress)
  render()
}
// Turn one page (single view) or one spread (two-page view).
// A closed book (the front cover, or a last page left on its own) sits in the middle. Opening it first slides it across to its side, then
// the page turns; closing runs the other way round (see the end of the flip in bindReader).
function shutSide(r, n) {
  if (!r.spread || r.d3) return ''
  const now = visiblePages(r.i, n, true)
  return now[0] == null ? 'r' : now[1] == null && r.i > 0 ? 'l' : ''
}
// Centre the one visible page of a closed book: it is pushed against the spine, so slide it by half the width the page really takes up.
function fitShut() {
  const bk = $('.rbook.spread'); if (!bk) return
  const im = bk.querySelector('.pg img'); if (!im || !im.naturalWidth) return
  const box = im.getBoundingClientRect()
  const first = !bk.dataset.fit; if (first) bk.classList.add('nofx') // the first fit is not animated
  bk.style.setProperty('--iw', Math.min(box.width, box.height * im.naturalWidth / im.naturalHeight) + 'px')
  if (first) { bk.dataset.fit = '1'; void bk.offsetWidth; requestAnimationFrame(() => bk.classList.remove('nofx')) }
}
function stepReader(d) {
  const ep = readerEp(); if (!ep) return
  const r = S.reader, n = ep.pages.length
  let to
  if (!r.spread) { if (r.i + d >= 0 && r.i + d < n) to = r.i + d }
  else { const sp = spreadsOf(n), k = spreadIndexOf(r.i, n) + d; if (k >= 0 && k < sp.length) to = firstPageOf(sp[k]) }
  if (to === undefined || r.sliding) return
  const closed = $('.rbook.shut')
  if (closed) {
    if (reduceMotion()) return showPage(to, d)
    r.sliding = true; closed.classList.remove('shut')
    setTimeout(() => { r.sliding = false; if (S.reader === r) showPage(to, d) }, 330)
    return
  }
  showPage(to, d)
}
// Full page: the browser's Fullscreen API on the whole document (the reader is a fixed overlay inside it, so re-rendering
// never drops fullscreen). Where that is missing (iPhone Safari) the top bar is hidden instead. Esc or the button leaves it.
function setFull(on) {
  S.reader.full = on
  if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {})
  if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {})
  render()
}
document.addEventListener('fullscreenchange', () => { if (S.reader && S.reader.full && !document.fullscreenElement && document.documentElement.requestFullscreen) { S.reader.full = false; render() } })
function savePrefs() { prefs.mode = S.reader.mode; prefs.lens = S.reader.lens; prefs.d3 = !!S.reader.d3; store.set('liann-hub-reader-prefs', prefs) }
// Hover magnifier: a circle that follows the mouse and shows the page under it enlarged.
function moveLens(e) {
  const lens = $('#rlens'); if (!lens) return
  if (!S.reader.lens || S.reader.z > 1 || e.pointerType !== 'mouse' || $('.flip')) { lens.hidden = true; return }
  const pg = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.matches?.('.pg:not(.old)'))
  const img = pg?.querySelector('img')
  const g = img && img.naturalWidth && lensGeometry({ box: img.getBoundingClientRect(), natural: { w: img.naturalWidth, h: img.naturalHeight }, align: pg.classList.contains('l') ? 'right' : pg.classList.contains('r') ? 'left' : 'center', x: e.clientX, y: e.clientY, zoom: LENS_ZOOM, size: LENS_SIZE })
  if (!g) { lens.hidden = true; return }
  Object.assign(lens.style, { width: LENS_SIZE + 'px', height: LENS_SIZE + 'px', left: e.clientX - LENS_SIZE / 2 + 'px', top: e.clientY - LENS_SIZE / 2 + 'px',
    backgroundImage: `url("${img.src}")`, backgroundSize: `${g.bgSize[0]}px ${g.bgSize[1]}px`, backgroundPosition: `${g.bgPos[0]}px ${g.bgPos[1]}px` })
  lens.hidden = false
}
function bindReader() {
  const ep = readerEp(); if (!ep) return
  $('#rclose').onclick = closeReader
  // Casual saving: no right-click / long-press menu, no dragging a page out, no selecting. (Screenshots cannot be stopped; the watermark covers that.)
  const rd = $('.reader'); rd.oncontextmenu = e => { e.preventDefault() }; rd.ondragstart = e => { e.preventDefault() }; rd.oncopy = e => { e.preventDefault() }
  $('#rprev').onclick = () => stepReader(-1)
  $('#rnext').onclick = () => stepReader(1)
  const zoomBtn = $('#rzoom'); if (zoomBtn) zoomBtn.onclick = () => zoomBy(S.reader.z > 1 ? 1 / S.reader.z : 2)
  $('#rfull').onclick = () => setFull(!S.reader.full)
  const rexit = $('#rexit'); if (rexit) rexit.onclick = () => setFull(false)
  $('#rlensbtn').onclick = () => { S.reader.lens = !S.reader.lens; savePrefs(); render() }
  const b3 = $('#r3d'); if (b3) b3.onclick = () => {
    const r = S.reader; r.d3 = !r.d3; prefs.d3 = r.d3; savePrefs(); r.flip = null; r.z = 1; if (book && book.zoom > 1) book.zoomAt(1 / book.zoom)
    if (r.d3) { r.spread = true; r.d3state = book && bookFor === r.id ? 'ready' : 'loading'; render(); startBook() } else { r.spread = wantSpread(r, ep.pages.length); render() }
  }
  const mode = $('#rmode'); if (mode) mode.onclick = () => { S.reader.mode = S.reader.spread ? 'single' : 'spread'; S.reader.spread = wantSpread(S.reader, ep.pages.length); S.reader.flip = null; savePrefs(); render() }
  $('#rseek').onchange = e => showPage(Number(e.target.value) - 1, 0)
  const stage = $('#rstage'); let x0 = null, y0 = 0
  if (S.reader.d3 && S.reader.d3state === 'ready' && book) { stage.append(book.el); book.setLens(S.reader.lens !== false); book.resize(); book.el.onclick = e => { if (e.target.tagName === 'CANVAS' && book && book.spread === 0 && !(S.reader.z > 1)) stepReader(1) } }
  stage.ontouchstart = e => { if (e.touches.length === 1 && !(S.reader.z > 1)) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY } else x0 = null }
  stage.ontouchend = e => {
    if (x0 === null) return
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepReader(dx < 0 ? 1 : -1)
  }
  stage.onclick = e => { if (!(S.reader.z > 1) && e.target.closest('.rbook.shut.r .pg.r')) stepReader(1) }
  fitShut(); stage.querySelectorAll('.pg img').forEach(im => { if (!im.complete) im.addEventListener('load', fitShut, { once: true }) })
  stage.onwheel = e => {
    e.preventDefault()
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY
    zoomBy(Math.exp(-dy * 0.0015), e.clientX, e.clientY)
  }
  let pan = null
  stage.onpointerdown = e => { if (S.reader.z > 1 && !S.reader.d3 && e.pointerType === 'mouse' && e.button === 0) { pan = { x: e.clientX, y: e.clientY }; stage.setPointerCapture(e.pointerId); stage.classList.add('panning') } }
  stage.onpointerup = stage.onpointercancel = () => { pan = null; stage.classList.remove('panning') }
  stage.onpointermove = e => {
    if (pan) { stage.scrollLeft -= e.clientX - pan.x; stage.scrollTop -= e.clientY - pan.y; pan = { x: e.clientX, y: e.clientY }; return }
    moveLens(e)
  }
  stage.onpointerleave = () => { $('#rlens').hidden = true }
  const flip = $('.flip')
  if (flip) {
    const done = () => {
      if (!flip.isConnected) return; if (S.reader) S.reader.flip = null; document.querySelectorAll('.flip,.pg.old').forEach(x => x.remove())
      const side = S.reader && shutSide(S.reader, ep.pages.length); if (side) $('.rbook')?.classList.add('shut', side)
    }
    flip.addEventListener('animationend', done, { once: true }); setTimeout(done, 1200)
  }
  const near = [...visiblePages(S.reader.i, ep.pages.length, S.reader.spread), S.reader.i - 1, S.reader.i + 2, S.reader.i + 3].filter(j => j != null && j >= 0 && j < ep.pages.length)
  for (const j of near) { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = ep.pages[j] } // CORS mode, so the browser's cached copy can also feed the 3D book's textures
  stage.focus({ preventScroll: true })
}
// Pages are requested in CORS mode so the 3D book can use them as textures. If the image host does not allow that, fall back to
// plain image requests: the flat reader keeps working and the 3D option is hidden.
document.addEventListener('error', e => {
  const im = e.target
  if (!(im instanceof HTMLImageElement) || !im.hasAttribute('crossorigin') || S.noCors) return
  S.noCors = true; dropBook(); if (S.reader) { S.reader.d3 = false; S.reader.spread = wantSpread(S.reader, readerEp()?.pages.length || 0) }
  render()
}, true)
document.addEventListener('keydown', e => {
  if (!S.reader) return
  if ((e.ctrlKey || e.metaKey) && /^[spc]$/i.test(e.key)) { e.preventDefault(); return }
  if (e.key === 'Escape') { if (S.reader.full && !document.fullscreenElement) setFull(false); else if (!document.fullscreenElement) closeReader() }
  else if (e.key === 'f' || e.key === 'F') setFull(!S.reader.full)
  else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); stepReader(1) }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); stepReader(-1) }
  else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); zoomBy(e.key === 'ArrowUp' ? 1.25 : 0.8) }
})
window.addEventListener('resize', () => {
  fitShut()
  const ep = readerEp(); if (!ep || S.reader.mode !== 'auto') return
  const want = wantSpread(S.reader, ep.pages.length); if (want !== S.reader.spread) { S.reader.spread = want; S.reader.flip = null; render() }
})

function bind() {
  const startupRetry = $('#retry-startup'); if (startupRetry) startupRetry.onclick = () => location.reload()
  document.querySelectorAll('[data-download-jump]').forEach(a => { a.onclick = e => {
    e.preventDefault()
    document.getElementById('downloads-' + a.dataset.downloadJump)?.scrollIntoView({block: 'start'})
  } })
  const personalCalendar = $('#personal-calendar')
  if (personalCalendar) mountPersonalCalendar(personalCalendar, account.personalCalendars)
  const openPersonalCalendar = $('#open-personal-calendar')
  if (openPersonalCalendar) openPersonalCalendar.onclick = () => {
    S.learner = null
    history.replaceState(null, '', '#my-calendar')
    enterHub(S.user)
  }
  hsk.bind()
  hskContent.bind()
  classroom.bind()
  const picker = $('#campaign-picker')
  if (picker) {
    picker.add(new Option('Tutor email outreach', 'tutor-outreach'))
    picker.onchange = () => {
      const choice = picker.value
      if (choice === 'tutor-outreach') location.hash = '#admin/tutor-outreach'
      else if (/^[a-f0-9-]{36}$/i.test(choice)) location.hash = '#admin/campaign-work/' + choice
      else {
        S.campaignId = choice
        render()
        $('#campaign-picker')?.focus()
      }
    }
    void account.adminRequest('/admin/ops/campaigns').then(result => {
      if (!picker.isConnected || result.status !== 200 || !Array.isArray(result.body.campaigns)) return
      for (const campaign of result.body.campaigns) {
        // The Pinyin tracker already has its own option and native view.
        if (campaign.id === '48764ebf-b224-41b9-8701-6075125f3194') continue
        picker.add(new Option(campaign.name, campaign.id))
      }
    }).catch(() => {})
  }
  document.querySelectorAll('[data-readep]').forEach(b => { b.onclick = () => openReader(b.dataset.readep) })
  bindReader()
  const f1 = $('#f1')
  if (f1) {
    const em = $('#em'); em.focus()
    em.oninput = () => { S.email = em.value; if (S.fix) { S.fix = ''; $('#fix').hidden = true } }
    f1.onsubmit = e => {
      e.preventDefault()
      const v = em.value.trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { S.error = 'Enter a valid email address.'; S.email = v; render(); return }
      const [u, d] = v.split('@')
      if (TYPO[d.toLowerCase()] && !S.fix) { S.fix = `${u}@${TYPO[d.toLowerCase()]}`; S.email = v; render(); return }
      S.fix = ''; S.email = v; sendCode(v)
    }
    const usefix = $('#usefix'); if (usefix) usefix.onclick = () => { S.email = S.fix; S.fix = ''; render() }
  }
  const school = $('#school-signin')
  if (school) school.onclick = async () => {
    S.error = ''; school.disabled = true
    try { await account.beginSchoolSignIn() }
    catch (error) { S.error = error.message; render() }
  }
  const f2 = $('#f2')
  if (f2) {
    const ins = [...f2.querySelectorAll('.code input')]; ins[0].focus()
    const code = () => ins.map(x => x.value).join('')
    const submit = async () => {
      if (S.busy) return
      S.busy = true; S.error = ''; f2.querySelector('[type=submit]').disabled = true
      try {
        const user = await account.verifyCode(S.email, code())
        if (!user) throw new Error('Sign-in did not complete. Try again.')
        const access = await account.adminAccess().catch(error => { S.adminError = error.message; return null })
        if (canUseAdmin(access)) await enterHub(user, access)
        else { const workspace = await account.workspaceAccess().catch(() => null); if (workspace?.roles?.length) await enterHub(user, access, workspace); else go('who', { user }) }
      }
      catch (error) { S.busy = false; S.error = error.message; render() }
    }
    ins.forEach((el, i) => {
      el.oninput = () => {
        const d = el.value.replace(/\D/g, '')
        // A one-time-code autofill (iOS Mail, Android keyboard suggestion) drops the whole code into the first box.
        if (d.length > 1) { d.slice(0, CODE_LENGTH).split('').forEach((ch, j) => { ins[j].value = ch }); ins[Math.min(d.length, CODE_LENGTH) - 1].focus() }
        else el.value = d
        if (d.length === 1 && ins[i + 1]) ins[i + 1].focus()
        if (ins.every(x => x.value)) submit()
      }
      el.onkeydown = e => { if (e.key === 'Backspace' && !el.value && ins[i - 1]) ins[i - 1].focus() }
      el.onpaste = e => { const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, CODE_LENGTH); if (d.length >= 6) { e.preventDefault(); ins.forEach((x, j) => { x.value = d[j] || '' }); submit() } }
    })
    f2.onsubmit = e => { e.preventDefault(); if (code().length < 6) { S.error = `Enter the ${CODE_LENGTH}-digit code from the email.`; render(); return } submit() }
    $('#back').onclick = () => go('email')
    $('#resend').onclick = async () => { try { await account.requestCode(S.email); toast('New code sent') } catch (error) { S.error = error.message; render() } }
  }
  const pick = $('#pick'); if (pick) pick.onclick = () => { S.learner = null; enterHub(S.user) }
  document.querySelectorAll('[data-pickchild]').forEach(b => { b.onclick = () => {
    const c = S.household?.children?.find(x => x.id === b.dataset.pickchild); if (!c) return
    S.learner = { id: c.id, name: c.name }; S.page = 'library'; history.replaceState(null, '', '#library'); enterHub(S.user)
  } })
  const addp = $('#addprofile'); if (addp) addp.onclick = () => { S.page = 'plan'; history.replaceState(null, '', '#plan'); enterHub(S.user) }
  const hhc = $('#hhcreate'); if (hhc) hhc.onclick = () => householdDo('POST', '', undefined, 'Household started')
  document.querySelectorAll('[data-hhaccept]').forEach(b => { b.onclick = () => householdDo('POST', `/invites/${b.dataset.hhaccept}/accept`, undefined, 'You joined the household') })
  document.querySelectorAll('[data-hhrevoke]').forEach(b => { b.onclick = () => householdDo('DELETE', `/invites/${b.dataset.hhrevoke}`, undefined, 'Invitation withdrawn') })
  document.querySelectorAll('[data-hhremove]').forEach(b => { b.onclick = () => { if (confirm('Remove this adult from your household?')) householdDo('DELETE', `/members/${b.dataset.hhremove}`, undefined, 'Removed') } })
  const hhl = $('#hhleave'); if (hhl) hhl.onclick = () => { if (confirm('Leave this household? Your own account and SetLists stay yours.')) householdDo('DELETE', '/members/me', undefined, 'You left the household') }
  document.querySelectorAll('[data-hharchive]').forEach(b => { b.onclick = () => { if (confirm('Remove this child profile from your household? Their SetLists are kept.')) householdDo('DELETE', `/children/${b.dataset.hharchive}`, undefined, 'Child profile removed') } })
  const hhi = $('#hhinvite'); if (hhi) hhi.onsubmit = e => { e.preventDefault(); householdDo('POST', '/invites', { email: $('#hhemail').value.trim() }, 'Invitation sent') }
  const hhk = $('#hhchild'); if (hhk) hhk.onsubmit = e => { e.preventDefault()
    const ok = $('#hhagree').checked
    householdDo('POST', '/children', { name: $('#hhcname').value, dateOfBirth: $('#hhcdob').value, guardianName: $('#hhgname').value,
      agreements: { terms: ok, privacy: ok } }, 'Child profile added') }
  document.querySelectorAll('#signout').forEach(b => { b.onclick = async () => { S.admin = null; render(); await account.signOut(); if (await signedOut()) toast('Signed out') } })
  const linkSchool = $('#link-school'); if (linkSchool) linkSchool.onclick = async () => {
    const tab = window.open('', '_blank')
    if (!tab) { S.error = 'Allow a new tab to open the secure school-linking page, then try again.'; render(); return }
    linkSchool.disabled = true
    try { const target = await account.linkSchoolIdentity(); tab.opener = null; tab.location.href = target }
    catch (error) { tab.close(); S.error = error.message; render() }
  }

  document.querySelectorAll('[data-followup]').forEach(b=>{b.onclick=()=>openFollowup(b.dataset.followup)})
  const followupRefresh=$('#refresh-followups');if(followupRefresh)followupRefresh.onclick=loadFollowups
  const closeFollowup=$('#close-followup');if(closeFollowup)closeFollowup.onclick=()=>{++followupDetailRequest;S.followupDetail=null;S.followupQuiz=null;S.followupDraft=null;render()}
  const followupForm=$('#followup-form');if(followupForm)followupForm.oninput=()=>{S.followupDraft=Object.fromEntries(new FormData(followupForm))};if(followupForm)followupForm.onsubmit=e=>{e.preventDefault();const values=Object.fromEntries(new FormData(followupForm));S.followupDraft=values;mutateFollowup('',{...values,status:e.submitter?.dataset.followupStatus||'draft',version:S.followupDetail.record?.version||0})}
  const reviewForm=$('#followup-review');if(reviewForm)reviewForm.oninput=()=>{S.followupReviewDraft=new FormData(reviewForm).get('note')};if(reviewForm)reviewForm.onsubmit=e=>{e.preventDefault();mutateFollowup('review',{note:new FormData(reviewForm).get('note')})}
  const withdraw=$('#withdraw-followup');if(withdraw)withdraw.onclick=()=>{if(confirm('Withdraw this shared summary? The learner’s saved practice copy will remain in their Library.'))mutateFollowup('withdraw',{version:S.followupDetail.record.version})}
  document.querySelectorAll('[data-practice-done]').forEach(b=>{b.onclick=()=>mutateFollowup('completion',{done:b.dataset.practiceDone==='true'})})
  const sharing=$('#share-assignment-progress');if(sharing)sharing.onchange=()=>mutateFollowup('sharing',{enabled:sharing.checked})
  const startPractice=$('#start-assigned-practice');if(startPractice)startPractice.onclick=startAssignedPractice
  const nextPractice=$('#next-practice-word');if(nextPractice)nextPractice.onclick=nextPracticeWord
  document.querySelectorAll('[data-practice-answer]').forEach(b=>{b.onclick=()=>answerPractice(b.dataset.practiceAnswer)})
  document.querySelectorAll('[data-workspace]').forEach(b => { b.onclick = () => navigateWorkspace(b.dataset.workspace) })
  const roleSwitcher = $('#role-switcher'); if (roleSwitcher) roleSwitcher.onchange = () => switchRole(roleSwitcher.value)
  const accessRetry = $('#retry-workspace-access'); if (accessRetry) accessRetry.onclick = () => enterHub(S.user)
  const workspaceRefresh = $('#refresh-workspace'); if (workspaceRefresh) workspaceRefresh.onclick = () => { loadWorkspace(); loadLearningProgress() }
  document.querySelectorAll('[data-workspace-open]').forEach(b => { b.onclick = () => openWorkspaceAction(b.dataset.workspaceOpen) })
  document.querySelectorAll('[data-admin]').forEach(b => { b.onclick = () => {
    if (!canUseAdmin(S.admin) || S.learner) return
    S.page = 'admin'; S.adminSection = allowedAdminSection(b.dataset.admin, S.admin); S.more = false; S.appear = false; S.notif = false
    history.replaceState(null, '', '#admin/' + S.adminSection); render()
  } })
  const retryAdmin = $('#retry-admin'); if (retryAdmin) retryAdmin.onclick = () => { $('#admin-frame')?.remove(); enterHub(S.user) }
  document.querySelectorAll('[data-nav]').forEach(b => { b.onclick = () => {
    S.page = b.dataset.nav; S.openList = null; S.appf = b.dataset.f || 'All'; S.more = false; S.notif = false
    history.replaceState(null, '', '#' + S.page); render(); const m = $('#main'); if (m) m.scrollTop = 0
  } })
  document.querySelectorAll('[data-install]').forEach(b => { b.onclick = async () => {
    const showHelp = () => {
      const help = $('#hub-install-help'), button = $('[data-install]')
      if (help) { help.hidden = false; button?.setAttribute('aria-expanded', 'true'); help.focus() }
    }
    if (currentMode() !== 'prompt') { showHelp(); return }
    b.disabled = true
    const outcome = await promptInstall()
    // The install-state listener may have replaced the card while the browser prompt was open.
    if (b.isConnected) b.disabled = false
    if (outcome === 'unavailable') showHelp()
  } })
  document.querySelectorAll('[data-install-close]').forEach(b => { b.onclick = () => {
    const help = $('#hub-install-help'), button = $('[data-install]')
    if (help) help.hidden = true
    button?.setAttribute('aria-expanded', 'false'); button?.focus()
  } })
  document.querySelectorAll('[data-appf]').forEach(b => { b.onclick = () => { S.appf = b.dataset.appf; render() } })
  document.querySelectorAll('[data-apps-tab]').forEach(b => { b.onclick = () => { location.hash = 'apps/' + b.dataset.appsTab } })
  document.querySelectorAll('[data-open]').forEach(a => { a.onclick = () => {
    S.recent = [a.dataset.open, ...S.recent.filter(x => x !== a.dataset.open)].slice(0, 3)
    const recentKey = accountKey('liann-hub-recent', S.user)
    if (recentKey) store.set(recentKey, S.recent)
  } })
  document.querySelectorAll('[data-list]').forEach(b => { b.onclick = () => { S.page = 'library'; openList(b.dataset.list) } })
  document.querySelectorAll('[data-progress-class]').forEach(b => { b.onclick = () => openClassProgress(b.dataset.progressClass) })
  document.querySelectorAll('[data-share-progress]').forEach(b => { b.onclick = () => setSharing(b.dataset.shareProgress, b.dataset.enabled !== 'true') })
  const rp = $('#refresh-progress'); if (rp) rp.onclick = () => loadLearningProgress(S.learner?.id)
  const cpback = $('#class-progress-back'); if (cpback) cpback.onclick = () => { S.classProgress = null; render() }
  const cl = $('#closelist'); if (cl) cl.onclick = () => { S.openList = null; render() }
  const rl = $('#retrylib'); if (rl) rl.onclick = loadLibrary
  const fp = $('#finishprofile'); if (fp) fp.onclick = finishProfile
  for (const id of ['q', 'ts']) { const el = $('#' + id); if (el) el.oninput = () => { S.query = el.value; if (id === 'ts' && S.page !== 'home') S.page = 'home'; render() } }
  for (const id of ['ask', 'topsearch']) { const f = $('#' + id); if (f) f.onsubmit = e => { e.preventDefault(); S.page = 'home'; render() } }
  const sl = $('#slim'); if (sl) sl.onclick = () => { S.slim = !S.slim; render() }
  for (const id of ['apbtn', 'apbtn2']) { const b = $('#' + id); if (b) b.onclick = () => { S.appear = !S.appear; if (S.appear) S.notif = false; render() } }
  const apc = $('#apclose'); if (apc) apc.onclick = () => { S.appear = false; render() }
  document.querySelectorAll('.dsopt').forEach(b => { b.onclick = () => { S.theme = { ...S.theme, ds: b.dataset.ds }; applyTheme(); render() } })
  document.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => { S.theme = { ...S.theme, t: b.dataset.mode }; applyTheme(); render() } })
  const me = $('#me'); if (me) me.onclick = () => go('who')
  const more = $('#morebtn'); if (more) more.onclick = () => { S.more = !S.more; render() }
  const bell = $('#bell'); if (bell) bell.onclick = () => { S.notif = !S.notif; if (S.notif) S.appear = false; render() }
  const nc = $('#notifclose'); if (nc) nc.onclick = () => { S.notif = false; render() }
  for (const [attr, key] of [['dchip', 'dchip'], ['shopf', 'shopf'], ['planf', 'planf'], ['figmode', 'figmode']]) {
    document.querySelectorAll(`[data-${attr}]`).forEach(b => { b.onclick = () => { S[key] = b.dataset[attr]; render() } })
  }
  document.querySelectorAll('[data-fig]').forEach(b => { b.onclick = () => { S.fig = b.dataset.fig; if (S.figmode === 'lineup') S.figmode = 'figure'; render() } })
  if (S.view === 'hub' && S.page === 'figures') mountViewer(S); else stopViewer()
  showTour()
}

// First-visit tour of the menu, as in the approved design. Shown once per device.
const TOUR = [['[data-nav="home"]', 'Home', 'Pick up where you left off, or type what you want to practise.'],
  ['[data-nav="apps"]', 'Apps', 'Every game and tool. Open them or get them here.'],
  ['[data-nav="read"]', 'Read', 'New Bella & LiANN episodes appear here.'],
  ['#me', 'Profiles', 'Your profile and sign-out.']]
function showTour() {
  document.querySelectorAll('.tour,.ring').forEach(e => e.remove())
  if (S.view !== 'hub' || S.page !== 'home' || store.get('liann-hub-tour-done', false)) return
  const step = S.tour || 0
  if (step >= TOUR.length) { store.set('liann-hub-tour-done', true); return }
  const [sel, h, t] = TOUR[step]
  const target = [...document.querySelectorAll(sel)].find(e => e.offsetParent); if (!target) return
  const r = target.getBoundingClientRect(), ring = document.createElement('div'), box = document.createElement('div')
  ring.className = 'ring'; Object.assign(ring.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' })
  box.className = 'tour'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Tour')
  box.innerHTML = `<h4>${h}<span>${step + 1} of ${TOUR.length}</span></h4><div>${t}</div><div class="acts"><button class="skip" id="tskip">Skip tour</button><button class="btn" id="tnext">${step === TOUR.length - 1 ? 'Done' : 'Next'}</button></div>`
  document.body.append(ring, box)
  const bw = box.offsetWidth, bh = box.offsetHeight
  let x = r.right + 14, y = r.top
  if (x + bw > innerWidth - 16) { x = Math.max(16, r.right - bw); y = r.bottom + 14 }
  if (y + bh > innerHeight - 16) y = Math.max(16, r.top - bh - 14)
  Object.assign(box.style, { left: x + 'px', top: y + 'px' })
  $('#tnext').onclick = () => { S.tour = step + 1; showTour() }
  $('#tskip').onclick = () => { store.set('liann-hub-tour-done', true); showTour() }
}

window.addEventListener('hashchange', () => { if (S.view === 'hub') { S.page = pageFromHash(); if (S.page === 'workspace') { const parts = location.hash.slice(1).split('/'); navigateWorkspace(parts[2], parts[1]); } S.adminSection = allowedAdminSection(hashParts()[1], S.admin); S.openList = null; render(); openFromHash() } })

async function start() {
  // Returning from the sign-in link in the email: take the session out of the address before the hub reads it as a page.
  let linkError = ''
  let schoolError = ''
  if (new URLSearchParams(location.hash.slice(1)).has('lwl_code') || new URLSearchParams(location.hash.slice(1)).has('lwl_state')) {
    try { await account.acceptSchoolCallback(location.hash) }
    catch (error) { schoolError = error.message }
    history.replaceState(null, '', location.pathname + location.search)
  }
  if (/^#(access_token|error)=/.test(location.hash)) {
    try { const link = account.acceptLink(location.hash); if (link && !link.ok) linkError = link.message }
    catch (error) { linkError = error.message }
    history.replaceState(null, '', location.pathname + location.search)
  }
  applyTheme(); render()
  initInstall(); S.install = currentMode(); onInstallChange(() => { S.install = currentMode(); if (S.view === 'hub') render() })
  loadComics(config.comicsManifest).then(c => { S.comics = c }, () => { S.comics = [] }).finally(() => { if (S.view === 'hub') { render(); openFromHash() } })
  loadDownloads(config.downloadsManifest).then(d => { S.downloads = d }, e => { S.downloads = e }).finally(() => { if (S.view === 'hub') render() })
  // A shared comic link opens after the reader signs in with a LiANN account.
  const gate = extra => go('email', extra)
  if (account.hasInstitutionSession()) {
    try { return await enterInstitutionHub(account.schoolSession()) }
    catch (error) { await account.signOut(); schoolError = error.message }
  }
  if (!account.hasSession()) return gate(linkError || schoolError ? { error: linkError || schoolError } : undefined)
  try { const user = await account.user(); user ? await enterHub(user) : gate(linkError || schoolError ? { error: linkError || schoolError } : undefined) }
  catch (error) { gate({ error: error.message, startupRetry: account.hasSession() }) }
}
start().catch(() => window.dispatchEvent(new Event('liann-hub-startup-failed')))

