import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Columns3, Pencil, Send, Trash2 } from 'lucide-react-native'
import { HttpError, type M, useData, useWrite } from '../src/api'
import { Button, Field, Header, Icon, State, c, s } from '../src/ui'

type Comment = M['Comment']
type Draft = Pick<Comment, 'body' | 'version'>
export default function Comments() {
  const { board, placement, task } = useLocalSearchParams<{
    board: string
    placement: string
    task: string
  }>()
  const [before, setBefore] = useState('')
  const [body, setBody] = useState('')
  const [compact, setCompact] = useState(false)
  // SSE can move the oldest message off a full page while it is being edited.
  const [edits, setEdits] = useState<Record<string, Draft>>({})
  const history = useRef<ScrollView>(null)
  const pinned = useRef(true)
  const detail = useData<M['TaskDetail']>(`tasks/${encodeURIComponent(task)}`)
  const path = `boards/${encodeURIComponent(board)}/placements/${encodeURIComponent(placement)}/comments`
  const query = useData<Comment[]>(path + (before ? '?before=' + before : ''))
  const { pending, run } = useWrite()
  const location = detail.data?.placements.find((p) => p.board_id === board && p.id === placement)
  const visible = !detail.error && !query.error && !!location && !!query.data
  // A deleted cursor also produces 404. Confirm it on the uncursored thread
  // before treating it as loss of access and discarding local drafts.
  const missingCursor = !!before && query.error instanceof HttpError && query.error.status === 404
  const denied =
    (!!detail.data && !location) ||
    [detail.error, missingCursor ? null : query.error].some(
      (error) => error instanceof HttpError && [401, 403, 404].includes(error.status),
    )
  useEffect(() => {
    if (denied) {
      setEdits({})
      setBody('')
    } else if (missingCursor) {
      pinned.current = true
      setBefore('')
    }
  }, [denied, missingCursor])
  function updateEdit(id: string, value: Draft | null) {
    setEdits((previous) => {
      const next = { ...previous }
      if (value) next[id] = value
      else delete next[id]
      return next
    })
  }
  const items = query.data ?? []
  function page(cursor: string) {
    pinned.current = true
    setBefore(cursor)
  }
  function follow() {
    requestAnimationFrame(() => {
      if (pinned.current) history.current?.scrollToEnd({ animated: false })
    })
  }
  function rememberPosition({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) {
    pinned.current = e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y < 48
  }
  function send() {
    if (!body.trim() || pending || !visible) return
    void run(path, 'POST', { body: body.trim() }, undefined, () => {
      pinned.current = true
      setBody('')
      follow()
    })
  }
  return (
    <View style={s.grow} onLayout={(e) => setCompact(e.nativeEvent.layout.height < 430)}>
      <Header
        title={compact && visible ? `${location.board_name} · ${detail.data?.title}` : 'Комментарии'}
      />
      {visible && !compact && (
        <View style={{ backgroundColor: 'white', borderBottomWidth: 1, borderColor: c.line }}>
          <View style={[s.stack, { gap: 4, paddingVertical: 10 }]}>
            <Text style={s.title} numberOfLines={2}>
              {detail.data?.title}
            </Text>
            <View style={s.row}>
              <Columns3 color={c.muted} size={15} />
              <Text style={[s.muted, s.grow]} numberOfLines={1}>
                {location.board_name}
              </Text>
            </View>
          </View>
        </View>
      )}
      <ScrollView
        key={before}
        ref={history}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.stack, { gap: 8 }]}
        onContentSizeChange={follow}
        onLayout={follow}
        onScrollEndDrag={rememberPosition}
        onMomentumScrollEnd={rememberPosition}
      >
        {query.error || !query.data ? (
          <State query={query} />
        ) : detail.error || !detail.data ? (
          <State query={detail} />
        ) : !location ? (
          <Text style={s.muted}>Обсуждение больше недоступно.</Text>
        ) : (
          <>
            {items.length === 50 && (
              <Button kind="quiet" label="Более ранние" onPress={() => page(items[0].id)} />
            )}
            {items.length === 0 && (
              <Text style={s.muted}>{before ? 'Начало обсуждения' : 'Комментариев пока нет'}</Text>
            )}
            {items.map((item) => (
              <Message
                key={item.id}
                item={item}
                path={path + '/' + item.id}
                draft={edits[item.id]}
                set={(value) => updateEdit(item.id, value)}
              />
            ))}
          </>
        )}
      </ScrollView>
      {before ? (
        <Button kind="quiet" label="К последним сообщениям" onPress={() => page('')} />
      ) : (
        visible && (
          <View style={{ backgroundColor: 'white', borderTopColor: c.line, borderTopWidth: 1 }}>
            <View style={[s.stack, s.row, { paddingVertical: 8, alignItems: 'flex-end' }]}>
              <TextInput
                accessibilityLabel="Комментарий на этой доске"
                placeholder="Написать сообщение…"
                placeholderTextColor={c.muted}
                multiline
                value={body}
                onFocus={() => {
                  pinned.current = true
                  follow()
                }}
                editable={!pending}
                onChangeText={setBody}
                maxLength={4000}
                style={[s.input, s.grow, { maxHeight: compact ? 72 : 112 }]}
              />
              <Pressable
                accessibilityLabel="Отправить"
                accessibilityRole="button"
                disabled={!body.trim() || pending}
                onPress={send}
                style={({ pressed }) => ({
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: body.trim() && !pending ? c.action : c.canvas,
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                <Send size={20} color={body.trim() && !pending ? 'white' : c.muted} />
              </Pressable>
            </View>
          </View>
        )
      )}
    </View>
  )
}

function Message({
  item,
  path,
  draft,
  set,
}: {
  item: Comment
  path: string
  draft?: Draft
  set: (draft: Draft | null) => void
}) {
  const { pending, run } = useWrite()
  const stale = draft && draft.version !== item.version
  return (
    <View style={[s.card, { padding: 12, gap: 6 }]}>
      <View style={s.row}>
        <View style={s.grow}>
          <Text style={[s.text, { fontWeight: '600' }]}>{item.author}</Text>
          <Text style={s.muted}>
            {new Date(item.created_at).toLocaleString('ru-RU')}
            {item.updated_at ? ' · изм.' : ''}
          </Text>
        </View>
        {item.can_edit && !draft && (
          <>
            <Icon
              label="Изменить комментарий"
              icon={Pencil}
              onPress={() => set({ body: item.body, version: item.version })}
            />
            <Icon
              label="Удалить комментарий"
              icon={Trash2}
              disabled={pending}
              onPress={() =>
                Alert.alert('Удалить комментарий?', undefined, [
                  { text: 'Отмена', style: 'cancel' },
                  {
                    text: 'Удалить',
                    style: 'destructive',
                    onPress: () => run(path, 'DELETE', undefined, item.version),
                  },
                ])
              }
            />
          </>
        )}
      </View>
      {draft && item.can_edit ? (
        <>
          <Field
            multiline
            maxLength={4000}
            label="Текст"
            editable={!pending}
            value={draft.body}
            onChangeText={(body) => set({ ...draft, body })}
          />
          {stale && (
            <Text style={s.muted}>Сообщение изменилось. Отмените правки и откройте его заново.</Text>
          )}
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button kind="quiet" label="Отмена" disabled={pending} onPress={() => set(null)} />
            <Button
              label="Сохранить"
              disabled={!!stale || pending || !draft.body.trim()}
              onPress={() => run(path, 'PATCH', draft, undefined, () => set(null))}
            />
          </View>
        </>
      ) : (
        <Text style={s.text} selectable>
          {item.body}
        </Text>
      )}
    </View>
  )
}
