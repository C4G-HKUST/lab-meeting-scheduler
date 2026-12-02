/**
 * v1 (calendar-driven) -> v2 (state-driven) data normalisation.
 *
 * v1 assigned a presenter to every Wednesday starting from settings.startDate.
 * v2 keeps only a pointer into `rotation`. When reading a v1 file we derive the
 * pointer from the last recorded completed presentation, and keep every
 * completed entry as a presentation so no history or slides are lost.
 *
 * v1 `skippedDates` described skipped *calendar weeks*. They are intentionally
 * not migrated: v2 has no dates to skip, and a pause is now a global status.
 */

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function dayStamp(date) {
  return date ? `${date}T00:00:00.000Z` : null
}

export function normalizeSchedule(raw) {
  const source = clone(raw || {})
  const members = Array.isArray(source.members) ? source.members : []
  const rotation = Array.isArray(source.rotation) ? source.rotation : []

  // Already v2: fill in any missing fields without touching member order.
  if (source.state && Array.isArray(source.history)) {
    return {
      settings: {
        title: source.settings?.title || 'Group Meeting',
        meetingDay: source.settings?.meetingDay || 'wednesday',
      },
      members,
      rotation,
      state: {
        status: source.state.status === 'paused' ? 'paused' : 'active',
        currentIndex: Number.isInteger(source.state.currentIndex)
          ? Math.min(Math.max(source.state.currentIndex, 0), Math.max(rotation.length - 1, 0))
          : 0,
        round: Math.max(1, Number(source.state.round) || 1),
        pausedAt: source.state.pausedAt || null,
        pauseReason: source.state.pauseReason || '',
        updatedAt: source.state.updatedAt || null,
        updatedBy: source.state.updatedBy || '',
      },
      history: source.history,
      presentations: Array.isArray(source.presentations) ? source.presentations : [],
    }
  }

  // v1 migration.
  const completed = (Array.isArray(source.schedule) ? source.schedule : [])
    .filter((entry) => entry.status === 'completed' && entry.presenterId)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))

  const length = rotation.length
  const history = completed.map((entry, i) => {
    const rawIndex = rotation.indexOf(entry.presenterId)
    return {
      id: `legacy-${entry.date}-${i}`,
      at: dayStamp(entry.date),
      type: 'completed',
      memberId: entry.presenterId,
      index: rawIndex >= 0 ? rawIndex : 0,
      round: length ? Math.floor(i / length) + 1 : 1,
      note: `Migrated from the v1 schedule: presentation on ${entry.date}.`,
      title: entry.title || '',
      files: entry.files || [],
    }
  })

  const presentations = completed.map((entry, i) => ({
    id: `legacy-${entry.date}-${i}`,
    presenterId: entry.presenterId,
    presentedAt: entry.date,
    title: entry.title || '',
    files: entry.files || [],
  }))

  const last = completed[completed.length - 1]
  const lastIndex = last ? rotation.indexOf(last.presenterId) : -1
  const currentIndex = lastIndex >= 0 && length ? (lastIndex + 1) % length : 0

  return {
    settings: {
      title: source.settings?.title || 'Group Meeting',
      meetingDay: source.settings?.meetingDay || 'wednesday',
    },
    members,
    rotation,
    state: {
      status: 'active',
      currentIndex,
      round: length ? Math.floor(completed.length / length) + 1 : 1,
      pausedAt: null,
      pauseReason: '',
      updatedAt: dayStamp(last?.date),
      updatedBy: 'migrated-from-v1',
    },
    history,
    presentations,
  }
}
