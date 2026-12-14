const corrections: Record<string, string> = {
  teh: 'the',
  hte: 'the',
  adn: 'and',
  recieve: 'receive',
  thier: 'their',
  wierd: 'weird',
  definately: 'definitely',
  becuase: 'because',
  seperate: 'separate',
  freind: 'friend',
  tommorow: 'tomorrow',
  untill: 'until',
  dont: "don't",
  cant: "can't",
  im: "I'm",
  wont: "won't",
  adress: 'address',
  acheive: 'achieve',
}
const vocabulary =
  `the of and to in it is you that he was for on are with as I his they be at one have this from or had by word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them would write like so these her long make thing see him two has look more day go come could number sound no most people my over know water than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form much great think say help low line before turn cause same mean differ move right boy old too does tell sentence set three want air well also play small end put home read hand port large spell add even land here must high such follow act why ask change went light kind off need house picture try us again point mother world near build self earth head stand own page should country found answer learn still plant cover food sun four between state keep eye never last let thought city tree cross farm hard start might story saw far sea draw left late run while press close night real life few north book carry took music eat science room friend idea hello receive their weird definitely because separate tomorrow until don't can't I'm won't address achieve drawing typing gesture control keyboard camera canvas dashboard settings design digital paint create creative project note notes sketch good morning thanks thank amazing awesome beautiful better welcome sure you're today together session color marker purple pencil pixel practice pretty phone photo desktop developer destination tracker tracking personal people precision please progress`.split(
    /\s+/,
  )
const dictionary = [...new Set(vocabulary)]
const nextWords: Record<string, string[]> = {
  hello: ['world', 'there', 'everyone'],
  good: ['morning', 'night', 'idea'],
  thank: ['you', 'everyone', 'goodness'],
  i: ['am', 'can', 'think'],
  the: ['time', 'world', 'first'],
  '': ['Hello', 'I', 'The'],
}
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : undefined

export function stepCaret(text: string, caret: number, direction: -1 | 1) {
  const adjacent = direction === -1 ? caret - 1 : caret
  if (adjacent < 0 || adjacent >= text.length) return direction === -1 ? 0 : text.length
  const segment = graphemes?.segment(text).containing(adjacent)
  if (segment) return direction === -1 ? segment.index : segment.index + segment.segment.length
  const character = direction === -1 ? Array.from(text.slice(0, caret)).at(-1) : Array.from(text.slice(caret))[0]
  return caret + direction * (character?.length ?? 0)
}

function preserveCase(word: string, replacement: string) {
  if (word === word.toUpperCase()) return replacement.toUpperCase()
  if (/^[A-Z]/.test(word)) return replacement[0].toUpperCase() + replacement.slice(1)
  return replacement
}

export function correctClosingWord(text: string) {
  return text.replace(/([a-z]+)([\s.,!?;:])$/i, (match, word: string, ending: string) => {
    const correction = corrections[word.toLowerCase()]
    return correction ? preserveCase(word, correction) + ending : match
  })
}

export function suggestions(text: string) {
  const word = text.match(/[a-z']+$/i)?.[0]
  if (!word) {
    const previous =
      text
        .trimEnd()
        .match(/[a-z']+$/i)?.[0]
        .toLowerCase() ?? ''
    return nextWords[previous] ?? ['the', 'and', 'to']
  }
  const lower = word.toLowerCase()
  return [
    ...new Set(
      [
        corrections[lower],
        ...dictionary.filter((entry) => entry.toLowerCase().startsWith(lower) && entry.toLowerCase() !== lower),
      ].filter((entry): entry is string => Boolean(entry)),
    ),
  ]
    .slice(0, 3)
    .map((entry) => preserveCase(word, entry))
}

export function replaceSelection(
  text: string,
  start: number,
  end: number,
  insertion: string,
  autocorrect: boolean,
) {
  let prefix = text.slice(0, start) + insertion
  if (autocorrect && /^[\s.,!?;:]$/.test(insertion)) prefix = correctClosingWord(prefix)
  return { text: prefix + text.slice(end), caret: prefix.length }
}
