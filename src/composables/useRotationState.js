import { ref, computed } from 'vue'
import seed from '../../data/schedule.json'
import { readSchedule, writeSchedule, ensureScheduleSha, getOctokit } from './useGithubApi'
import { normalizeSchedule } from '../utils/migrate'
import {
  normalizeIndex,
  advanceIndex,
  memberIdAt,
  memberName,
  buildQueue,
} from '../utils/rotation'
import { formatDate } from '../utils/dateUtils'

/**
 * Single source of truth for the rotation.
 *
 * Two modes:
 *  - preview (default, read-only for the repo): changes live in localStorage so
 *    the whole flow can be tried without a password or a network round trip.
 *  - live (after login): every action is written straight back to the repo via
 *    the GitHub API. No "remember to click Save" step, no stale pending edits.
 */

const LOCAL_KEY = 'group-meeting-rotation-v2'

const data = ref(null)
const sha = ref(null)
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const saveStatus = ref('idle') // idle | saving | saved | failed | preview
const saveError = ref('')
const mode = ref('preview') // preview | live
const lastSnapshot = ref(null)
const previewCopy = ref(null)
const lastSyncedAt = ref(null)

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeLocal(value) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(value))
  } catch {
    // Storage can be unavailable (private mode). In-memory state still works.
  }
}

function uid() {
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

/** Load from the repo when authenticated; otherwise preview from cache/remote/seed. */
async function load(options = {}) {
  const { preferLocal = true, fromRepo = false } = options
  loading.value = true
  loadError.value = ''
  try {
    if (getOctokit()) {
      const { data: remote, sha: remoteSha } = await readSchedule()
      data.value = normalizeSchedule(remote)
      sha.value = remoteSha
      mode.value = 'live'
      lastSyncedAt.value = new Date().toISOString()
    } else {
      let raw = preferLocal ? readLocal() : null
      // The bundled snapshot is the repository state at build time, so first paint
      // is instant and works offline. A live read happens only when the user asks
      // to reload from the repository.
      if (!raw && fromRepo) {
        try {
          const remote = await Promise.race([
            readSchedule(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
          ])
          raw = remote.data
        } catch {
          raw = null
        }
      }
      // Never let a stale v1 file in the repo override the newer bundled v2 state.
      if (!raw || (!raw.state && seed.state)) raw = seed
      data.value = normalizeSchedule(raw)
      sha.value = null
      mode.value = 'preview'
    }
  } catch (e) {
    data.value = normalizeSchedule(seed)
    sha.value = null
    mode.value = 'preview'
    loadError.value = 'Could not read the repository. Showing the bundled snapshot instead.'
  } finally {
    loading.value = false
  }
}

/** Persist one action. Live mode retries SHA conflicts; preview mode stays local. */
async function persist(message) {
  saveError.value = ''
  if (mode.value !== 'live') {
    writeLocal(data.value)
    saveStatus.value = 'preview'
    return true
  }

  saving.value = true
  saveStatus.value = 'saving'
  try {
    let currentSha = sha.value || (await ensureScheduleSha())
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const newSha = await writeSchedule(clone(data.value), currentSha, message)
        sha.value = newSha
        saveStatus.value = 'saved'
        lastSyncedAt.value = new Date().toISOString()
        return true
      } catch (e) {
        if (e.status === 409 && attempt < 2) {
          currentSha = await ensureScheduleSha()
          continue
        }
        throw e
      }
    }
    return false
  } catch (e) {
    saveStatus.value = 'failed'
    saveError.value = 'Could not write to GitHub. The change is kept in this browser — use Retry sync.'
    writeLocal(data.value)
    return false
  } finally {
    saving.value = false
  }
}

/** Apply a mutation, snapshot for undo, then persist immediately. */
async function mutate(fn, message) {
  if (!data.value) return false
  lastSnapshot.value = clone(data.value)
  fn(data.value)
  data.value.state.updatedAt = new Date().toISOString()
  data.value.state.updatedBy = mode.value === 'live' ? 'group-admin' : 'local-preview'
  return persist(message)
}

function currentPosition(d) {
  return normalizeIndex(d.state.currentIndex, d.rotation.length)
}

function stepForward(d) {
  const step = advanceIndex(currentPosition(d), d.rotation.length)
  d.state.currentIndex = step.index
  if (step.wrapped) d.state.round += 1
}

/** Finish this presentation (optionally with title + slides) and move to the next person. */
function complete({ title = '', files = [], note = '' } = {}) {
  if (isPaused.value) return Promise.resolve(false)
  return mutate((d) => {
    const index = currentPosition(d)
    const memberId = memberIdAt(d.rotation, index)
    const id = uid()
    if (title.trim() || files.length) {
      d.presentations.push({
        id,
        presenterId: memberId,
        presentedAt: formatDate(new Date()),
        title: title.trim(),
        files,
      })
    }
    d.history.push({
      id,
      at: new Date().toISOString(),
      type: 'completed',
      memberId,
      index,
      round: d.state.round,
      note: note.trim(),
      title: title.trim(),
      files,
    })
    stepForward(d)
  }, 'Complete presentation and advance rotation')
}

/** No meeting happened for this turn, still move the queue on by one. */
function skip(note = '') {
  if (isPaused.value) return Promise.resolve(false)
  return mutate((d) => {
    const index = currentPosition(d)
    d.history.push({
      id: uid(),
      at: new Date().toISOString(),
      type: 'skipped',
      memberId: memberIdAt(d.rotation, index),
      index,
      round: d.state.round,
      note: note.trim(),
    })
    stepForward(d)
  }, 'Skip current turn and advance rotation')
}

/** Pause freezes the pointer: the same person is up when meetings resume. */
function pause(reason = '') {
  if (isPaused.value) return Promise.resolve(false)
  return mutate((d) => {
    d.state.status = 'paused'
    d.state.pausedAt = new Date().toISOString()
    d.state.pauseReason = reason.trim()
    d.history.push({
      id: uid(),
      at: d.state.pausedAt,
      type: 'pause',
      memberId: memberIdAt(d.rotation, currentPosition(d)),
      index: currentPosition(d),
      round: d.state.round,
      note: reason.trim(),
    })
  }, 'Pause group meetings')
}

function resume() {
  if (!isPaused.value) return Promise.resolve(false)
  return mutate((d) => {
    d.state.status = 'active'
    d.state.pausedAt = null
    d.state.pauseReason = ''
    d.history.push({
      id: uid(),
      at: new Date().toISOString(),
      type: 'resume',
      memberId: memberIdAt(d.rotation, currentPosition(d)),
      index: currentPosition(d),
      round: d.state.round,
      note: '',
    })
  }, 'Resume group meetings')
}

/** Manually re-point the queue (useful after a long unrecorded break). */
function setCurrent(index) {
  const target = normalizeIndex(index, rotation.value.length)
  if (target === currentPosition(data.value)) return Promise.resolve(false)
  return mutate((d) => {
    d.state.currentIndex = target
    d.history.push({
      id: uid(),
      at: new Date().toISOString(),
      type: 'calibrate',
      memberId: memberIdAt(d.rotation, target),
      index: target,
      round: d.state.round,
      note: `Pointer set to ${memberName(d.members, memberIdAt(d.rotation, target))}.`,
    })
  }, 'Recalibrate rotation pointer')
}

/** Append-only: never reorders or removes existing members. */
function appendMember(name) {
  const trimmed = String(name || '').trim()
  if (!trimmed) return Promise.resolve(false)
  return mutate((d) => {
    const id = `member_${Date.now()}`
    d.members.push({ id, name: trimmed, email: '' })
    d.rotation.push(id)
    d.history.push({
      id: uid(),
      at: new Date().toISOString(),
      type: 'membership',
      memberId: id,
      index: d.rotation.length - 1,
      round: d.state.round,
      note: `${trimmed} appended to the end of the queue.`,
    })
  }, 'Append member to the end of the rotation')
}

function undo() {
  if (!lastSnapshot.value) return Promise.resolve(false)
  data.value = clone(lastSnapshot.value)
  lastSnapshot.value = null
  return persist('Undo last rotation action')
}

function retrySync() {
  return persist('Retry saving rotation state')
}

/** After login: keep local preview edits aside, then reload the real repo state. */
async function enterLiveMode() {
  previewCopy.value = data.value ? clone(data.value) : null
  lastSnapshot.value = null
  await load()
}

function publishPreview() {
  if (!previewCopy.value || mode.value !== 'live') return Promise.resolve(false)
  lastSnapshot.value = data.value ? clone(data.value) : null
  data.value = clone(previewCopy.value)
  return persist('Publish local preview state to repository').then((ok) => {
    if (ok) previewCopy.value = null
    return ok
  })
}

async function leaveLiveMode() {
  lastSnapshot.value = null
  previewCopy.value = null
  await load({ preferLocal: false, fromRepo: true })
}

async function reloadFromRepo() {
  if (mode.value === 'preview') {
    try { localStorage.removeItem(LOCAL_KEY) } catch { /* ignore */ }
  }
  lastSnapshot.value = null
  await load({ preferLocal: false, fromRepo: true })
}

// ---- derived state -------------------------------------------------------

const state = computed(() => data.value?.state || null)
const title = computed(() => data.value?.settings?.title || 'Group Meeting')
const rotation = computed(() => data.value?.rotation || [])
const members = computed(() => data.value?.members || [])
const history = computed(() => data.value?.history || [])
const isPaused = computed(() => state.value?.status === 'paused')
const currentIndex = computed(() => normalizeIndex(state.value?.currentIndex ?? 0, rotation.value.length))
const currentId = computed(() => memberIdAt(rotation.value, currentIndex.value))
const currentName = computed(() => memberName(members.value, currentId.value))
const nextId = computed(() => memberIdAt(rotation.value, advanceIndex(currentIndex.value, rotation.value.length).index))
const nextName = computed(() => memberName(members.value, nextId.value))
const total = computed(() => rotation.value.length)
const round = computed(() => state.value?.round || 1)
const queue = computed(() =>
  state.value ? buildQueue(members.value, rotation.value, state.value) : []
)
const activity = computed(() => [...history.value].reverse().slice(0, 8))
const presentations = computed(() => [...(data.value?.presentations || [])].reverse())
const canUndo = computed(() => Boolean(lastSnapshot.value))
const hasPreviewChanges = computed(() => mode.value === 'live' && Boolean(previewCopy.value))

export function useRotationState() {
  return {
    // data
    data, state, title, members, rotation, queue, activity, presentations,
    currentId, currentName, currentIndex, nextId, nextName, total, round,
    isPaused, canUndo,
    // runtime
    loading, loadError, saving, saveStatus, saveError, mode, lastSyncedAt,
    hasPreviewChanges,
    // lifecycle
    load, enterLiveMode, leaveLiveMode, reloadFromRepo, retrySync, publishPreview,
    // actions
    complete, skip, pause, resume, setCurrent, appendMember, undo,
  }
}
