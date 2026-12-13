import type { Idea, ThemePack } from '@iskra/contracts'

type Task = ThemePack['plans'][number]['scenes'][number]
const task = (
  text: string,
  hint: string,
  yes: string,
  no: string,
  good: string,
  bad: string,
): Task => ({ text, hint, yes, no, good, bad })
const sound = /колокол|звон|песн|музык|(?:^|\s)нот(?:ы|а|у|ами)?(?:$|\s)/iu
const short = (s: string, limit = 38) => {
  const chars = Array.from(s)
  if (chars.length <= limit) return s
  const prefix = chars
    .slice(0, limit - 1)
    .join('')
    .trimEnd()
  return `${prefix}…`
}

function clue({ goal, mission, world }: Idea): Task {
  const prompt = (question: string) => {
    const room = 120 - Array.from(`Цель: «». ${question}`).length
    return `Цель: «${short(mission, room)}». ${question}`
  }
  const sign = `«${world}»`
  if (sound.test(mission))
    return task(
      prompt(`У ворот ${sign} звучит мелодия, у реки шумит вода. Куда идти?`),
      'Слушай музыку.',
      sign,
      'К реке',
      'За воротами звучит следующая нота!',
      'Вода заглушает музыку. Вернёмся к воротам.',
    )
  if (goal === 'build')
    return task(
      prompt(`На складе ${sign} детали, в башне книги. Где взять материалы?`),
      'Нужны детали, а не книги.',
      sign,
      'В башне',
      'Нашлись все детали!',
      'В книге есть чертёж. За деталями идём на склад.',
    )
  if (goal === 'rescue')
    return task(
      prompt(`Из парка ${sign} слышен зов, в башне бьют часы. Где ждут помощи?`),
      'Часы не могут позвать на помощь.',
      sign,
      'В башне',
      'На наш голос ответили!',
      'Это бой часов. Пойдём на зов из парка.',
    )
  return task(
    prompt(`У ворот ${sign} следы смыло. У моста они видны. Где искать?`),
    'Ищи свежие следы.',
    'У моста',
    sign,
    'Следы ведут дальше!',
    'Здесь следов нет. Проверим мост.',
  )
}

function terrain(world: string): Task {
  const sign = `«${world}»`
  if (/облак|неб|ветр|воздуш/iu.test(world))
    return task(
      `Между облаками пропасть. Есть тележка ${sign} и воздушный шар. Как перебраться?`,
      'Рельсов между облаками нет.',
      'На воздушном шаре',
      sign,
      'Ветер перенёс шар через пропасть.',
      'Колёсам нужны рельсы. Поднимемся на шаре.',
    )
  if (/мор[ея]|океан|риф|остров|рек[аи]/iu.test(world))
    return task(
      `До берега глубокая вода. Рядом плот и поезд ${sign}. На чём можно плыть?`,
      'Поезду нужны рельсы.',
      'На плоту',
      sign,
      'Плот причалил к берегу!',
      'Рельсы кончаются у воды. Сядем на плот.',
    )
  if (/космос|лун|звёзд|звезд|планет/iu.test(world))
    return task(
      `До станции лететь три часа. У корабля ${sign} заряда на четыре часа, у шаттла на два.`,
      'Какой запас больше трёх часов?',
      sign,
      'Шаттл',
      'Хватило даже с запасом!',
      'Двух часов мало. Пересядем на корабль.',
    )
  if (/лес|рощ|сад|дерев/iu.test(world))
    return task(
      `На карте путь отмечен дубовым листом. У тропы ${sign} растут дубы, у ручья только ели. Куда свернуть?`,
      'У ели иголки, а не листья.',
      sign,
      'К ручью',
      'На дубе нашлась следующая метка!',
      'Здесь только хвоя. Вернёмся к дубам.',
    )
  return task(
    `К развилке ведёт тропа ${sign}. На карте: шаг, шаг, поворот. Сколько шагов до поворота?`,
    'Считай только шаги.',
    `${world}: 2`,
    `${world}: 3`,
    'Два шага, и мы на месте!',
    'Поворот не считается шагом. Их два.',
  )
}

export function freePlan(idea: Idea) {
  const { world, mission, goal } = idea
  const gate = terrain(world)
  const worldTask = clue(idea)
  const label = short(mission)
  const result = {
    find: sound.test(mission) ? 'Мелодия найдена!' : 'Тайник открыт!',
    build: 'Всё готово!',
    rescue: 'Все в безопасности!',
  }
  const ending = `${result[goal]} ${world}: ${mission}`
  const win = Array.from(ending).length <= 130 ? ending : `Ура! ${world}: ${mission} ✓`
  if (goal === 'build') {
    if (/мост/iu.test(mission) && sound.test(mission))
      return {
        title: label,
        scenes: [
          worldTask,
          gate,
          task(
            'Между берегами растёт мост из нот: до, ре, до, ре, до… Какой нотой закончить узор?',
            'Повтори пару «до, ре».',
            'Ре',
            'До',
            'Последняя нота зазвучала. Мост соединил берега!',
            'Две «до» подряд сбили ритм. После «до» нужна «ре».',
          ),
        ],
        win,
      }
    const last = /мост|дорог/iu.test(mission)
      ? task(
          'Между берегами четыре шага. Доски длиной в два шага. Сколько досок нужно в ряд?',
          'Сложи два и два.',
          'Две доски',
          'Одну доску',
          'Дотянулись до берега!',
          'Одной хватает только до середины.',
        )
      : task(
          'Все части готовы. В последней детали круглое отверстие. Что в него вставить?',
          'Сравни формы.',
          'Круглый штырёк',
          'Квадратный брусок',
          'Детали соединились.',
          'Углы мешают. Попробуем круглый штырёк.',
        )
    return {
      title: label,
      scenes: [worldTask, gate, last],
      win,
    }
  }
  if (goal === 'rescue')
    return {
      title: label,
      scenes: [
        worldTask,
        gate,
        task(
          'До дома ведут два пути. На коротком тропинку затопило, на длинном сухо.',
          'Как вернуться с сухими лапками?',
          'По длинной тропе',
          'По короткой тропе',
          'Добрались без луж.',
          'Впереди вода. Пойдём в обход.',
        ),
      ],
      win,
    }
  const word = mission.match(/[\p{L}\p{N}]+/gu)?.at(-1) ?? mission
  const count = Array.from(word).length
  const last = sound.test(mission)
    ? task(
        'За башней слышен звон, а за холмом шумит ветер. Где искать источник мелодии?',
        'Прислушайся к звону.',
        'За башней',
        'За холмом',
        'Звон всё ближе!',
        'Тут ветер. Вернёмся к башне.',
      )
    : task(
        `Тайник откроется, если сосчитать знаки в слове «${word}». Сколько их?`,
        'Считай слева направо.',
        `Ответ ${count}`,
        `Ответ ${count + 1}`,
        'Шифр совпал!',
        `Пересчитаем. Ответ — ${count}.`,
      )
  return {
    title: label,
    scenes: [worldTask, gate, last],
    win,
  }
}
