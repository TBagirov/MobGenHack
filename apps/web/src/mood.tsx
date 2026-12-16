import { moodPreset, type MoodId } from '@iskra/contracts'

export function moodRootProps(mood?: MoodId) {
  const preset = moodPreset(mood)
  if (!preset) return {}
  return {
    'data-mood': preset.cssKey,
    'data-mood-label': preset.title,
  }
}

export function MoodNarrator({ mood }: { mood?: MoodId }) {
  const preset = moodPreset(mood)
  if (!preset) return null
  return (
    <p className="mood-narrator">
      <span className="sr">Настроение «{preset.title}». </span>
      {preset.narrator}
    </p>
  )
}
