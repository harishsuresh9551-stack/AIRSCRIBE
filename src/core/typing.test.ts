import { expect, it } from 'vitest'
import { correctClosingWord, replaceSelection, suggestions } from './typing'

it('predicts words for a prefix and proposes next words after a space', () => {
  expect(suggestions('hel')).toContain('hello')
  expect(suggestions('Hello ')).toContain('world')
  expect(suggestions('Teh')[0]).toBe('The')
})

it('corrects supported typos while preserving case, punctuation and the trailing selection', () => {
  expect(correctClosingWord('I recieved it!')).toBe('I recieved it!')
  expect(correctClosingWord('TEH.')).toBe('THE.')
  expect(replaceSelection('tehXYZworld', 3, 6, ' ', true)).toEqual({ text: 'the world', caret: 4 })
  expect(replaceSelection('teh', 3, 3, ' ', false).text).toBe('teh ')
})
