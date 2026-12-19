// Opus M2: showTarget reveals a target that is not mounted or not visible through the revealer of the longest
// matching prefix, waits for the box to register again (up to about 1 s), then scrolls and focuses it. A target
// that is inside [hidden] or has no client rects counts as not visible: the header offers Show and Insert waits.
// The microphone and relay client are fakes; invented words only.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { BoxDictation } from './BoxDictation'
import { useDictationRevealer } from './dictationBar'
import { barNow, harnessTree, resetSpeech, speech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const BOX_KEY = 'diary:1:order'
const LABEL = 'Order note'

const DiaryBox = () => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea
        aria-label="box-Order note"
        ref={ref}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey={BOX_KEY} label={LABEL} />
    </>
  )
}

const calls: string[] = []
const scrolls: Element[] = []
const onShowTarget = vi.fn()

interface PanelProps {
  revealResult?: boolean
  revealDelayMs?: number
  mountLater?: boolean
}

// A panel that folds its box away (unmounts it) or marks it [hidden]; two revealers are registered so the
// longest matching prefix can be told apart from the shorter one.
const Panel = ({ revealResult = true, revealDelayMs = 0, mountLater = false }: PanelProps) => {
  const [mounted, setMounted] = useState(true)
  const [hidden, setHidden] = useState(false)
  const reveal = (): boolean => {
    if (!revealResult) return false
    if (revealDelayMs > 0) {
      globalThis.setTimeout(() => {
        setHidden(false)
        setMounted(true)
      }, revealDelayMs)
    } else if (!mountLater) {
      setHidden(false)
      setMounted(true)
    }
    return true
  }
  useDictationRevealer('diary:', (key) => {
    calls.push(`short:${key}`)
    return false
  })
  useDictationRevealer('diary:1:', (key) => {
    calls.push(`long:${key}`)
    return reveal()
  })
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          setMounted(false)
        }}
      >
        Fold panel
      </button>
      <button
        type="button"
        onClick={() => {
          setHidden(true)
        }}
      >
        Hide panel
      </button>
      <button
        type="button"
        onClick={() => {
          setMounted(true)
        }}
      >
        Mount box
      </button>
      <div hidden={hidden}>{mounted ? <DiaryBox /> : null}</div>
    </div>
  )
}

const focusBox = (): HTMLTextAreaElement => {
  const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
  fireEvent.focus(box)
  return box
}

const clickInAct = async (name: string | RegExp): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

const dictateKept = async (text = 'kept words'): Promise<void> => {
  speech.autoText = text
  focusBox()
  await clickInAct('Dictate')
  await act(async () => {
    speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 4000 })
    await flush()
  })
  await clickInAct('Stop')
}

beforeEach(() => {
  resetSpeech()
  calls.length = 0
  scrolls.length = 0
  onShowTarget.mockClear()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
  ;(Element.prototype as unknown as { scrollIntoView: (this: Element) => void }).scrollIntoView = function scrollIntoView() {
    scrolls.push(this)
  }
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView
})

describe('showTarget and the revealer', () => {
  it('reveals an unmounted box through the longest matching prefix, waits for it, then scrolls and focuses it', async () => {
    expect(screen.queryByText('Show Order note')).toBeNull()
    render(harnessTree({ onShowTarget, children: <Panel /> }))
    await dictateKept()
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('kept words')

    await clickInAct('Fold panel')
    expect(screen.queryByLabelText('box-Order note')).toBeNull()
    // Not mounted: the header offers Show and Insert waits.
    const show = screen.getByRole('button', { name: 'Show Order note' })
    expect(barNow().target?.visible).toBe(false)
    expect(screen.getByRole('button', { name: 'Insert into Order note' })).toBeDisabled()

    scrolls.length = 0
    await act(async () => {
      fireEvent.click(show)
      await flush()
    })
    expect(onShowTarget).toHaveBeenCalledWith(undefined, BOX_KEY)
    // Only the longest matching prefix was called.
    expect(calls).toEqual([`long:${BOX_KEY}`])
    expect(screen.getByLabelText('box-Order note')).toBeInTheDocument()
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    expect(document.activeElement).toBe(box)
    expect(scrolls).toContain(box)
    expect(screen.getByRole('button', { name: 'Insert into Order note' })).not.toBeDisabled()
    await clickInAct('Insert into Order note')
    expect(box.value).toBe('kept words')
  })

  it('treats a box inside [hidden] as not visible: Show is offered, Insert waits, and Show reveals it', async () => {
    const view = render(harnessTree({ onShowTarget, children: <Panel /> }))
    await dictateKept()
    expect(screen.getByRole('button', { name: 'Insert into Order note' })).not.toBeDisabled()

    await clickInAct('Hide panel')
    // The provider sees the change on its next render, as in the workspace when the view switches.
    await act(async () => {
      view.rerender(harnessTree({ onShowTarget, children: <Panel /> }))
      await flush()
    })
    // Still mounted under [hidden]: it must count as not visible for the header and for Insert.
    expect(screen.getByLabelText('box-Order note')).toBeInTheDocument()
    expect(barNow().target?.visible).toBe(false)
    expect(screen.getByRole('button', { name: 'Insert into Order note' })).toBeDisabled()

    scrolls.length = 0
    const show = screen.getByRole('button', { name: 'Show Order note' })
    await act(async () => {
      fireEvent.click(show)
      await flush()
    })
    expect(calls).toEqual([`long:${BOX_KEY}`])
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    expect(box.closest('[hidden]')).toBeNull()
    expect(document.activeElement).toBe(box)
    expect(scrolls).toContain(box)
    expect(screen.getByRole('button', { name: 'Insert into Order note' })).not.toBeDisabled()
  })

  it('counts a box with no client rects as not visible when the page has layout', async () => {
    // jsdom has no layout; pretend the page does and this box has no rect, as display:none would.
    vi.spyOn(document.documentElement, 'getClientRects').mockReturnValue([
      { width: 10, height: 10 },
    ] as unknown as DOMRectList)
    const view = render(harnessTree({ onShowTarget, children: <Panel /> }))
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    const rectSpy = vi.spyOn(box, 'getClientRects').mockReturnValue([] as unknown as DOMRectList)
    fireEvent.focus(box)
    expect(barNow().target?.visible).toBe(false)
    expect(screen.getByRole('button', { name: 'Show Order note' })).toBeInTheDocument()
    expect(screen.queryByText('Dictate into Order note')).toBeNull()

    // Given a rect again, the box counts as visible on the next render.
    rectSpy.mockReturnValue([{ width: 100, height: 20 }] as unknown as DOMRectList)
    await act(async () => {
      view.rerender(harnessTree({ onShowTarget, children: <Panel /> }))
      await flush()
    })
    expect(barNow().target?.visible).toBe(true)
    expect(screen.getByText('Dictate into Order note')).toBeInTheDocument()
  })

  it('waits for a box that registers a little after the revealer says it will open', async () => {
    vi.useFakeTimers()
    render(harnessTree({ onShowTarget, children: <Panel revealDelayMs={30} /> }))
    focusBox()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Fold panel' }))
      await flush()
    })
    expect(screen.queryByLabelText('box-Order note')).toBeNull()
    scrolls.length = 0
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show Order note' }))
      await flush()
    })
    expect(calls).toEqual([`long:${BOX_KEY}`])
    // Not there yet: the provider waits up to about a second.
    expect(screen.queryByLabelText('box-Order note')).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(40)
      await flush()
    })
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    expect(document.activeElement).toBe(box)
    expect(scrolls).toContain(box)
  })

  it('gives up after about a second and does not focus a box that mounts later', async () => {
    vi.useFakeTimers()
    render(harnessTree({ onShowTarget, children: <Panel mountLater /> }))
    focusBox()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Fold panel' }))
      await flush()
    })
    scrolls.length = 0
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show Order note' }))
      await flush()
    })
    expect(calls).toEqual([`long:${BOX_KEY}`])
    await act(async () => {
      vi.advanceTimersByTime(1100)
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mount box' }))
      await flush()
    })
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    expect(document.activeElement).not.toBe(box)
    expect(scrolls).not.toContain(box)
  })

  it('does nothing more when the revealer says the item is gone', async () => {
    render(harnessTree({ onShowTarget, children: <Panel revealResult={false} /> }))
    focusBox()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Fold panel' }))
      await flush()
    })
    scrolls.length = 0
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show Order note' }))
      await flush()
    })
    expect(calls.at(-1)).toBe(`long:${BOX_KEY}`)
    expect(screen.queryByLabelText('box-Order note')).toBeNull()
    expect(scrolls).toHaveLength(0)
  })

  it('asks every container that shares a prefix, so a card mounted before the last one can still reveal its box', async () => {
    // QR N1: each section card registers 'paragraph:'-style prefixes; here the card holding the box registers
    // first and an unrelated card with the same prefix registers after it.
    const Other = () => {
      useDictationRevealer('diary:1:', (key) => {
        calls.push(`other:${key}`)
        return false
      })
      return null
    }
    render(
      harnessTree({
        onShowTarget,
        children: (
          <>
            <Panel />
            <Other />
          </>
        ),
      }),
    )
    await dictateKept()
    await clickInAct('Fold panel')
    expect(screen.queryByLabelText('box-Order note')).toBeNull()
    await clickInAct('Show Order note')
    expect(calls).toContain(`long:${BOX_KEY}`)
    expect(calls).not.toContain(`short:${BOX_KEY}`)
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    expect(document.activeElement).toBe(box)
  })

  it('checks the target is on screen at Insert time: a child-only fold is revealed first and the review waits until the box is shown and focused', async () => {
    const hiddenAtWrite: boolean[] = []
    let revealed = 0
    const FoldedBox = () => {
      const [value, setValue] = useState('')
      const [folded, setFolded] = useState(false)
      const ref = useRef<HTMLTextAreaElement | null>(null)
      const onChange = (next: string): void => {
        hiddenAtWrite.push(ref.current === null ? true : ref.current.closest('[hidden]') !== null)
        setValue(next)
      }
      useDictationRevealer('diary:1:', () => {
        revealed += 1
        setFolded(false)
        return true
      })
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setFolded(true)
            }}
          >
            Fold box
          </button>
          <div hidden={folded}>
            <textarea
              aria-label="box-Order note"
              ref={ref}
              value={value}
              onChange={(event) => onChange(event.target.value)}
            />
          </div>
          <BoxDictation boxRef={ref} value={value} onChange={onChange} boxKey={BOX_KEY} label={LABEL} />
        </>
      )
    }
    render(harnessTree({ children: <FoldedBox /> }))
    await dictateKept()
    expect(screen.getByRole('button', { name: 'Insert into Order note' })).not.toBeDisabled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Fold box' }))
      await flush()
    })
    // Only the child rendered: the provider's cached answer still says the box is visible.
    expect(screen.getByLabelText('box-Order note').closest('[hidden]')).not.toBeNull()
    expect(barNow().target?.visible).toBe(true)

    await act(async () => {
      barNow().insert()
      await flush()
    })
    expect(revealed).toBe(1)
    expect(screen.getByLabelText('box-Order note').closest('[hidden]')).toBeNull()
    // Written only after the box was shown and focused, never into the folded box.
    expect(hiddenAtWrite).toEqual([false])
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    expect(box.value).toBe('kept words')
    expect(document.activeElement).toBe(box)
    expect(barNow().text).toBe('')
    expect(barNow().phase).toBe('idle')
  })

  it('focuses the box from Show when the workspace callback reveals it and no revealer opens it', async () => {
    const onShowTarget = vi.fn()
    let showBox: ((next: boolean) => void) | null = null
    const Workspace = () => {
      const [shown, setShown] = useState(true)
      showBox = setShown
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setShown(false)
            }}
          >
            Fold away
          </button>
          {shown ? <DiaryBox /> : null}
        </>
      )
    }
    const navigate = (tab: string | undefined, boxKey: string): void => {
      onShowTarget(tab, boxKey)
      showBox?.(true)
    }
    render(harnessTree({ onShowTarget: navigate, children: <Workspace /> }))
    await dictateKept()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Fold away' }))
      await flush()
    })
    expect(screen.queryByLabelText('box-Order note')).toBeNull()

    scrolls.length = 0
    ;(document.activeElement as HTMLElement | null)?.blur()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show Order note' }))
      await flush()
    })
    expect(onShowTarget).toHaveBeenCalledWith(undefined, BOX_KEY)
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    expect(document.activeElement).toBe(box)
    expect(scrolls).toContain(box)
  })

  it('expires a deferred Insert when the revealed box never takes focus and keeps the review text', async () => {
    vi.useFakeTimers()
    const StuckBox = () => {
      const [value, setValue] = useState('')
      const ref = useRef<HTMLTextAreaElement | null>(null)
      const wrapRef = useRef<HTMLDivElement | null>(null)
      useDictationRevealer('diary:1:', () => {
        wrapRef.current?.removeAttribute('hidden')
        return true
      })
      return (
        <>
          <button
            type="button"
            onClick={() => {
              wrapRef.current?.setAttribute('hidden', '')
            }}
          >
            Hide box
          </button>
          <div ref={wrapRef}>
            <textarea
              aria-label="box-Order note"
              ref={ref}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
          <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey={BOX_KEY} label={LABEL} />
        </>
      )
    }
    render(harnessTree({ children: <StuckBox /> }))
    await dictateKept('kept words')
    expect(barNow().text).toBe('kept words')
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    const focusSpy = vi.spyOn(box, 'focus').mockImplementation(() => undefined)
    await clickInAct('Hide box')
    expect(box.closest('[hidden]')).not.toBeNull()

    await act(async () => {
      barNow().insert()
      await flush()
    })
    // The revealer showed the box in the same turn, so Insert went down the immediate path, but focus did not land.
    expect(box.closest('[hidden]')).toBeNull()
    expect(focusSpy).toHaveBeenCalled()
    expect(document.activeElement).not.toBe(box)
    expect(box.value).toBe('')

    await act(async () => {
      vi.advanceTimersByTime(2100)
      await flush()
    })
    await act(async () => {
      fireEvent.focus(box)
      await flush()
    })
    expect(box.value).toBe('')
    expect(barNow().text).toBe('kept words')
    expect(barNow().phase).toBe('review')
  })

  it('leaves the review intact and says the box is unavailable when Insert cannot reveal a hidden box', async () => {
    const BlindBox = () => {
      const [value, setValue] = useState('')
      const [hidden, setHidden] = useState(false)
      const ref = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setHidden(true)
            }}
          >
            Hide box
          </button>
          <button
            type="button"
            onClick={() => {
              setHidden(false)
            }}
          >
            Show box
          </button>
          <div hidden={hidden}>
            <textarea
              aria-label="box-Order note"
              ref={ref}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
          <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey={BOX_KEY} label={LABEL} />
        </>
      )
    }
    render(harnessTree({ children: <BlindBox /> }))
    await dictateKept('kept words')
    const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
    await clickInAct('Hide box')
    expect(box.closest('[hidden]')).not.toBeNull()

    await act(async () => {
      barNow().insert()
      await flush()
    })
    expect(box.value).toBe('')
    expect(barNow().text).toBe('kept words')
    expect(barNow().phase).toBe('review')
    expect(barNow().errorText).toBe('This box is unavailable right now.')

    await clickInAct('Show box')
    await act(async () => {
      barNow().insert()
      await flush()
    })
    expect(box.value).toBe('kept words')
    expect(barNow().text).toBe('')
    expect(barNow().errorText).toBeNull()
  })

  it('falls through a revealer that declines first and opens the box in both registration orders', async () => {
    const Decline = () => {
      useDictationRevealer('diary:1:', (key) => {
        calls.push(`decline:${key}`)
        return false
      })
      return null
    }
    for (const decliningFirst of [true, false]) {
      calls.length = 0
      scrolls.length = 0
      const view = render(
        harnessTree({
          onShowTarget,
          children: decliningFirst ? (
            <>
              <Decline />
              <Panel />
            </>
          ) : (
            <>
              <Panel />
              <Decline />
            </>
          ),
        }),
      )
      await dictateKept()
      await clickInAct('Fold panel')
      expect(screen.queryByLabelText('box-Order note')).toBeNull()
      await clickInAct('Show Order note')
      expect(calls).toContain(`long:${BOX_KEY}`)
      if (decliningFirst) {
        // The first revealer for the longest prefix declined; the later one for the same prefix opened it.
        expect(calls).toContain(`decline:${BOX_KEY}`)
        expect(calls.indexOf(`decline:${BOX_KEY}`)).toBeLessThan(calls.indexOf(`long:${BOX_KEY}`))
      }
      const box = screen.getByLabelText('box-Order note') as HTMLTextAreaElement
      expect(document.activeElement).toBe(box)
      expect(scrolls).toContain(box)
      view.unmount()
    }
  })
})
