import { useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { ArrowDown, ArrowUp, Check, CornerUpRight, Plus } from 'lucide-react'
import { api, useAction, type Board, type Card, type Models } from '../shared/api'
import { Dialog, ErrorText, Menu, Meta, QuickEntry } from '../shared/ui'

type Col = Models['Column']
type Drop = { column: string; before: string | null }
type Move = { card: Card; to: Drop }
type State = {
  board: Board
  disabled: boolean
  selection?: Move
  keyMove: (e: KeyboardEvent, card: Card) => void
  choose: (card: Card) => void
  move: (v: Move) => void
  columnMenu: (c: Col) => React.ReactNode
}

function Face({ task }: { task: Card['task'] }) {
  return (
    <>
      <span className="cardTitle">{task.title}</span>
      <span className="cardLine">
        <Meta task={task} />
      </span>
    </>
  )
}

function Tile({ card, col, index, state }: { card: Card; col: Col; index: number; state: State }) {
  const [params, open] = useSearchParams()
  const { placement: p, task } = card
  const drag = useDraggable({ id: p.id, data: { card }, disabled: state.disabled })
  const drop = useDroppable({ id: p.id, data: { column: col.id, before: p.id } })
  const selected = params.get('task') === task.id
  const active = state.selection?.card.placement.id === p.id
  const mark = state.selection?.to.before === p.id
  const shift = (n: number) =>
    state.move({ card, to: { column: col.id, before: col.cards[n]?.placement.id ?? null } })
  return (
    <div
      className={`tile ${active ? 'dragging' : ''} ${selected ? 'selected' : ''} ${mark ? 'marked' : ''}`}
      data-placement={p.id}
      ref={drop.setNodeRef}
    >
      <button
        className="card"
        ref={drag.setNodeRef}
        {...drag.listeners}
        onKeyDown={(e) => state.keyMove(e, card)}
        onClick={() => open({ task: task.id }, { state: { panel: true } })}
      >
        <Face task={task} />
      </button>
      <Menu label={'Действия ' + task.key}>
        <button disabled={state.disabled} onClick={() => state.choose(card)}>
          <CornerUpRight />
          Переместить
        </button>
        <button disabled={state.disabled || index === 0} onClick={() => shift(index - 1)}>
          <ArrowUp />
          Выше
        </button>
        <button
          disabled={state.disabled || index === col.cards.length - 1}
          onClick={() => shift(index + 2)}
        >
          <ArrowDown />
          Ниже
        </button>
      </Menu>
    </div>
  )
}

function Lane({ col, state }: { col: Col; state: State }) {
  const [adding, add] = useState(false)
  const drop = useDroppable({ id: col.id, data: { column: col.id, before: null } })
  const mark = state.selection?.to.column === col.id && !state.selection.to.before
  return (
    <section aria-label={col.name}>
      <div className="columnHeader">
        <span className={'tab t' + (col.position % 4)}>{String(col.position + 1).padStart(2, '0')}</span>
        <h3 title={col.name} className="truncate">
          {col.name}
        </h3>
        <span className="count mr-auto">{col.cards.length}</span>
        <button
          className="icon"
          aria-label={'Добавить задачу: ' + col.name}
          onClick={() => add(!adding)}
        >
          <Plus />
        </button>
        {state.columnMenu(col)}
      </div>
      {adding && (
        <QuickEntry
          placement={{ board_id: state.board.id, column_id: col.id }}
          close={() => add(false)}
        />
      )}
      <div className="stack" ref={drop.setNodeRef}>
        {col.cards.map((card, index) => (
          <Tile key={card.placement.id} card={card} state={state} col={col} index={index} />
        ))}
        <div className={mark ? 'marked' : ''} />
        {!col.cards.length && !adding && (
          <button className="empty" onClick={() => add(true)}>
            <Plus />
            Добавить задачу
          </button>
        )}
      </div>
    </section>
  )
}

function preview(board: Board, { card, to }: Move) {
  return {
    ...board,
    columns: board.columns.map((col) => {
      const cards = col.cards.filter((c) => c !== card)
      if (col.id === to.column) {
        const index = cards.findIndex((c) => c.placement.id === to.before)
        cards.splice(index < 0 ? cards.length : index, 0, card)
      }
      return { ...col, cards }
    }),
  }
}

export function Kanban({
  board,
  columnMenu,
  filtered,
}: {
  board: Board
  columnMenu: State['columnMenu']
  filtered: boolean
}) {
  const [moving, choose] = useState<{ card: Card; version: number }>()
  const [target, setTarget] = useState('')
  const [selection, select] = useState<Move>()
  const [dragBase, freeze] = useState<Board>()
  const [message, announce] = useState('')
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }))
  const save = useAction(
    (v: Submitted) =>
      api(`boards/${board.id}/placements/${v.card.placement.id}`, 'PATCH', {
        column_id: v.to.column,
        before_placement_id: v.to.before,
        layout_version: v.version,
      }),
    () => {
      choose(undefined)
      announce('Карточка перемещена')
    },
  )
  type Submitted = Move & { version: number }
  function move(v: Move) {
    if (save.isPending || filtered || v.to.before === v.card.placement.id) return
    const payload: Submitted = { ...v, version: moving?.version ?? (dragBase ?? board).layout_version }
    save.mutate(payload, {
      onSuccess: () =>
        requestAnimationFrame(() => {
          document
            .querySelector(`[data-placement="${v.card.placement.id}"]`)
            ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }),
    })
  }
  const visible =
    dragBase ??
    (save.isPending && save.variables.version === board.layout_version
      ? preview(board, save.variables)
      : board)
  function cancel() {
    select(undefined)
    freeze(undefined)
  }
  function keyMove(e: KeyboardEvent, card: Card) {
    if (filtered || save.isPending) return
    if (e.key === ' ') {
      e.preventDefault()
      if (selection) {
        move(selection)
        cancel()
      } else {
        freeze(board)
        const col = board.columns.find((c) => c.id === card.placement.column_id)!
        select({
          card,
          to: { column: col.id, before: col.cards[col.cards.indexOf(card) + 1]?.placement.id ?? null },
        })
      }
    } else if (selection && e.key === 'Escape') {
      e.preventDefault()
      cancel()
    } else if (selection && e.key.startsWith('Arrow')) {
      e.preventDefault()
      const col = visible.columns.find((c) => c.id === selection.to.column)!
      const cards = col.cards.filter((c) => c !== selection.card)
      const pos = selection.to.before
        ? cards.findIndex((c) => c.placement.id === selection.to.before)
        : cards.length
      const next =
        visible.columns[col.position + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)]
      if (next)
        select({
          card: selection.card,
          to: {
            column: next.id,
            before:
              next !== col
                ? null
                : (cards[Math.max(0, pos + (e.key === 'ArrowDown' ? 1 : -1))]?.placement.id ?? null),
          },
        })
    }
  }
  const state: State = {
    board,
    selection,
    disabled: filtered || save.isPending,
    columnMenu,
    move,
    keyMove,
    choose: (card) => {
      setTarget(card.placement.column_id)
      choose({ card, version: board.layout_version })
    },
  }
  return (
    <>
      {!moving && <ErrorText error={save.error} />}
      <span className="sr-only" aria-live="polite">
        {message}
      </span>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={(e) => {
          freeze(board)
          const card = e.active.data.current!.card as Card
          select({ card, to: { column: card.placement.column_id, before: card.placement.id } })
        }}
        onDragOver={(e) => {
          if (e.over && selection) select({ ...selection, to: e.over.data.current as Drop })
        }}
        onDragCancel={cancel}
        onDragEnd={(e) => {
          if (e.over && selection) move({ card: selection.card, to: e.over.data.current as Drop })
          cancel()
        }}
      >
        <div className={'kanban n' + Math.min(visible.columns.length, 4)}>
          {visible.columns.map((col) => (
            <Lane key={col.id} col={col} state={state} />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {selection && (
            <div className="tile floating">
              <div className="card">
                <Face task={selection.card.task} />
              </div>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {moving && (
        <Dialog title="Переместить" close={() => choose(undefined)} kind="move">
          <p>
            {moving.card.task.key}　 {board.name}
          </p>
          <div>
            {board.columns.map((c) => (
              <button
                key={c.id}
                className="option"
                aria-pressed={target === c.id}
                onClick={() => setTarget(c.id)}
              >
                <span className={'tab t' + (c.position % 4)}>
                  {String(c.position + 1).padStart(2, '0')}
                </span>
                {c.name}
                {c.id === moving.card.placement.column_id && <small>Сейчас</small>}
                {target === c.id && <Check />}
              </button>
            ))}
          </div>
          <ErrorText error={save.error} />
          {moving.version !== board.layout_version && !save.isPending && (
            <p role="alert">Доска изменилась. Выберите карточку заново.</p>
          )}
          <button
            className="primary w-full"
            disabled={save.isPending || moving.version !== board.layout_version}
            onClick={() => move({ card: moving.card, to: { column: target, before: null } })}
          >
            Переместить в конец колонки
          </button>
        </Dialog>
      )}
    </>
  )
}
