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
function terrain(world: string, goal: Idea['goal']): Task {
  const destination = {
    find: 'След ведёт к двери',
    rescue: 'За дверью ждут помощи',
    build: 'За дверью лежат инструменты',
  }
  const rev = Array.from(world).reverse().join('')
  return task(
    `${destination[goal]}. На двери написано «${world}». Прочитай слово наоборот.`,
    'Возьми буквы с конца.',
    `«${rev}»`,
    rev === world ? `«${Array.from(world).join(' ')}»` : `«${world}»`,
    'Дверь открылась!',
    `Наоборот: «${rev}».`,
  )
}
export function freePlan({ world, mission, goal }: Idea) {
  const gate = terrain(world, goal)
  // мир должен влиять минимум на две сцены (T08), а не только на среднюю «дверь»
  // мир должен менять само задание и ответы минимум в двух сценах (T08), а не только префикс
  const worldTask = task(
    `Ищем ${mission.slice(0, 40)}. На воротах табличка «${world}». Прочитай слово.`,
    'Читай по буквам слева направо.',
    `«${world}»`,
    `«${world.split('').join('.')}»`,
    'Табличка прочитана!',
    `Написано «${world}».`,
  )
  const label = mission.slice(0, 38)
  if (goal === 'build') {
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
      win: `${mission} готово в мире «${world}»! Можно позвать друзей.`.slice(0, 130),
    }
  }
  if (goal === 'rescue')
    return {
      title: label,
      scenes: [
        task(
          'Слева за холмом мигает огонёк. Это сигнал о помощи! Справа тихо.',
          'Следуй за огоньком.',
          'Идти налево',
          'Идти направо',
          'Сигнал стал ярче.',
          'Сигнал пропал. Повернём налево.',
        ),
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
      win: `${mission} — всё в безопасности в мире «${world}»!`.slice(0, 130),
    }
  const word = mission.match(/[\p{L}\p{N}]+/gu)?.at(-1) ?? mission
  const count = Array.from(word).length
  const sound = /колокол|звон|песн|музык/iu.test(mission)
  const last = sound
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
    win: `${mission} — тайник открыт в мире «${world}»!`.slice(0, 130),
  }
}
