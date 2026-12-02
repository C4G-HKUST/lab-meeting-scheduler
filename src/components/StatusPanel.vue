<script setup>
import { formatDateTime } from '../utils/dateUtils'

defineProps({
  isPaused: { type: Boolean, default: false },
  currentName: { type: String, default: '—' },
  nextName: { type: String, default: '—' },
  position: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  round: { type: Number, default: 1 },
  pauseReason: { type: String, default: '' },
  pausedAt: { type: String, default: null },
  canUndo: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
})
defineEmits(['complete', 'skip', 'pause', 'resume', 'undo'])
</script>

<template>
  <section id="status" class="card status-panel" :class="{ 'is-paused': isPaused }" aria-labelledby="status-heading">
    <div class="status-accent" aria-hidden="true"></div>

    <div class="status-body">
      <div>
        <p id="status-heading" class="status-kicker" :class="isPaused ? 'status-paused' : 'status-running'">
          <span class="status-pill" aria-hidden="true"></span>
          {{ isPaused ? 'Meetings paused' : 'Meetings running' }}
        </p>

        <p class="status-label">{{ isPaused ? 'Still up when we resume' : 'Now presenting' }}</p>
        <p class="status-name">{{ currentName }}</p>

        <p class="status-sub mono">
          Position {{ position }} of {{ total }}
          <span class="sep" aria-hidden="true">·</span>
          Round {{ round }}
        </p>

        <div v-if="isPaused" class="status-pause-note">
          <strong>The queue is frozen.</strong>
          No one is skipped while paused, and resuming keeps {{ currentName }} as the presenter.
          <template v-if="pausedAt"> Paused {{ formatDateTime(pausedAt) }}.</template>
          <template v-if="pauseReason"> Reason: {{ pauseReason }}.</template>
        </div>
      </div>

      <div class="status-side">
        <div>
          <p class="side-item-label">Up next</p>
          <p class="side-item-value">{{ nextName }}</p>
          <p class="side-item-hint">After this turn advances</p>
        </div>
      </div>
    </div>

    <div class="status-actions">
      <button
        class="btn btn-primary btn-lg"
        :disabled="isPaused || saving"
        :title="isPaused ? 'Resume meetings first' : 'Record this presentation and move to the next person'"
        @click="$emit('complete')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
        Finish &amp; advance
      </button>

      <button
        class="btn btn-outline btn-lg"
        :disabled="isPaused || saving"
        :title="isPaused ? 'Resume meetings first' : 'Move the queue on without recording a presentation'"
        @click="$emit('skip')"
      >
        Skip this turn
      </button>

      <button v-if="!isPaused" class="btn btn-warn btn-lg" :disabled="saving" @click="$emit('pause')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M8 5v14M16 5v14" />
        </svg>
        Pause meetings
      </button>
      <button v-else class="btn btn-primary btn-lg" :disabled="saving" @click="$emit('resume')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 5l11 7-11 7V5z" />
        </svg>
        Resume meetings
      </button>

      <span class="spacer" aria-hidden="true"></span>

      <button class="btn btn-ghost btn-sm" :disabled="!canUndo || saving" @click="$emit('undo')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />
        </svg>
        Undo last action
      </button>
    </div>

    <p class="status-hint">
      No calendar dates are assigned to anyone. The queue decides who presents; pausing freezes it, and every action is saved immediately.
    </p>
  </section>
</template>
