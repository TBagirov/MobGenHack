import type { GameV3, WorldQuest } from '@iskra/contracts'

const hand = (
  <g>
    <path fill="#fff3dc" d="M5 31l9-8q3-3 7-1l8 3q4 2 1 6l-9-2 10 2 10-6q5-2 5 3L33 40H16l-5 4Z" />
    <path fill="#4ab7ae" d="M2 32l6-5 11 12-6 6Z" />
  </g>
)
const gem = <path fill="#fa7958" d="M24 3l10 9-10 10-10-10Z" />
const actions = {
  collect: {
    label: 'Взять',
    picture: <>{gem}{hand}</>,
  },
  deliver: {
    label: 'Передать',
    picture: <>
      <g transform="translate(0 13) scale(.66)">{hand}</g>
      <g transform="translate(48 35) scale(-.66)">{hand}</g>
      <g transform="translate(0 12)">{gem}</g>
    </>,
  },
  talk: {
    label: 'Поговорить',
    picture: <>
      <path fill="#fffef9" d="M14 6h20q10 0 10 10v10q0 10-10 10h-9L12 44l2-8Q4 36 4 26V16Q4 6 14 6Z" />
      {[14, 24, 34].map(x => <circle key={x} cx={x} cy="21" r="2" fill="currentColor" />)}
    </>,
  },
  build: {
    label: 'Построить',
    picture: <g transform="rotate(40 24 24)">
      <rect x="20" y="13" width="9" height="32" rx="3" fill="#ec9655" />
      <path fill="#aad9e6" d="M6 6h24q10 0 13 12l-12-3-3 5H17l-2-4-3 3H6Z" />
    </g>,
  },
  light: {
    label: 'Зажечь',
    picture: <>
      <path fill="#fffef9" d="M17 33q0-4-4-8a14 14 0 1 1 22 0q-4 4-4 8Z" />
      <path d="M18 38h12m-9 5h6M3 19h2m38 0h2M4 5l3 3m34 0 3-3M24 33V22l-5-5m5 5 5-5" />
    </>,
  },
  pattern: {
    label: 'Повторить узор',
    picture: <>
      <circle cx="12" cy="15" r="8" fill="#fb8265" />
      <path fill="#80cdee" d="M35 5l10 18H25Z" />
      <path fill="#76d5ae" d="M13 26l9 9-9 9-9-9Z" />
      <circle cx="36" cy="35" r="8" fill="#fb8265" />
    </>,
  },
}

export function questAction(game: GameV3, quest: WorldQuest) {
  switch (quest.type) {
    case 'build':
      return game.art === 'forest' && game.idea.goal === 'find' ? actions.light : actions.build
    case 'collect':
    case 'deliver':
    case 'pattern':
    case 'talk':
      return actions[quest.type]
    case 'escort':
    case 'catch':
    case 'maze':
      return undefined
  }
}
