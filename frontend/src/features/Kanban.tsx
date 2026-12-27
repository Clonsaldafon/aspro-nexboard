import { useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  type CollisionDetection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { ArrowDown, ArrowUp, Check, CornerUpRight, Layers, Plus } from 'lucide-react'
import { api, useAction, type Board, type Card, type Models } from '../shared/api'
import { CommentCount, Dialog, ErrorText, Menu, Meta, QuickEntry } from '../shared/ui'

type Col = Models['Column']
type Drop = { column: string; before: string | null }
type Move = { card: Card; to: Drop }
type ColumnMove = { col: Col; over?: Col }

// One target per insertion slot: the next card, or the lane for an append.
// Only inspect cards inside the pointed lane, including gaps and the empty state.
const collision: CollisionDetection = ({
  active,
  pointerCoordinates: point,
  droppableContainers,
  droppableRects,
}) => {
  if (!point) return []
  for (const area of droppableContainers) {
    const lane = area.data.current?.lane as Col | undefined
    if (!lane) continue
    const rect = droppableRects.get(area.id)
    if (
      !rect ||
      point.x < rect.left ||
      point.x > rect.right ||
      point.y < rect.top ||
      point.y > rect.bottom
    )
      continue
    if (active.data.current?.lane) return [{ id: lane.id }]
    for (const card of lane.cards) {
      const id = card.placement.id
      if (id === active.id) continue
      const item = droppableRects.get(id)
      if (item && point.y < item.top + item.height / 2) return [{ id }]
    }
    return [{ id: lane.id }]
  }
  return []
}

type State = {
  board: Board
  disabled: boolean
  selection?: Move
  columnDrag?: ColumnMove
  outside: boolean
  keyMove: (e: KeyboardEvent, card: Card) => void
  choose: (card: Card) => void
  move: (v: Move) => void
  columnMenu: (c: Col) => React.ReactNode
}

function Face({ card }: { card: Card }) {
  const { task, visible_board_count: count } = card
  return (
    <>
      <span className="cardTitle">{task.title}</span>
      <span className="cardLine">
        <Meta task={task} />
        <CommentCount count={card.comment_count} />
        {count > 1 && (
          <span
            className="boardCount"
            role="img"
            aria-label={`Доступных досок: ${count}`}
            title={`Доступных досок: ${count}`}
          >
            <Layers />
            {count}
          </span>
        )}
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
  const mark = !state.outside && state.selection?.to.before === p.id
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
        <Face card={card} />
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
  const drop = useDroppable({ id: col.id, data: { lane: col, column: col.id, before: null } })
  const canReorder = state.board.role === 'owner' && state.board.columns.length > 1 && !state.disabled
  const drag = useDraggable({ id: col.id, data: { lane: col }, disabled: !canReorder })
  const target = !state.outside && state.selection?.to.column === col.id
  const mark = target && !state.selection?.to.before
  const moving = state.columnDrag
  const insertion =
    moving?.over?.id === col.id && moving.col.id !== col.id
      ? moving.col.position < col.position
        ? 'insertAfter'
        : 'insertBefore'
      : ''
  return (
    <section
      ref={drop.setNodeRef}
      aria-label={col.name}
      className={`${target ? 'dropTarget' : ''} ${insertion} ${drag.isDragging ? 'dragging' : ''}`}
    >
      <div className="columnHeader">
        <div
          ref={drag.setNodeRef}
          {...drag.listeners}
          className={canReorder ? 'columnLabel columnGrip' : 'columnLabel'}
          title={canReorder ? 'Перетащите колонку или используйте её меню' : col.name}
        >
          <span className={'tab t' + col.color_index}>{String(col.position + 1).padStart(2, '0')}</span>
          <h3 title={col.name} className="truncate">
            {col.name}
          </h3>
          <span className="count mr-auto">{col.cards.length}</span>
        </div>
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
      <div className="stack">
        {col.cards.map((card, index) => (
          <Tile key={card.placement.id} card={card} state={state} col={col} index={index} />
        ))}
        <div className={mark ? 'marked' : ''} />
        {!col.cards.length && !adding && (
          <button className="empty" onClick={() => add(true)}>
            <Plus />
            {target ? 'Отпустите здесь' : 'Добавить задачу'}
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
      const cards = col.cards.filter((c) => c.placement.id !== card.placement.id)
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
  addColumn,
  filtered,
}: {
  board: Board
  columnMenu: State['columnMenu']
  addColumn: () => void
  filtered: boolean
}) {
  const [moving, choose] = useState<{ card: Card; version: number }>()
  const [target, setTarget] = useState('')
  const alreadyLast =
    moving &&
    board.columns.find((c) => c.id === target)?.cards.at(-1)?.placement.id === moving.card.placement.id
  const [selection, select] = useState<Move>()
  const [columnDrag, setColumnDrag] = useState<ColumnMove>()
  const [outside, setOutside] = useState(false)
  const [dragBase, freeze] = useState<Board>()
  const [message, announce] = useState('')
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }))
  const reorder = useAction(
    ({ col, over, base }: { col: Col; over: Col; base: Board }) => {
      const anchor = base.columns[over.position + (col.position < over.position ? 1 : 0)]
      return api(
        `boards/${base.id}/columns/${col.id}`,
        'PATCH',
        { before_column_id: anchor?.id ?? null },
        base.layout_version,
      )
    },
    () => announce('Колонка перемещена'),
  )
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
    if (save.isPending || reorder.isPending || filtered || v.to.before === v.card.placement.id) return
    const from = (dragBase ?? board).columns.find((c) => c.id === v.card.placement.column_id)
    if (
      from?.id === v.to.column &&
      (from.cards[v.card.placement.position + 1]?.placement.id ?? null) === v.to.before
    )
      return
    const payload: Submitted = { ...v, version: moving?.version ?? (dragBase ?? board).layout_version }
    save.mutate(payload, {
      onSuccess: () =>
        requestAnimationFrame(() => {
          const tile = document.querySelector(`[data-placement="${v.card.placement.id}"]`)
          tile?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          // A nearest-edge scroll can snap back to the preceding lane on tablets.
          const lane = tile?.closest('section')
          const rail = lane?.parentElement?.getBoundingClientRect()
          const rect = lane?.getBoundingClientRect()
          if (rect && rail && (rect.left < rail.left || rect.right > rail.right)) {
            lane?.scrollIntoView({ block: 'nearest', inline: 'start' })
          }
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
    setColumnDrag(undefined)
    setOutside(false)
    freeze(undefined)
  }
  function keyMove(e: KeyboardEvent, card: Card) {
    if (filtered || save.isPending || reorder.isPending || columnDrag) return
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
    columnDrag,
    outside,
    disabled: filtered || save.isPending || reorder.isPending,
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
      {!moving && <ErrorText error={save.error || reorder.error} />}
      <span className="sr-only" aria-live="polite">
        {message}
      </span>
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={(e) => {
          freeze(board)
          setOutside(false)
          if (e.active.data.current?.lane) {
            select(undefined)
            setColumnDrag({ col: e.active.data.current.lane })
            return
          }
          const card = e.active.data.current!.card as Card
          select({ card, to: { column: card.placement.column_id, before: card.placement.id } })
        }}
        onDragOver={(e) => {
          setOutside(!e.over)
          if (columnDrag) setColumnDrag({ ...columnDrag, over: e.over?.data.current?.lane })
          else if (e.over && selection) select({ ...selection, to: e.over.data.current as Drop })
        }}
        onDragCancel={cancel}
        onDragEnd={(e) => {
          const over = e.over?.data.current?.lane
          if (columnDrag && dragBase && over && over.id !== columnDrag.col.id && !filtered)
            reorder.mutate({ col: columnDrag.col, over, base: dragBase })
          else if (e.over && selection) move({ card: selection.card, to: e.over.data.current as Drop })
          cancel()
        }}
      >
        <div
          className={'kanban n' + Math.min(visible.columns.length, 4) + (dragBase ? ' inMotion' : '')}
        >
          {visible.columns.map((col) => (
            <Lane key={col.id} col={col} state={state} />
          ))}
          {board.role === 'owner' && (
            <button className="addColumn" title="Добавить колонку" onClick={addColumn}>
              <Plus />
              Добавить колонку
            </button>
          )}
        </div>
        <DragOverlay dropAnimation={null}>
          {columnDrag ? (
            <div className="columnPreview">
              <span className={'tab t' + columnDrag.col.color_index}>
                {String(columnDrag.col.position + 1).padStart(2, '0')}
              </span>
              <h3 className="truncate">{columnDrag.col.name}</h3>
              <span className="count">{columnDrag.col.cards.length}</span>
            </div>
          ) : (
            selection && (
              <div className="tile floating">
                <div className="card">
                  <Face card={selection.card} />
                </div>
              </div>
            )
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
                <span className={'tab t' + c.color_index}>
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
          {alreadyLast && moving.version === board.layout_version && (
            <p>Карточка уже в конце этой колонки.</p>
          )}
          <button
            className="primary w-full"
            disabled={save.isPending || alreadyLast || moving.version !== board.layout_version}
            onClick={() => move({ card: moving.card, to: { column: target, before: null } })}
          >
            Переместить в конец колонки
          </button>
        </Dialog>
      )}
    </>
  )
}
