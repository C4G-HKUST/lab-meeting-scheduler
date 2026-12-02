import { Octokit } from '@octokit/rest'

/**
 * GitHub API wrapper for reading/writing repo contents
 */

// Repository configuration - change these to match your repo
// The GitHub repository slug is unchanged even though the app is now called
// "group meeting" — renaming the repo would break the Pages URL and the API.
const REPO_OWNER = 'C4G-HKUST'
const REPO_NAME = 'lab-meeting-scheduler'
const BRANCH = 'main'
const DATA_PATH = 'data/schedule.json'
const TOKEN_PATH = 'data/token.enc'
const SLIDES_DIR = 'slides'

let octokitInstance = null

/**
 * Initialize Octokit with a token (after decryption)
 */
export function initOctokit(token) {
  octokitInstance = new Octokit({ auth: token })
}

/**
 * Get the current Octokit instance
 */
export function getOctokit() {
  return octokitInstance
}

/** Drop the authenticated client on logout (otherwise writes stay enabled). */
export function clearOctokit() {
  octokitInstance = null
}

/** UTF-8 safe base64 helpers (atob/btoa are latin1-only). */
function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  bytes.forEach((b) => { binary += String.fromCharCode(b) })
  return btoa(binary)
}

function decodeBase64(base64) {
  const binary = atob(base64.replace(/\s/g, ''))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

/**
 * Read a file via raw.githubusercontent.com (no rate limit, no auth needed)
 * Note: has ~5 min CDN cache, so may return stale data after commits
 */
async function readFileRaw(path) {
  const url = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/${path}?t=${Date.now()}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Failed to read ${path}: ${response.status}`)
  return await response.text()
}

/**
 * Read a file via GitHub API (authenticated, always fresh, no cache)
 */
async function readFileApi(path) {
  const response = await octokitInstance.repos.getContent({
    owner: REPO_OWNER,
    repo: REPO_NAME,
    path,
  })
  return {
    content: decodeBase64(response.data.content),
    sha: response.data.sha,
  }
}

/**
 * Get the SHA of a file (requires API call, use authenticated if possible)
 */
async function getFileSha(path) {
  if (octokitInstance) {
    // Use authenticated API (5000 req/hr)
    const response = await octokitInstance.repos.getContent({
      owner: REPO_OWNER,
      repo: REPO_NAME,
      path,
    })
    return response.data.sha
  }
  // Fallback to unauthenticated API
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}`
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github.v3+json' },
  })
  if (!response.ok) throw new Error(`Failed to get SHA for ${path}: ${response.status}`)
  const data = await response.json()
  return data.sha
}

/**
 * Read the schedule data
 * - Authenticated: uses API (always fresh, returns SHA)
 * - Not authenticated: uses raw URL (may have cache delay)
 */
export async function readSchedule() {
  if (octokitInstance) {
    // Authenticated: use API for fresh data + SHA
    const { content, sha } = await readFileApi(DATA_PATH)
    return { data: JSON.parse(content), sha }
  }
  // Not authenticated: use raw URL (no rate limit, but may be cached)
  const content = await readFileRaw(DATA_PATH)
  return { data: JSON.parse(content), sha: null }
}

/**
 * Read the encrypted token (always uses raw URL since this is pre-auth)
 */
export async function readEncryptedToken() {
  const content = await readFileRaw(TOKEN_PATH)
  return content.trim()
}

/**
 * Ensure we have a valid SHA for the data file (fetch if missing)
 */
export async function ensureScheduleSha() {
  return await getFileSha(DATA_PATH)
}

/**
 * Write/update a file in the repo (requires auth)
 */
export async function writeFile(path, content, sha, message) {
  if (!octokitInstance) throw new Error('Not authenticated')

  // If SHA is missing, fetch it now
  if (!sha) {
    sha = await getFileSha(path)
  }

  const response = await octokitInstance.repos.createOrUpdateFileContents({
    owner: REPO_OWNER,
    repo: REPO_NAME,
    path,
    message,
    content: encodeBase64(content),
    sha,
  })
  return response.data.content.sha
}

/**
 * Update the schedule data (requires auth)
 */
export async function writeSchedule(scheduleData, sha, message = 'Update schedule') {
  const content = JSON.stringify(scheduleData, null, 2)
  return writeFile(DATA_PATH, content, sha, message)
}

/**
 * Upload a file to the slides directory (requires auth)
 */
export async function uploadFile(filename, fileContent, message) {
  if (!octokitInstance) throw new Error('Not authenticated')
  const path = `${SLIDES_DIR}/${filename}`

  // Check if file already exists (to get sha for update)
  let sha = undefined
  try {
    const existing = await octokitInstance.repos.getContent({
      owner: REPO_OWNER,
      repo: REPO_NAME,
      path,
    })
    sha = existing.data.sha
  } catch (e) {
    // File doesn't exist, that's fine
  }

  const response = await octokitInstance.repos.createOrUpdateFileContents({
    owner: REPO_OWNER,
    repo: REPO_NAME,
    path,
    message: message || `Upload slides: ${filename}`,
    content: fileContent, // already base64
    sha,
  })
  return response.data.content
}

/**
 * Get download URL for a file in the slides directory
 */
export function getDownloadUrl(filepath) {
  return `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/${filepath}`
}

/**
 * List files in the slides directory (public)
 */
export async function listSlides() {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${SLIDES_DIR}`
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github.v3+json' },
  })
  if (!response.ok) return []
  const data = await response.json()
  return data.filter(f => f.type === 'file' && f.name !== '.gitkeep')
}

export { REPO_OWNER, REPO_NAME }
