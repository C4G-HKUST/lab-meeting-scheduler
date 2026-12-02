<script setup>
import { ref, watch } from 'vue'
import { uploadFile } from '../composables/useGithubApi'
import { formatDate } from '../utils/dateUtils'

const props = defineProps({
  show: { type: Boolean, default: false },
  currentName: { type: String, default: '' },
  isLive: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['confirm', 'close'])

const title = ref('')
const note = ref('')
const file = ref(null)
const error = ref('')
const uploading = ref(false)
const fileInput = ref(null)

watch(
  () => props.show,
  (visible) => {
    if (visible) {
      title.value = ''
      note.value = ''
      file.value = null
      error.value = ''
      if (fileInput.value) fileInput.value.value = ''
    }
  }
)

function onSelect(event) {
  error.value = ''
  const picked = event.target.files?.[0] || null
  if (!picked) {
    file.value = null
    return
  }
  const ext = picked.name.split('.').pop().toLowerCase()
  if (!['pdf', 'ppt', 'pptx', 'key'].includes(ext)) {
    error.value = 'Please choose a PDF, PPT, PPTX or Keynote file.'
    event.target.value = ''
    file.value = null
    return
  }
  if (picked.size > 50 * 1024 * 1024) {
    error.value = 'The file must be smaller than 50 MB.'
    event.target.value = ''
    file.value = null
    return
  }
  file.value = picked
}

async function uploadSlides() {
  const picked = file.value
  if (!picked || !props.isLive) return []
  const ext = picked.name.split('.').pop().toLowerCase()
  const safeName = (props.currentName || 'unknown').replace(/\s+/g, '-').toLowerCase()
  const filename = `${formatDate(new Date())}_${safeName}.${ext}`
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(picked)
  })
  await uploadFile(filename, base64, `Upload slides: ${filename}`)
  return [`slides/${filename}`]
}

async function submit() {
  if (props.busy || uploading.value) return
  error.value = ''
  let files = []
  if (file.value && props.isLive) {
    uploading.value = true
    try {
      files = await uploadSlides()
    } catch (e) {
      error.value = `Slide upload failed: ${e.message}. You can continue without slides.`
      uploading.value = false
      return
    }
    uploading.value = false
  }
  emit('confirm', { title: title.value, note: note.value, files })
}

function continueWithout() {
  error.value = ''
  file.value = null
  if (fileInput.value) fileInput.value.value = ''
  emit('confirm', { title: title.value, note: note.value, files: [] })
}
</script>

<template>
  <div v-if="show" class="overlay" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <div class="dialog" role="dialog" aria-modal="true" aria-label="Finish this presentation">
      <div class="dialog-head">
        <h2>Finish &amp; advance</h2>
        <button class="icon-btn" type="button" aria-label="Close" @click="$emit('close')">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <p class="dialog-desc">
        Record <strong>{{ currentName }}</strong>'s talk and move the queue to the next person. All fields are optional.
      </p>

      <form @submit.prevent="submit">
        <div class="field-group">
          <label class="field-label" for="talk-title">Talk title (optional)</label>
          <input id="talk-title" v-model="title" class="input" type="text" placeholder="Paper or talk title" autocomplete="off" />
        </div>

        <div class="field-group">
          <label class="field-label" for="talk-note">Note (optional)</label>
          <input id="talk-note" v-model="note" class="input" type="text" placeholder="Anything worth recording in the log" autocomplete="off" />
        </div>

        <div v-if="isLive" class="field-group">
          <label class="field-label" for="talk-file">Slides (optional)</label>
          <div class="file-picker">
            <input id="talk-file" ref="fileInput" type="file" accept=".pdf,.ppt,.pptx,.key" @change="onSelect" />
          </div>
          <p class="hint">Slides are uploaded to the repository immediately, before the queue advances.</p>
        </div>
        <p v-else class="hint">Sign in to upload slides. In preview mode you can still record the title and advance the queue.</p>

        <p v-if="error" class="dialog-error">
          {{ error }}
          <button class="btn btn-ghost btn-sm" type="button" @click="continueWithout">Continue without slides</button>
        </p>

        <div class="dialog-actions">
          <button class="btn btn-outline" type="button" :disabled="busy || uploading" @click="$emit('close')">Cancel</button>
          <button class="btn btn-primary" type="submit" :disabled="busy || uploading">
            {{ uploading ? 'Uploading slides…' : busy ? 'Saving…' : 'Finish & advance' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
