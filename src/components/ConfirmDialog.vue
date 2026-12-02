<script setup>
import { ref, watch, nextTick } from 'vue'

const props = defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: 'Confirm' },
  description: { type: String, default: '' },
  confirmLabel: { type: String, default: 'Confirm' },
  tone: { type: String, default: 'primary' }, // primary | warn
  showNote: { type: Boolean, default: false },
  noteLabel: { type: String, default: 'Note (optional)' },
  notePlaceholder: { type: String, default: '' },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['confirm', 'close'])

const note = ref('')
const confirmBtn = ref(null)

watch(
  () => props.show,
  (visible) => {
    if (visible) {
      note.value = ''
      nextTick(() => confirmBtn.value?.focus())
    }
  }
)

function submit() {
  if (props.busy) return
  emit('confirm', note.value.trim())
}
</script>

<template>
  <div v-if="show" class="overlay" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <div class="dialog" role="dialog" aria-modal="true" :aria-label="title">
      <div class="dialog-head">
        <h2>{{ title }}</h2>
        <button class="icon-btn" type="button" aria-label="Close" @click="$emit('close')">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <p class="dialog-desc">{{ description }}</p>

      <form @submit.prevent="submit">
        <div v-if="showNote" class="field-group">
          <label class="field-label" for="confirm-note">{{ noteLabel }}</label>
          <input id="confirm-note" v-model="note" class="input" type="text" :placeholder="notePlaceholder" autocomplete="off" />
        </div>

        <div class="dialog-actions">
          <button class="btn btn-outline" type="button" :disabled="busy" @click="$emit('close')">Cancel</button>
          <button ref="confirmBtn" class="btn" :class="tone === 'warn' ? 'btn-warn' : 'btn-primary'" type="submit" :disabled="busy">
            {{ busy ? 'Working…' : confirmLabel }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
