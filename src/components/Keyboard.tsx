import { useEffect, useRef, useState } from 'react'
import {
  ArrowBigUp,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  CaseUpper,
  CircleCheck,
  Clipboard,
  Delete,
  Keyboard as KeyboardIcon,
  MessageSquareText,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react'
import type { Preferences } from '../core/preferences'
import { correctClosingWord, replaceSelection, stepCaret, suggestions } from '../core/typing'

const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const symbols = ['1234567890', '!@#$%^&*()-_+=', '[]{}<>`~|\\:;"\',.?/']

interface Props {
  preferences: Preferences
  setPreferences: (patch: Partial<Preferences>) => void
  text: string
  setText: (text: string) => void
  onTyped: (amount: number) => void
  notify: (message: string) => void
  confirm: (title: string, action: () => void) => void
  variant?: 'panel' | 'floating'
  onPlaceText?: (text: string) => void
  placingText?: boolean
}

export function KeyboardPanel({
  preferences,
  setPreferences,
  text,
  setText,
  onTyped,
  notify,
  confirm,
  variant = 'panel',
  onPlaceText,
  placingText = false,
}: Props) {
  const input = useRef<HTMLTextAreaElement>(null)
  const cursor = useRef({ start: text.length, end: text.length })
  const audio = useRef<AudioContext | null>(null)
  const [shift, setShift] = useState(false)
  const [caps, setCaps] = useState(false)
  const [symbol, setSymbol] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(true)
  const [pressed, setPressed] = useState('')
  const pressedTimer = useRef<number | undefined>(undefined)
  const [suggestionCaret, setSuggestionCaret] = useState(text.length)

  useEffect(() => {
    const clampedStart = Math.min(cursor.current.start, text.length)
    const clampedEnd = Math.min(cursor.current.end, text.length)
    cursor.current = { start: clampedStart, end: clampedEnd }
    setSuggestionCaret((previous) => Math.min(previous, text.length))
  }, [text])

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
        const from = start === end ? stepCaret(text, start, -1) : start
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
        placeCaret(start === end ? stepCaret(text, start, -1) : start)
        break
      case 'right':
        placeCaret(start === end ? stepCaret(text, end, 1) : end)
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
  const headingId = variant === 'floating' ? 'ar-keyboard-title' : 'keyboard-title'
  return (
    <section
      className={`panel keyboard-panel ${variant === 'floating' ? 'ar-keyboard-panel' : ''}`}
      aria-labelledby={headingId}
    >
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon violet">
            <KeyboardIcon />
          </span>
          <div>
            <h2 id={headingId}>Virtual Keyboard</h2>
            <span className="panel-subtitle">(Gesture Typing)</span>
          </div>
        </div>
        <div className="typing-controls">
          <button
            type="button"
            className="subtle-button typing-chip"
            aria-pressed={preferences.predictive}
            onClick={() => setPreferences({ predictive: !preferences.predictive })}
          >
            <Sparkles /> Predictive Text
          </button>
          <button
            type="button"
            className="subtle-button typing-chip"
            aria-pressed={preferences.autocorrect}
            onClick={() => setPreferences({ autocorrect: !preferences.autocorrect })}
          >
            <CircleCheck /> Auto-Correct
          </button>
          <button
            type="button"
            className="subtle-button typing-chip"
            aria-pressed={preferences.predictive && showSuggestions}
            onClick={() => {
              if (!preferences.predictive) {
                setPreferences({ predictive: true })
                setShowSuggestions(true)
              } else setShowSuggestions(!showSuggestions)
            }}
          >
            <MessageSquareText /> Word Suggestion
          </button>
        </div>
        <div className="flex items-center gap-2">
          {onPlaceText && (
            <button
              className={`subtle-button typing-chip ${placingText ? 'chip-placing' : ''}`}
              type="button"
              disabled={!text.trim()}
              title="Click or pinch anywhere on the AR canvas to position typed text"
              aria-pressed={placingText}
              onClick={() => onPlaceText(text)}
            >
              <Type />
              <span>{placingText ? 'Tap Canvas…' : 'Place on AR'}</span>
            </button>
          )}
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
      <div className="composition-row">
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
        {preferences.predictive && showSuggestions && (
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
          </div>
        )}
      </div>
      <div
        className={`keys ${symbol ? 'keys-symbols' : ''}`}
        aria-label={symbol ? 'Number and symbol keyboard' : 'QWERTY keyboard'}
      >
        {(symbol ? symbols : rows).map((row, rowIndex) => (
          <div className={`key-row key-row-${rowIndex}`} key={rowIndex}>
            {!symbol &&
              rowIndex === 1 &&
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
            {!symbol &&
              rowIndex === 2 &&
              button(
                <>
                  <ArrowBigUp />
                </>,
                'shift',
                'key-wide',
                shift,
                'Shift',
              )}
            {Array.from(row).map((key, index) => {
              const output = !symbol && shift !== caps ? key.toUpperCase() : key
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
                  <span>{symbol ? output : output.toUpperCase()}</span>
                </button>
              )
            })}
            {rowIndex === 2 && button(<Delete />, 'backspace', 'key-wide', false, 'Backspace')}
          </div>
        ))}
        <div className="key-row key-bottom">
          {button(symbol ? 'ABC' : '123', 'symbol', 'key-meta', symbol, 'Toggle symbols')}
          {button(<ArrowLeft />, 'left', 'key-meta', false, 'Move caret left')}
          {button(<ArrowRight />, 'right', 'key-meta', false, 'Move caret right')}
          {button('Space', ' ', 'key-space', false, 'Space')}
          {button(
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
      </div>
    </section>
  )
}
