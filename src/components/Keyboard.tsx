import { useEffect, useRef, useState } from 'react'
import {
  ArrowBigUp,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  CaseUpper,
  Clipboard,
  Delete,
  Keyboard as KeyboardIcon,
  Space,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { Preferences } from '../core/preferences'
import { correctClosingWord, replaceSelection, suggestions } from '../core/typing'

const rows = ['`1234567890-=', 'qwertyuiop[]\\', "asdfghjkl;'", 'zxcvbnm,./']
const shifted = ['~!@#$%^&*()_+', 'QWERTYUIOP{}|', 'ASDFGHJKL:"', 'ZXCVBNM<>?']
const symbols = ['1234567890', '!@#$%^&*()', '-_+=[]{}<>', '`~|\\:;"\',.?/']

interface Props {
  preferences: Preferences
  text: string
  setText: (text: string) => void
  onTyped: (amount: number) => void
  notify: (message: string) => void
  confirm: (title: string, action: () => void) => void
}

export function KeyboardPanel({ preferences, text, setText, onTyped, notify, confirm }: Props) {
  const input = useRef<HTMLTextAreaElement>(null)
  const cursor = useRef({ start: text.length, end: text.length })
  const audio = useRef<AudioContext | null>(null)
  const [shift, setShift] = useState(false)
  const [caps, setCaps] = useState(false)
  const [symbol, setSymbol] = useState(false)
  const [pressed, setPressed] = useState('')
  const pressedTimer = useRef<number | undefined>(undefined)
  const [suggestionCaret, setSuggestionCaret] = useState(text.length)

  useEffect(
    () => () => {
      window.clearTimeout(pressedTimer.current)
      void audio.current?.close().catch(() => {})
    },
    [],
  )

  const sound = () => {
    if (!preferences.sounds || !window.AudioContext) return
    try {
      const context = (audio.current ??= new AudioContext())
      void context.resume().catch(() => {})
      const tone = context.createOscillator(),
        volume = context.createGain()
      tone.type = 'triangle'
      tone.frequency.setValueAtTime(660, context.currentTime)
      volume.gain.setValueAtTime(0.045, context.currentTime)
      volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.065)
      tone.connect(volume).connect(context.destination)
      tone.start()
      tone.stop(context.currentTime + 0.07)
    } catch {
      /* Audio is optional. */
    }
  }

  const placeCaret = (caret: number) => {
    cursor.current = { start: caret, end: caret }
    setSuggestionCaret(caret)
    requestAnimationFrame(() => input.current?.setSelectionRange(caret, caret))
  }

  const rememberSelection = () => {
    if (!input.current) return
    cursor.current = { start: input.current.selectionStart, end: input.current.selectionEnd }
    setSuggestionCaret(cursor.current.start)
  }

  const update = (insertion: string, start = cursor.current.start, end = cursor.current.end) => {
    const result = replaceSelection(text, start, end, insertion, preferences.autocorrect)
    setText(result.text)
    placeCaret(result.caret)
    if (insertion) onTyped(Array.from(insertion).length)
  }

  const press = (key: string, id = key) => {
    sound()
    setPressed(id)
    window.clearTimeout(pressedTimer.current)
    pressedTimer.current = window.setTimeout(() => setPressed(''), 145)
    const { start, end } = cursor.current
    switch (key) {
      case 'backspace': {
        const previous = Array.from(text.slice(0, start)).at(-1)?.length ?? 0
        const from = start === end ? start - previous : start
        update('', from, end)
        break
      }
      case 'shift':
        setShift(!shift)
        break
      case 'caps':
        setCaps(!caps)
        break
      case 'symbol':
        setSymbol(!symbol)
        setShift(false)
        break
      case 'left':
        placeCaret(Math.max(0, start === end ? start - 1 : start))
        break
      case 'right':
        placeCaret(Math.min(text.length, start === end ? end + 1 : end))
        break
      default:
        update(key)
        if (shift) setShift(false)
    }
  }

  const copy = async () => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      notify('Text copied to clipboard.')
    } catch {
      const field = input.current
      if (!field) return
      field.focus()
      field.select()
      try {
        if (!document.execCommand('copy')) throw new Error('Clipboard unavailable')
        notify('Text copied to clipboard.')
      } catch {
        notify('Text selected. Use Ctrl+C or ⌘C to copy.')
      }
    }
  }

  const button = (label: React.ReactNode, action: string, wide = '', toggled = false, title?: string) => (
    <button
      className={`key ${wide} ${pressed === action ? 'key-pressed' : ''} ${toggled ? 'key-toggled' : ''}`}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={['caps', 'shift', 'symbol'].includes(action) ? toggled : undefined}
      data-gesture="key"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => press(action)}
    >
      {label}
    </button>
  )

  const suggestionList = suggestions(text.slice(0, suggestionCaret))
  return (
    <section className="panel keyboard-panel" aria-labelledby="keyboard-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon violet">
            <KeyboardIcon />
          </span>
          <div>
            <h2 id="keyboard-title">Virtual Keyboard</h2>
            <p>Gesture-enabled QWERTY</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="icon-button"
            type="button"
            onClick={() => void copy()}
            disabled={!text}
            title="Copy text"
            aria-label="Copy text"
          >
            <Clipboard />
          </button>
          <button
            className="icon-button danger-hover"
            type="button"
            disabled={!text}
            onClick={() =>
              confirm('Clear typed text?', () => {
                setText('')
                placeCaret(0)
              })
            }
            title="Clear text"
            aria-label="Clear text"
          >
            <Trash2 />
          </button>
        </div>
      </div>
      <div className="editor">
        <textarea
          ref={input}
          value={text}
          placeholder="Start typing with your gestures…"
          aria-label="Text output"
          spellCheck={false}
          onSelect={rememberSelection}
          onKeyUp={rememberSelection}
          onChange={(event) => {
            const native = event.nativeEvent as InputEvent
            const caret = event.target.selectionStart
            const raw = event.target.value
            const prefix = raw.slice(0, caret)
            const corrected =
              preferences.autocorrect && !native.isComposing && native.inputType === 'insertText'
                ? correctClosingWord(prefix)
                : prefix
            setText(corrected + raw.slice(caret))
            placeCaret(corrected.length)
            if (
              native.inputType === 'insertText' ||
              native.inputType === 'insertLineBreak' ||
              native.inputType === 'insertCompositionText'
            ) {
              onTyped(native.data ? Array.from(native.data).length : 1)
              sound()
            }
          }}
        />
        <span className="char-count">{Array.from(text).length} chars</span>
      </div>
      <div className="suggestions" aria-label="Predictive text suggestions">
        <Sparkles aria-hidden="true" />
        {suggestionList.length ? (
          suggestionList.map((word) => (
            <button
              key={word}
              type="button"
              title={`Insert ${word}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                const anchor = cursor.current.start
                const fragment = text.slice(0, anchor).match(/[a-z']+$/i)?.[0] ?? ''
                const remainder = text.slice(anchor).match(/^[a-z']+/i)?.[0] ?? ''
                update(
                  `${word} `,
                  anchor - fragment.length,
                  Math.max(cursor.current.end, anchor + remainder.length),
                )
              }}
            >
              {word}
            </button>
          ))
        ) : (
          <span>No suggestions</span>
        )}
        <span className="prediction-label">PREDICTIVE TEXT</span>
      </div>
      <div className="keys" aria-label="QWERTY keyboard">
        {(symbol ? symbols : rows).map((row, rowIndex) => (
          <div className={`key-row key-row-${rowIndex}`} key={rowIndex}>
            {rowIndex === 2 &&
              button(
                <>
                  <CaseUpper />
                  <span>Caps</span>
                </>,
                'caps',
                'key-wide',
                caps,
                'Caps Lock',
              )}
            {rowIndex === 3 &&
              button(
                <>
                  <ArrowBigUp />
                  <span>Shift</span>
                </>,
                'shift',
                'key-wide',
                shift,
                'Shift',
              )}
            {Array.from(row).map((key, index) => {
              const letter = /^[a-z]$/.test(key)
              const output = symbol
                ? key
                : letter
                  ? shift !== caps
                    ? key.toUpperCase()
                    : key
                  : shift
                    ? shifted[rowIndex][index]
                    : key
              const id = `${rowIndex}-${index}`
              return (
                <button
                  type="button"
                  key={id}
                  className={`key ${pressed === id ? 'key-pressed' : ''}`}
                  aria-label={output}
                  data-gesture="key"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => press(output, id)}
                >
                  {!symbol && rowIndex === 0 && <small>{shift ? key : shifted[0][index]}</small>}
                  <span>{letter ? output.toUpperCase() : output}</span>
                </button>
              )
            })}
            {rowIndex === 0 && button(<Delete />, 'backspace', 'key-wide', false, 'Backspace')}
            {rowIndex === 2 &&
              button(
                <>
                  <ArrowDownLeft />
                  <span>Enter</span>
                </>,
                '\n',
                'key-wide key-enter',
                false,
                'Enter',
              )}
          </div>
        ))}
        <div className="key-row key-bottom">
          {button(symbol ? 'ABC' : '?123', 'symbol', 'key-wide', symbol, 'Toggle symbols')}
          {button(
            <>
              <Space />
              <span>Space</span>
            </>,
            ' ',
            'key-space',
            false,
            'Space',
          )}
          {button(<ArrowLeft />, 'left', '', false, 'Move caret left')}
          {button(<ArrowRight />, 'right', '', false, 'Move caret right')}
        </div>
      </div>
    </section>
  )
}
