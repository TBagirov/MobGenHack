import {
  coralGarden,
  forestCatch,
  forestTracks,
  worldMission,
  type Hero,
  type Idea,
  type Interpretation,
  type ThemePack,
} from '@iskra/contracts'

export const heroes: { id: Hero; label: string }[] = [
  { id: 'fox', label: 'Лисёнок' },
  { id: 'robot', label: 'Робот' },
  { id: 'cat', label: 'Кот' },
  { id: 'owl', label: 'Сова' },
]
const forms = [/^(лис[аы]?|лисенок)$/u, /^робот$/u, /^(кот|кошка|котенок)$/u, /^(сова|совенок)$/u]
const verbs =
  /(?:^|\s)(ищет|найти|найдёт|найдет|отыскать|помогает|помочь|спасает|спасти|строит|построить|собрать|собирает|соберёт|соберет|вернуть|вернёт|вернет|починить|чинит|поймать|поймай|догнать|оживляет|оживить|оживи|распутывает|распутать|распутывать|разгадывает|разгадать|разгадывать|выясняет|выяснить|выяснять)\s+(.+)/iu
const fold = (s: string) => s.toLowerCase().replaceAll('ё', 'е')
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const cut = (s: string, max: number) => Array.from(s).slice(0, max).join('')
const placeNames = new Map([
  ['городе', 'Город'],
  ['долине', 'Долина'],
  ['саду', 'Сад'],
  ['мастерской', 'Мастерская'],
  ['острове', 'Остров'],
  ['замке', 'Замок'],
  ['деревне', 'Деревня'],
  ['стране', 'Страна'],
])
function customWorld(location: string) {
  const [first, ...rest] = location.split(' ')
  return [placeNames.get(fold(first)) ?? capitalize(first), ...rest].join(' ')
}

export function parseIdea(raw: string, packs: ThemePack[]): Interpretation {
  const text = raw
    .replace(/[,;:]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ')
    .replace(/[.!?]+$/u, '')
  const match = verbs.exec(text)
  const before = match ? text.slice(0, match.index) : text
  const words = before.match(/[\p{L}-]+/gu) ?? []
  const known = words
    .map((word) => forms.findIndex((form) => form.test(fold(word))))
    .find((index) => index !== -1)
  const actor = known === undefined ? undefined : heroes[known]
  const candidate = words.at(-1) ?? ''
  const startsWithPlace = /^(в|на)\s/iu.test(before)
  const unknownActor =
    match &&
    !(startsWithPlace && (words.length < 3 || /т[ьи]$/iu.test(match[1]))) &&
    /^[а-яё-]{2,24}$/iu.test(candidate) &&
    !['хочу', 'пусть', 'надо', 'можно'].includes(fold(candidate))
      ? capitalize(candidate)
      : ''
  const verb = fold(match?.[1] ?? '')
  const goal: Idea['goal'] = /стро|соб|чин/.test(verb)
    ? 'build'
    : /пом|спас|верн|ожив/.test(verb)
      ? 'rescue'
      : 'find'
  const head = actor || unknownActor ? before.replace(/\s+[\p{L}-]+$/u, '') : before
  const leading = startsWithPlace ? head.replace(/^(в|на)\s/iu, '') : ''
  const object = match?.[2] ?? ''
  const suffix = /^(.+)\s+(?:в|на)\s+(.+)$/iu.exec(object)
  const destination = suffix && /(?:вернуться|попасть|добраться|уйти|прийти)$/iu.test(suffix[1])
  const place = suffix && !destination && (!leading || detect(suffix[2])) ? suffix : undefined
  const location = place?.[2] ?? leading
  function detect(s: string) {
    const parts = fold(s).split(/[^\p{L}]+/u)
    return packs.find((p) =>
      p.aliases.some((alias) => parts.some((word) => word.startsWith(fold(alias)))),
    )
  }
  const coralObject = /^коралл(?:ы|ов|ам|ами|ах)?$/u.test(fold(object))
  const oceanMission = (goal === 'rescue' &&
      (/^кит(енку|енка|у|а)( |$)/u.test(fold(object)) || coralObject)) ||
    (goal === 'find' && /^(жемчужин[ау]|(потерянный )?компас)$/u.test(fold(object))) ||
    (goal === 'build' && fold(object) === 'плот')
  const pack = location
    ? location.includes(' ') && fold(location) !== 'небесном городе'
      ? packs.find((p) => fold(p.title) === fold(customWorld(location)))
      : detect(location)
    : (detect(before) ?? detect(text) ?? (oceanMission ? packs.find((p) => p.id === 'ocean') : undefined))
  const target = place?.[1] ?? object
  const prefix =
    goal === 'build'
      ? /соб/.test(verb)
        ? 'Собрать'
        : /чин/.test(verb)
          ? 'Починить'
          : 'Построить'
      : goal === 'find'
        ? /пойм/.test(verb)
          ? 'Поймать'
          : /догн/.test(verb)
            ? 'Догнать'
            : /распут/.test(verb)
              ? 'Распутать'
              : /разгад/.test(verb)
                ? 'Разгадать'
                : /выясн/.test(verb)
                  ? 'Выяснить'
                  : 'Найти'
        : /спас/.test(verb)
          ? 'Спасти'
          : /ожив/.test(verb)
            ? 'Оживить'
            : /верн/.test(verb)
              ? 'Вернуть'
              : 'Помочь'
  const mission = target ? `${prefix} ${target}` : text
  const exact = pack?.plans.find((p) => fold(p.label) === fold(mission))
  // Подсказываем известную цель, если диктовка оставила существительное в именительном падеже.
  const accusative = mission.replace(/([а-яё]{3,})а$/iu, '$1у').replace(/([а-яё]{3,})я$/iu, '$1ю')
  const canonical = exact ?? worldMission(pack?.id ?? '', mission)
    ?? pack?.plans.find((p) => p.id === goal && fold(p.label) === fold(accusative))
  const world = pack?.title ?? (location.length >= 2 ? customWorld(location) : 'Мир фантазии')
  const idea: Idea = {
    themeId: pack?.id ?? 'custom',
    world: cut(world, 40),
    hero: actor?.id ?? 'cat',
    heroName: actor?.label || unknownActor || 'Кот',
    goal: canonical?.id ?? goal,
    mission: canonical?.label ?? cut(mission.length >= 3 ? mission : raw, 80),
  }
  const canonicalSpecial = canonical?.label === forestCatch.label ||
    canonical?.label === forestTracks.label || canonical?.label === coralGarden.label
  return {
    idea,
    needsReview: !actor || !match || !pack || mission.length > 80 || (!exact && !canonicalSpecial),
  }
}
