import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const games = JSON.parse(readFileSync(new URL('./games.json', import.meta.url), 'utf8'))
const between = (value, min, max) => {
  assert.equal(typeof value, 'string')
  const count = Array.from(value.trim()).length
  assert.ok(count >= min && count <= max, JSON.stringify({value, count, min, max}))
}
assert.equal(games.length, 3)
for (const game of games) {
  assert.equal(game.schemaVersion, 1)
  between(game.title, 3, 48)
  between(game.idea.world, 2, 40)
  between(game.idea.heroName, 2, 24)
  between(game.idea.mission, 3, 80)
  between(game.endings.win, 4, 130)
  between(game.endings.retry, 4, 130)
  assert.notEqual(game.endings.win, game.endings.retry)
  assert.equal(game.scenes.length, 3)
  assert.equal(new Set(game.scenes.map(s => s.text)).size, 3)
  assert.equal(new Set(game.scenes.map(s => s.choices[0].stars)).size, 2)
  let scores = [0]
  for (const scene of game.scenes) {
    between(scene.text, 8, 160)
    between(scene.hint, 3, 90)
    assert.deepEqual(scene.choices.map(c => c.stars).sort(), [0, 1])
    assert.notEqual(scene.choices[0].label, scene.choices[1].label)
    for (const c of scene.choices) {
      between(c.label, 2, 44)
      between(c.feedback, 3, 100)
    }
    scores = scores.flatMap(n => scene.choices.map(c => n + c.stars))
  }
  assert.deepEqual(scores.sort(), [0, 1, 1, 1, 2, 2, 2, 3])
  console.log(game.title, scores.filter(n => n >= 2).length, 'win /', scores.filter(n => n < 2).length, 'retry')
}
assert.equal(games[0].idea.hero, games[2].idea.hero)
assert.equal(games[0].idea.themeId, games[2].idea.themeId)
assert.notEqual(games[0].idea.goal, games[2].idea.goal)
