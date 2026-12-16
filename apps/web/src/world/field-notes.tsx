import type { ClueMark, GameV3, WorldQuest } from '@iskra/contracts'
import type { WorldState } from '@iskra/engine'
import { Friend } from '../art'
import { Button, Title } from '../ui'

type IdentifyQuest = Extract<WorldQuest, { type: 'identify' }>

function ClueIcon({ mark }: { mark: ClueMark }) {
  return (
    <svg className="field-clue-icon" aria-hidden="true" viewBox="0 0 48 48">
      {mark === 'footprint' && <>
        <ellipse cx="24" cy="29" rx="10" ry="7" />
        <circle cx="13" cy="18" r="4" /><circle cx="21" cy="12" r="4" />
        <circle cx="30" cy="12" r="4" /><circle cx="38" cy="18" r="4" />
      </>}
      {mark === 'tuft' && <>
        <path d="M11 31Q13 15 25 9Q24 20 35 15Q36 30 24 39Q19 33 11 31Z" />
        <path d="M23 33Q25 23 29 17" fill="none" stroke="currentColor" strokeWidth="2" />
      </>}
      {mark === 'tail' && <>
        <path d="M10 31C18 10 33 11 30 25C28 35 19 37 14 31" fill="none"
          stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
        <circle cx="31" cy="25" r="4" />
      </>}
    </svg>
  )
}

type Props = {
  game: GameV3
  quest: IdentifyQuest
  state: WorldState
  choose: (index: number) => void
  close: () => void
}

export function FieldNotes({ game, quest, state, choose, close }: Props) {
  const investigation = game.quests[state.questIndex - 1]
  if (investigation?.type !== 'investigate') return null
  const mistake = quest.variants.find(({ id }) => id === state.fieldMistake)
  const mistakeClue = mistake
    ? investigation.clues.find(({ objectId }) => objectId === mistake.basedOn) : undefined
  const mistakeObject = mistakeClue
    ? game.objects.find(({ id }) => id === mistakeClue.objectId) : undefined
  return (
    <section className="forest-panel field-notes" aria-label="Полевой блокнот">
      <Title>Полевой блокнот</Title>
      <p className="field-lead">Три разные улики. Сравни наблюдения и выбери владельца следа.</p>
      <ul className="field-clues" aria-label="Наблюдения">
        {investigation.clues.map((clue) => {
          const object = game.objects.find(({ id }) => id === clue.objectId)
          return (
            <li key={clue.objectId} className="field-clue" data-mark={clue.mark}>
              <ClueIcon mark={clue.mark} />
              <div>
                <strong>{object?.label ?? 'Улика'}</strong>
                <p>{clue.observation}</p>
              </div>
            </li>
          )
        })}
      </ul>
      {mistake && mistakeClue && mistakeObject && (
        <div className="field-result" role="status" aria-live="polite" data-mistake={mistake.id}>
          <strong>Не сходится</strong>
          <p>{mistake.hint}</p>
          <p>Улика «{mistakeObject.label}»: {mistakeClue.observation}</p>
        </div>
      )}
      <fieldset className="field-options" aria-label="Версии владельца следа">
        {quest.variants.map((variant, index) => (
          <Button key={variant.id} className="field-option" data-option={variant.id}
            aria-label={`${variant.label}. Опора версии: ${game.objects.find(
              ({ id }) => id === variant.basedOn)?.label ?? 'улика'}`}
            onClick={() => choose(index)}>
            <svg className="field-figure" aria-hidden="true" viewBox="170 125 260 360">
              <Friend hero={variant.figure} />
            </svg>
            <span>{variant.label}</span>
          </Button>
        ))}
      </fieldset>
      <Button className="field-close" onClick={close}>Вернуться к следам</Button>
    </section>
  )
}
