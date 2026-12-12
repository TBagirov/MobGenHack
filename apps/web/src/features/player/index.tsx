import { useState, useReducer } from 'react'
import { Star, Lightbulb, ArrowRight, Check } from 'lucide-react'
import type { PlayerProps, GameStep, GameAction } from '@iskra/contracts'
import { initial, step } from '@iskra/engine'
import { message } from '../../api/client'
import { Illustration, SearchItemArt, SearchSceneBackdrop } from '../../art'
import { Button, Title, ErrorNote } from '../../ui'

export function Player({
  game,
  revision,
  onEdit,
  onExit,
  onPublish,
  onRemix,
  nickname,
}: PlayerProps) {
  const [state, dispatch] = useReducer((s: GameStep, a: GameAction) => step(game, s, a), initial(game))
  const [publish, setPublish] = useState<'ready' | 'confirm' | 'pending' | 'done'>('ready')
  const [error, setError] = useState('')
  async function send() {
    if (!onPublish) return
    setPublish('pending')
    setError('')
    try {
      await onPublish()
      setPublish('done')
    } catch (e) {
      setPublish('confirm')
      setError(message(e))
    }
  }
  const scene = state.phase === 'end' ? null : game.scenes[state.index]
  return (
    <div className="book player">
      <div className="art">
        <Illustration art={game.art} hero={game.idea.hero} />
      </div>
      <section className="page stack">
        <div className="row status">
          <span>
            {state.phase === 'end' ? 'Итог' : `Шаг ${state.index + 1} из 3`} · v{revision}
          </span>
          <strong>
            <span className="sr">Звёзд</span>
            <Star fill="#ffcf66" />
            {state.stars} / 3
          </strong>
        </div>
        <Title key={state.phase === 'end' ? 'end' : state.index}>
          {state.phase === 'end'
            ? state.result === 'win'
              ? 'Победа!'
              : 'Почти получилось!'
            : game.title}
        </Title>
        {state.phase === 'end' ? (
          <>
            <p>{game.endings[state.result]}</p>
            {publish === 'done' ? (
              <>
                <p role="status">Игра в ленте! Версия {revision}</p>
                <Button className="primary" onClick={onExit}>
                  Открыть ленту
                </Button>
              </>
            ) : publish !== 'ready' ? (
              <>
                <p>
                  Другие увидят игру «{game.title}» и твой ник «{nickname}».
                </p>
                <ErrorNote error={error} />
                <Button className="primary" disabled={publish === 'pending'} onClick={send}>
                  Подтвердить публикацию
                </Button>
                <Button disabled={publish === 'pending'} onClick={() => setPublish('ready')}>
                  Отменить
                </Button>
              </>
            ) : (
              <>
                {onEdit && <Button onClick={onEdit}>Изменить</Button>}
                {onPublish && (
                  <Button className="primary" onClick={() => setPublish('confirm')}>
                    Опубликовать
                  </Button>
                )}
                {onRemix && <Button onClick={onRemix}>Сделать свою версию</Button>}
                <Button onClick={() => dispatch({ type: 'reset' })}>Сыграть ещё</Button>
              </>
            )}
          </>
        ) : (
          scene && (
            <>
              <small>{game.idea.mission} · Собери хотя бы 2 звезды</small>
              <p>{scene.text}</p>
              {state.phase === 'search' && 'items' in scene ? (
                <>
                  <div className="search-scene">
                    <SearchSceneBackdrop />
                    {scene.items.map((item, i) => {
                      const found = state.found.includes(i)
                      return (
                        <button
                          type="button"
                          key={`${item.x}-${item.y}`}
                          className="search-item"
                          data-found={found || undefined}
                          style={{ left: `${item.x}%`, top: `${item.y}%` }}
                          onClick={() => dispatch({ type: 'find', item: i })}
                        >
                          <span className="sr">{item.label}</span>
                          {found ? <Check /> : <SearchItemArt id={item.id} />}
                        </button>
                      )
                    })}
                  </div>
                  <p role="status">
                    Найдено {state.found.length} из {scene.items.length}
                  </p>
                  {state.found.length === scene.items.length ? (
                    <p role="status" className="feedback">
                      {scene.complete}
                    </p>
                  ) : (
                    <Button className="plain" onClick={() => dispatch({ type: 'skip' })}>
                      Продолжить без звезды
                    </Button>
                  )}
                  <details>
                    <summary>
                      <Lightbulb />
                      Подсказка
                    </summary>
                    {scene.hint}
                  </details>
                  {state.found.length === scene.items.length && (
                    <Button className="primary" onClick={() => dispatch({ type: 'next' })}>
                      {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                      <ArrowRight />
                    </Button>
                  )}
                </>
              ) : state.phase === 'searchSkip' && 'skip' in scene ? (
                <>
                  <p role="status" className="feedback">
                    {scene.skip}
                  </p>
                  <Button className="primary" onClick={() => dispatch({ type: 'next' })}>
                    {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                    <ArrowRight />
                  </Button>
                </>
              ) : state.phase === 'choice' && 'choices' in scene ? (
                <>
                  {scene.choices.map((choice, i) => (
                    <Button
                      className="choice"
                      key={choice.label}
                      onClick={() => dispatch({ type: 'pick', choice: i === 0 ? 0 : 1 })}
                    >
                      {choice.label}
                      <ArrowRight />
                    </Button>
                  ))}
                  <details>
                    <summary>
                      <Lightbulb />
                      Подсказка
                    </summary>
                    {scene.hint}
                  </details>
                </>
              ) : state.phase === 'feedback' && 'choices' in scene ? (
                <>
                  <p role="status" className="feedback">
                    {scene.choices[state.picked].feedback}
                  </p>
                  <Button className="primary" onClick={() => dispatch({ type: 'next' })}>
                    {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                    <ArrowRight />
                  </Button>
                </>
              ) : null}
            </>
          )
        )}
        {publish === 'ready' && (
          <Button
            className="plain"
            onClick={() => {
              if (state.phase === 'end' || window.confirm('Выйти из игры? Ходы начнутся заново.'))
                onExit()
            }}
          >
            Выйти из игры
          </Button>
        )}
      </section>
    </div>
  )
}
