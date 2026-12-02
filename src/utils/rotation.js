/**
 * Rotation queue helpers.
 *
 * There is no calendar in this model. Who presents next is derived from a single
 * pointer (state.currentIndex) into the fixed `rotation` array. Pausing freezes
 * the pointer; advancing moves it by exactly one position.
 */

/** Keep an index inside [0, length). */
export function normalizeIndex(index, length) {
  if (!length) return 0
  return ((index % length) + length) % length
}

/** Move one step forward and report whether the queue wrapped to a new round. */
export function advanceIndex(index, length) {
  const next = normalizeIndex(index + 1, length)
  return { index: next, wrapped: length > 0 && index === length - 1 }
}

/** Resolve a member id at a given position in the rotation. */
export function memberIdAt(rotation, index) {
  if (!rotation.length) return null
  return rotation[normalizeIndex(index, rotation.length)]
}

/** Human readable name, falling back to the raw id (never to an invented value). */
export function memberName(members, id) {
  const found = members.find((m) => m.id === id)
  return found ? found.name : id || 'Unassigned'
}

/**
 * Build the queue view used by the UI.
 *
 * "Earlier in queue" is derived purely from the pointer position — it says
 * where a member sits relative to the current turn, not that a talk was
 * recorded. That distinction matters when the pointer is calibrated by hand
 * after a stretch of unrecorded meetings.
 */
export function buildQueue(members, rotation, state) {
  const current = normalizeIndex(state.currentIndex, rotation.length)
  const next = rotation.length ? advanceIndex(current, rotation.length).index : 0

  return rotation.map((id, index) => ({
    id,
    index,
    position: index + 1,
    name: memberName(members, id),
    isCurrent: index === current,
    isNext: rotation.length > 1 && index === next,
    isEarlier: index < current,
  }))
}

/** Short label used in the activity feed. */
export function activityLabel(type) {
  return {
    completed: 'Presentation finished',
    skipped: 'Turn skipped',
    pause: 'Meetings paused',
    resume: 'Meetings resumed',
    calibrate: 'Pointer recalibrated',
    membership: 'Member added',
    undo: 'Last action undone',
  }[type] || type
}
