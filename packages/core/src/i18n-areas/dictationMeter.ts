// Dictation minutes left today, shown in the usage meter on every view but the open draft. Every key starts with
// "dictation_meter.". The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const dictationMeterWords: UiCatalogue = {
  'dictation_meter.minutes_left': { en: '{minutes} minutes left today', hi: 'आज {minutes} मिनट शेष' },
  'dictation_meter.minute_left': { en: '{minutes} minute left today', hi: 'आज {minutes} मिनट शेष है' },
  'dictation_meter.less_than_a_minute': { en: 'Less than a minute left today', hi: 'आज एक मिनट से भी कम शेष' },
}
