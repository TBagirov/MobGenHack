import type { ClueMark, GameV3, Idea, WorldObject } from '@iskra/contracts'

type Figure = 'fox' | 'cat' | 'owl'
type Position = (dx: number, dy: number) => { x: number; y: number }

type TrackCase = {
  figure: Figure
  label: string
  observations: Record<ClueMark, string>
  explanation: string
  hints: Partial<Record<Figure, { basedOn: ClueMark; text: string }>>
}

const owners: Record<Figure, string> = { fox: 'Лис', cat: 'Кот', owl: 'Сова' }
const marks: readonly ClueMark[] = ['footprint', 'tuft', 'tail']
const markLabels: Record<ClueMark, string> = {
  footprint: 'След на тропе',
  tuft: 'Клочок на ветке',
  tail: 'Отметка у травы',
}

const trackCases: readonly TrackCase[] = [
  {
    figure: 'fox', label: owners.fox,
    observations: {
      footprint: 'На тропе — четыре ямки с коготками.',
      tuft: 'На ветке застрял рыжий пушистый клочок.',
      tail: 'В траве остался рыжий след от кончика хвоста.',
    },
    explanation: 'Длинный пушистый хвост оставил рыжую отметку у травы.',
    hints: {
      cat: { basedOn: 'footprint', text: 'У кота следы круглые, без длинных коготков.' },
      owl: { basedOn: 'tuft', text: 'У совы перья в пестринках, а не рыжий пух.' },
    },
  },
  {
    figure: 'cat', label: owners.cat,
    observations: {
      footprint: 'На тропе — маленькие круглые отпечатки без когтей.',
      tuft: 'На ветке застрял мягкий серый клочок.',
      tail: 'В траве тянется узкий полосатый след.',
    },
    explanation: 'У кота узкий полосатый хвост, и его след остался у травы.',
    hints: {
      fox: { basedOn: 'footprint', text: 'У лиса заметны длинные коготки.' },
      owl: { basedOn: 'tuft', text: 'У совы перья с тёмными пестринками.' },
    },
  },
  {
    figure: 'owl', label: owners.owl,
    observations: {
      footprint: 'На тропе — отпечаток с тремя длинными пальцами.',
      tuft: 'На ветке осталось перо в бурых пестринках.',
      tail: 'На земле видны два длинных пера хвоста.',
    },
    explanation: 'У совы два длинных хвостовых пера, и они лежали у травы.',
    hints: {
      fox: { basedOn: 'footprint', text: 'У лиса четыре лапы с коготками, а не три пальца.' },
      cat: { basedOn: 'tuft', text: 'У кота мягкая шерсть, а не перо в пестринках.' },
    },
  },
]

export function tracksMission(
  idea: Idea,
  point: Position,
  random: (limit: number) => number,
): Pick<GameV3, 'title' | 'winText' | 'npcs' | 'objects' | 'quests'> {
  const track = trackCases[random(trackCases.length)] ?? trackCases[0]
  if (!track) throw Error('GEN_INVALID')
  const positions: Record<ClueMark, { x: number; y: number }> = {
    footprint: point(-7, 7),
    tuft: point(7, -7),
    tail: point(-7, -7),
  }
  const objects = marks.map<WorldObject>((mark) => ({
    ...positions[mark], id: `track-${mark}`, kind: 'clue', label: markLabels[mark],
  }))
  const variants = (Object.keys(owners) as Figure[]).map((figure) => {
    const wrong = track.hints[figure]
    if (figure === track.figure || !wrong)
      return {
        id: `track-${figure}`, label: owners[figure], figure,
        basedOn: 'track-tail',
      }
    return {
      id: `track-${figure}`, label: owners[figure], figure,
      basedOn: `track-${wrong.basedOn}`, hint: wrong.text,
    }
  })
  for (let index = variants.length - 1; index > 0; index -= 1) {
    const other = random(index + 1)
    const current = variants[index]
    const target = variants[other]
    if (!current || !target) continue
    variants[index] = target
    variants[other] = current
  }
  const owl = { ...point(0, 7), id: 'owl', name: 'Сова Луна', facing: 'up' as const }
  return {
    title: 'Чей это след?',
    winText: `Следы сложились в картину. Это был ${track.label.toLowerCase()}!`,
    npcs: [{
      ...owl,
      lines: [
        `${idea.heroName}, у тропы остались следы. Помоги узнать, кто здесь прошёл.`,
        'Осмотри три разные улики. Они не попадут в рюкзак — запоминай их для блокнота.',
        'Потом открой полевой блокнот и сравни все наблюдения.',
      ],
    }],
    objects,
    quests: [
      {
        type: 'talk', npcId: owl.id, star: 1, text: 'Поговори с совой о следах',
        hint: 'Подойди к сове у тропинки и нажми «Поговорить».',
      },
      {
        type: 'investigate', star: 1, text: 'Осмотри три улики',
        hint: 'Иди по указателю и осматривай каждый знак на тропе.',
        clues: marks.map((mark) => ({
          objectId: `track-${mark}`,
          observation: track.observations[mark],
          mark,
        })),
      },
      {
        type: 'identify', star: 1, text: 'Выясни, чей это след',
        hint: 'Открой полевой блокнот и проверь версии по уликам.',
        variants,
        correctId: `track-${track.figure}`,
        explanation: track.explanation,
      },
    ],
  }
}
