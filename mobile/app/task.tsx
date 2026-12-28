import { useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Check, ChevronDown, Columns3, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react-native'
import { type M, useData, useWrite } from '../src/api'
import { Button, Field, Icon, Screen, State, back, c, s } from '../src/ui'
import { Priority } from '../src/Priority'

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
    task.start_date && 'Начало: ' + task.start_date,
    task.due_date && 'Срок: ' + task.due_date,
  ].filter(Boolean)
  return (
    <>
      <View style={s.card}>
        <View style={s.row}>
          <Priority value={task.priority} />
        </View>
        <Text selectable style={[s.heading, { fontSize: 23 }]}>
          {task.title}
        </Text>
        {interval.length > 0 && <Text style={s.muted}>{interval.join('\n')}</Text>}
        {!!task.description && (
          <Text selectable style={s.text}>
            {task.description}
          </Text>
        )}
        {task.can_edit && (
          <Button kind="quiet" label="Редактировать" icon={Pencil} onPress={() => edit(task)} />
        )}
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
          <Button icon={Plus} label="Добавить на доску" onPress={() => adding(true)} />
        ))}
      {task.can_delete && (
        <Button
          icon={Trash2}
          kind="danger"
          label="Удалить задачу"
          disabled={pending}
          onPress={() =>
            Alert.alert('Удалить задачу со всех досок?', 'Это действие нельзя отменить.', [
              { text: 'Отмена', style: 'cancel' },
              {
                text: 'Удалить',
                style: 'destructive',
                onPress: () => run(`tasks/${task.id}`, 'DELETE', undefined, task.version, back),
              },
            ])
          }
        />
      )}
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
  const valid =
    [start, due].every((date) => !date || /^\d{4}-\d{2}-\d{2}$/.test(date)) &&
    (!start || !due || start <= due)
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
        value={title}
        autoFocus={!initial}
        onChangeText={setTitle}
        placeholder="Что нужно сделать?"
        maxLength={240}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Field
        label="Описание"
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
      <View style={s.row}>
        <View style={s.grow}>
          <Field
            label="Начало"
            placeholder="ГГГГ-ММ-ДД"
            value={start}
            onChangeText={startDate}
            maxLength={10}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={s.grow}>
          <Field
            label="Срок"
            placeholder="ГГГГ-ММ-ДД"
            value={due}
            onChangeText={dueDate}
            maxLength={10}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </View>
      {!valid && <Text style={{ color: c.red }}>Проверьте формат дат и порядок начала и срока.</Text>}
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
    <View style={s.card}>
      <View style={s.row}>
        <Columns3 color={c.muted} size={20} />
        <Text style={[s.title, s.grow]}>{p.board_name}</Text>
        <Icon
          icon={MessageSquare}
          label={'Комментарии: ' + p.board_name}
          onPress={() =>
            router.push({ pathname: '/comments', params: { board: p.board_id, placement: p.id } })
          }
        />
      </View>
      <Button kind="quiet" label={p.column_name} icon={ChevronDown} onPress={() => toggle(!open)} />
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
