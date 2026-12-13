import { it, expect } from 'vitest'
import { checkContent } from './policy'

it.each([
  'Тихий Лис',
  'Лисёнок и 3 звезды',
  'Робот на Луне',
  'Сосчитай до 10. Мечтай!',
  'Любить и дружить',
  'Найти рукавицу',
  'Сова летит в Телегу',
  'Волшебная почта',
  'Найди знак // на карте',
  '12 // 3 = 4',
  'Сказка кончилась. Началась новая',
])('допускает фразу %s', (s) => expect(() => checkContent(s)).not.toThrow())
it.each([
  'Друг ＠nickname',
  'site 。 com',
  'пример.рф',
  '123-456-7890',
  'сайт . р у',
  'теле\u200bграм',
  'Напиши мне в ватсап',
  'заходи на t.me/пример',
  'д у р а к',
  'www.пример',
  'https://example.invalid',
  'друг@example.invalid',
  'вот мой номер +7 (000) 000 00 00',
  'убить дракона',
  '<script>текст</script>',
  'ftp://example.test',
  '//example.edu/путь',
  '<!--Лис-->',
  'example.edu',
  'example.xn--p1ai',
  'пример.भारत',
  'example。edu',
  'example . edu',
])('отклоняет строку %s', (s) => expect(() => checkContent(s)).toThrow('CONTENT'))
it('обнаруживает разнесённые по полям контакты', () => {
  expect(() => checkContent({ text: '123 45', nested: [{ answer: '67 89' }] })).toThrow('CONTENT')
})
