import { isWorkshopBuild, type GameV3, type WorldQuest } from '@iskra/contracts'
import type { WorldState } from '@iskra/engine'

const hand = (
  <g>
    <path fill="#fff3dc" d="M5 31l9-8q3-3 7-1l8 3q4 2 1 6l-9-2 10 2 10-6q5-2 5 3L33 40H16l-5 4Z" />
    <path fill="#4ab7ae" d="M2 32l6-5 11 12-6 6Z" />
  </g>
)
const gem = <path fill="#fa7958" d="M24 3l10 9-10 10-10-10Z" />
const actions = {
  cross: {
    label: 'Пройти по тропе',
    picture: <><path fill="#fff3dc" d="M5 18h21V7l18 17-18 17V30H5Z" /></>,
  },
  nest: {
    label: 'Вернуть в гнездо',
    picture: <>
      <path fill="#fff3dc" d="M5 22 24 6l19 16h-5v19H10V22Z" />
      <path fill="#fa7958" d="M24 35 16 27a5 5 0 0 1 8-6 5 5 0 0 1 8 6Z" />
    </>,
  },
  board: {
    label: 'Сесть на плот',
    picture: <>
      <path fill="#fffef9" d="M22 5v23H6Z" />
      <path fill="#fa7958" d="M26 8v20h16Z" />
      <path fill="#ec9655" d="M4 33h40l-5 7H9Z" />
      <path d="M14 33v7m20-7v7" />
    </>,
  },
  land: {
    label: 'Высадиться',
    picture: <>
      <path fill="#76d5ae" d="M23 27h17l5 14H20Z" />
      <path d="M8 29V16h29m-8-8 8 8-8 8M3 38q4-5 8 0t7 0" />
    </>,
  },
  open: {
    label: 'Открыть тайник',
    picture: <>
      <path fill="#ec9655" d="M5 22q0-12 10-12h18q10 0 10 12v17H5Z" />
      <path d="M5 24h38M13 11v28m22-28v28" />
      <rect x="19" y="21" width="10" height="10" fill="#fffef9" rx="2" />
    </>,
  },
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
  catch: {
    label: 'Поймать',
    picture: <>
      <path fill="#ffe063" d="m24 4 5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1Z" />
      <path fill="#fff3dc" d="M6 31q8-8 17-1l9 7q3 3-1 5l-9-2 8 5q3 3-1 5l-14-7-9 2Z" />
      <path fill="#4ab7ae" d="m2 34 7-6 10 11-7 7Z" />
    </>,
  },
  garden: {
    label: 'Посадить коралл',
    picture: <>
      <path fill="#fa7958" d="M24 43V23m0 13-9-8m9 5 10-9m-10-1-7-8m7 5 8-7" />
      <path d="M24 42V22m0 15-9-8m9 5 10-9m-10-1-7-8m7 5 8-7" />
      <circle cx="15" cy="27" r="4" fill="#ffd04f" />
      <circle cx="34" cy="24" r="4" fill="#ffd04f" />
      <circle cx="17" cy="14" r="3.5" fill="#ffe4a3" />
      <circle cx="32" cy="17" r="3.5" fill="#ffe4a3" />
      <path fill="#76d5ae" d="M13 44q11-7 22 0Z" />
    </>,
  },
}

export function questAction(game: GameV3, quest: WorldQuest, { raft, choice }: WorldState) {
  switch (quest.type) {
    case 'cache':
      return actions.open
    case 'fork':
      return choice === 'beacon' ? actions.light : choice === 'owl' ? actions.deliver : actions.talk
    case 'trail':
      return choice === 'beacon' ? actions.cross : actions.nest
    case 'voyage':
      return raft === 'sailing' ? actions.land : raft === 'landed' ? actions.open : actions.board
    case 'build':
      return isWorkshopBuild(quest)
        ? actions.build
        : game.art === 'forest' && game.idea.goal === 'find'
          ? actions.light
          : actions.build
    case 'collect':
    case 'deliver':
    case 'pattern':
    case 'talk':
    case 'catch':
    case 'garden':
      return actions[quest.type]
    case 'escort':
    case 'maze':
      return undefined
  }
}
