// One quiet line, "Typing in Hindi", over the Hindi typing switches. It is open at first only when the draft's
// language is Hindi, and the advocate's open or closed choice is remembered per account on this browser.
import { useState } from 'react'
import type { FC, ReactNode } from 'react'
import type { T } from '../../contractNext'
import { safeStorage } from '../../auth/safeStorage'
import { Fold } from '../../ui/Fold'

/** Every account's choice lives under this prefix followed by the account key. */
export const HINDI_TYPING_OPEN_PREFIX = 'arzi.hindiTypingOpen.'

/** The localStorage key of one account's open or closed choice. */
export const hindiTypingOpenKey = (accountKey: string | null | undefined): string =>
  `${HINDI_TYPING_OPEN_PREFIX}${encodeURIComponent(accountKey ?? '')}`

export interface HindiTypingGroupProps {
  t: T
  /** The draft's language: the line is open at first only for a Hindi draft. */
  draftLanguage?: string
  /** The signed-in account: each account remembers its own open or closed choice. */
  accountKey?: string | null
  children: ReactNode
}

export const HindiTypingGroup: FC<HindiTypingGroupProps> = (props) => (
  <HindiTypingGroupForAccount key={hindiTypingOpenKey(props.accountKey)} {...props} />
)

const savedChoice = (accountKey: string | null | undefined): boolean | null => {
  try {
    const saved = safeStorage('local').getItem(hindiTypingOpenKey(accountKey))
    if (saved === 'open') return true
    if (saved === 'closed') return false
  } catch {
    // A browser that refuses storage reads as the first time.
  }
  return null
}

const HindiTypingGroupForAccount: FC<HindiTypingGroupProps> = ({ t, draftLanguage, accountKey, children }) => {
  const [chosen, setChosen] = useState<boolean | null>(() => savedChoice(accountKey))
  // No saved or made choice yet: the line follows the draft's language, so a Hindi draft arriving later opens it.
  const open = chosen === null ? draftLanguage === 'hi' : chosen
  return (
    <Fold
      title={t('hindi.typing.title')}
      level={2}
      open={open}
      onToggle={(next) => {
        setChosen(next)
        try {
          safeStorage('local').setItem(hindiTypingOpenKey(accountKey), next ? 'open' : 'closed')
        } catch {
          // The choice lasts for this page only.
        }
      }}
    >
      {children}
    </Fold>
  )
}
