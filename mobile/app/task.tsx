import { useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Columns3,
  Ellipsis,
  MessageSquare,
  Pencil,
  Plus,
} from 'lucide-react-native'
import { type M, useData, useWrite } from '../src/api'
import { Button, Field, Icon, Screen, State, back, c, s } from '../src/ui'
import { Priority } from '../src/Priority'
import { DateField } from '../src/DateField'
import { dateLabel } from '../src/dates'

type Task = M['TaskDetail']
type Target = M['Target']
export default function Detail() {
  const { id, board, col } = useLocalSearchParams<{ id?: string; board?: string; col?: string }>()
  const query = useData<Task>(id ? `tasks/${encodeURIComponent(id)}` : '')
  const task = query.data
  return (
    <Screen title={id ? (!query.error && task?.key) || 'Задача' : 'Новая задача'}>
      {!id ? (
        <Form placement={board && col ? { board_id: board, column_id: col } : undefined} close={back} />
      ) : (
        <>
          <State query={query} />
          {task && !query.error && <Body key={task.id} task={task} />}
        </>
      )}
    </Screen>
  )
}
function Body({ task }: { task: Task }) {
  const [draft, edit] = useState<Task | null>(null)
  const [add, adding] = useState(false)
  const { run, pending } = useWrite()
  if (draft)
    return (
      <>
        {task.version !== draft.version && (
          <Text style={{ color: c.red }}>
            Задача изменилась. Отмените правки, чтобы загрузить новую версию.
          </Text>
        )}
        <Form initial={draft} close={() => edit(null)} stale={task.version !== draft.version} />
      </>
    )
  const interval = [
    task.start_date && 'Начало: ' + dateLabel(task.start_date),
    task.due_date && 'Срок: ' + dateLabel(task.due_date),
  ].filter(Boolean)
  function actions() {
    Alert.alert(
      'Действия с задачей',
      undefined,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить задачу',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Удалить задачу со всех досок?', 'Это действие нельзя отменить.', [
              { text: 'Отмена', style: 'cancel' },
              {
                text: 'Удалить',
                style: 'destructive',
                onPress: () => run(`tasks/${task.id}`, 'DELETE', undefined, task.version, back),
              },
            ]),
        },
      ],
      { cancelable: true },
    )
  }
  return (
    <>
      <View style={[s.card, task.can_delete && { paddingTop: 4 }]}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Priority value={task.priority} />
          {task.can_delete && (
            <Icon icon={Ellipsis} label="Действия с задачей" disabled={pending} onPress={actions} />
          )}
        </View>
        <Text selectable style={[s.heading, { fontSize: 20 }]}>
          {task.title}
        </Text>
        {interval.length > 0 && <Text style={s.muted}>{interval.join('   ·   ')}</Text>}
        {!!task.description && (
          <Text selectable style={s.text}>
            {task.description}
          </Text>
        )}
        {task.can_edit && <Button label="Редактировать" icon={Pencil} onPress={() => edit(task)} />}
      </View>
      <Text style={s.title}>Размещения</Text>
      {task.placements.length === 0 && <Text style={s.muted}>Во входящих</Text>}
      {task.placements.map((location) => (
        <Location key={location.id} location={location} />
      ))}
      {task.can_place &&
        (add ? (
          <Publish task={task} close={() => adding(false)} />
        ) : (
          <Button icon={Plus} kind="quiet" label="Добавить на доску" onPress={() => adding(true)} />
        ))}
    </>
  )
}
function Form({
  initial,
  placement,
  close,
  stale,
}: {
  initial?: Task
  placement?: Target
  close: () => void
  stale?: boolean
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [priority, setPriority] = useState<Task['priority']>(initial?.priority ?? 'normal')
  const [start, startDate] = useState(initial?.start_date ?? '')
  const [due, dueDate] = useState(initial?.due_date ?? '')
  const { run, pending } = useWrite()
  const valid = !start || !due || start <= due
  function save() {
    if (!title.trim() || !valid || stale) return
    const fields = {
      title: title.trim(),
      description,
      priority,
      start_date: start || null,
      due_date: due || null,
    }
    if (initial)
      void run(
        `tasks/${initial.id}`,
        'PATCH',
        { ...fields, version: initial.version } satisfies M['TaskPatch'],
        undefined,
        close,
      )
    else void run('tasks', 'POST', { ...fields, placement } satisfies M['NewTask'], undefined, close)
  }
  return (
    <View style={s.card}>
      <Field
        label="Название"
        editable={!pending}
        value={title}
        autoFocus={!initial}
        onChangeText={setTitle}
        placeholder="Что нужно сделать?"
        maxLength={240}
        multiline
        style={{ minHeight: 48, maxHeight: 120 }}
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Field
        label="Описание"
        editable={!pending}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={20000}
      />
      <Text style={s.muted}>Приоритет</Text>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {(['low', 'normal', 'high'] as const).map((value) => (
          <Pressable
            accessibilityRole="radio"
            disabled={pending}
            accessibilityState={{ checked: value === priority }}
            key={value}
            onPress={() => setPriority(value)}
            style={{
              justifyContent: 'center',
              minHeight: 48,
              paddingHorizontal: 5,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: value === priority ? c.action : c.line,
            }}
          >
            <Priority value={value} />
          </Pressable>
        ))}
      </View>
      <View>
        <DateField label="Начало" value={start} onChange={startDate} disabled={pending} />
        <DateField label="Срок" value={due} onChange={dueDate} disabled={pending} />
      </View>
      {!valid && (
        <Text accessibilityRole="alert" style={{ color: c.red }}>
          Срок не может быть раньше начала.
        </Text>
      )}
      <Button
        label={initial ? 'Сохранить' : placement ? 'Создать задачу' : 'Добавить во входящие'}
        icon={Check}
        disabled={!valid || !!stale || pending || !title.trim()}
        onPress={save}
      />
      {initial && <Button label="Отменить правки" kind="quiet" onPress={close} disabled={pending} />}
    </View>
  )
}
function Location({ location: p }: { location: M['Location'] }) {
  const [open, toggle] = useState(false)
  const { run, pending } = useWrite()
  const url = `boards/${p.board_id}/placements/${p.id}`
  return (
    <View style={[s.card, { gap: 4, paddingBottom: 6 }]}>
      <View style={s.row}>
        <Columns3 color={c.muted} size={17} />
        <Text style={[s.title, s.grow]}>{p.board_name}</Text>
      </View>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={'Колонка: ' + p.column_name}
          style={[s.row, { flexGrow: 1, flexBasis: 120, minHeight: 48, gap: 4 }]}
          onPress={() => toggle(!open)}
        >
          <Text style={[s.text, { flexShrink: 1 }]}>{p.column_name}</Text>
          {open ? <ChevronUp size={16} color={c.ink} /> : <ChevronDown size={16} color={c.ink} />}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[s.row, { minHeight: 48, gap: 5, maxWidth: '100%' }]}
          accessibilityLabel={'Комментарии: ' + p.board_name}
          onPress={() =>
            router.push({
              pathname: '/comments',
              params: { board: p.board_id, placement: p.id, task: p.task_id },
            })
          }
        >
          <MessageSquare size={17} color={c.action} />
          <Text style={{ color: c.action, fontWeight: '600', flexShrink: 1 }}>Комментарии</Text>
        </Pressable>
      </View>
      {open && (
        <>
          <Columns
            id={p.board_id}
            blocked={pending}
            current={p.column_id}
            choose={(_, id) =>
              run(
                url,
                'PATCH',
                {
                  layout_version: p.layout_version,
                  column_id: id,
                  before_placement_id: null,
                } satisfies M['Move'],
                undefined,
                () => toggle(false),
              )
            }
          />
          <Button
            label="Снять с доски"
            disabled={pending}
            kind="danger"
            onPress={() =>
              Alert.alert('Снять с доски?', 'Обсуждение на этой доске будет удалено.', [
                { text: 'Отмена', style: 'cancel' },
                {
                  text: 'Снять',
                  style: 'destructive',
                  onPress: () => run(url, 'DELETE', undefined, p.layout_version),
                },
              ])
            }
          />
        </>
      )}
    </View>
  )
}
function Columns({
  id,
  choose,
  blocked,
  current,
}: {
  id: string
  choose: (board: M['BoardSnapshot'], id: string) => void
  blocked: boolean
  current?: string
}) {
  const query = useData<M['BoardSnapshot']>(`boards/${id}`)
  const data = query.data
  return (
    <>
      <State query={query} />
      {data && !query.error && (
        <>
          <Text style={s.muted}>{current ? 'Переместить в колонку' : 'Выберите колонку'}</Text>
          {data.columns.map((col) => (
            <Button
              label={col.name}
              key={col.id}
              disabled={blocked || col.id === current}
              kind="quiet"
              onPress={() => choose(data, col.id)}
            />
          ))}
        </>
      )}
    </>
  )
}
function Publish({ task, close }: { task: Task; close: () => void }) {
  const [id, select] = useState('')
  const query = useData<M['Board'][]>('boards')
  const { run, pending } = useWrite()
  const options = query.data?.filter((board) => !task.placements.some((p) => p.board_id === board.id))
  return (
    <View style={s.card}>
      <Text style={s.title}>Добавить на доску</Text>
      <State query={query} />
      {!query.error && options?.length === 0 && <Text style={s.muted}>Нет других доступных досок</Text>}
      {!query.error &&
        options?.map((b) => (
          <View key={b.id} style={{ gap: 10 }}>
            <Button
              label={b.name}
              kind={id === b.id ? 'primary' : 'quiet'}
              onPress={() => select(b.id)}
              disabled={pending}
            />
            {id === b.id && (
              <Columns
                id={id}
                blocked={pending}
                choose={(board, column_id) =>
                  run(
                    `boards/${id}/placements`,
                    'POST',
                    {
                      column_id,
                      task_id: task.id,
                      layout_version: board.layout_version,
                    } satisfies M['Publish'],
                    undefined,
                    close,
                  )
                }
              />
            )}
          </View>
        ))}
      <Button label="Отмена" kind="quiet" disabled={pending} onPress={close} />
    </View>
  )
}
