import { useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Pencil, Send, Trash2 } from 'lucide-react-native'
import { type M, useData, useWrite } from '../src/api'
import { Button, Field, Icon, Screen, State, s } from '../src/ui'

type Comment = M['Comment']
export default function Comments() {
  const { board, placement } = useLocalSearchParams<{ board: string; placement: string }>()
  const [before, setBefore] = useState('')
  const [body, setBody] = useState('')
  const path = `boards/${encodeURIComponent(board)}/placements/${encodeURIComponent(placement)}/comments`
  const query = useData<Comment[]>(path + (before ? '?before=' + before : ''))
  const { pending, run } = useWrite()
  const items = query.data
  return (
    <Screen title="Комментарии">
      <State query={query} />
      {before && <Button kind="quiet" label="К последним сообщениям" onPress={() => setBefore('')} />}
      {!query.error && items && (
        <>
          {!before && (
            <View style={s.card}>
              <Field
                label="Комментарий на этой доске"
                placeholder="Написать сообщение…"
                multiline
                value={body}
                editable={!pending}
                onChangeText={setBody}
                maxLength={4000}
              />
              <Button
                icon={Send}
                label="Отправить"
                disabled={!body.trim() || pending}
                onPress={() => run(path, 'POST', { body: body.trim() }, undefined, () => setBody(''))}
              />
            </View>
          )}
          {items.length === 0 && (
            <Text style={s.muted}>{before ? 'Начало обсуждения' : 'Комментариев пока нет'}</Text>
          )}
          {items
            .slice()
            .reverse()
            .map((item) => (
              <Message key={item.id} item={item} path={path + '/' + item.id} />
            ))}
          {items.length === 50 && (
            <Button kind="quiet" label="Более ранние" onPress={() => setBefore(items[0].id)} />
          )}
        </>
      )}
    </Screen>
  )
}

function Message({ item, path }: { item: Comment; path: string }) {
  const [draft, set] = useState<{ body: string; version: number } | null>(null)
  const { pending, run } = useWrite()
  const stale = draft && draft.version !== item.version
  return (
    <View style={s.card}>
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
      {draft ? (
        <>
          <Field
            multiline
            maxLength={4000}
            label="Текст"
            value={draft.body}
            onChangeText={(body) => set({ ...draft, body })}
          />
          {stale && (
            <Text style={s.muted}>Сообщение изменилось. Отмените правки и откройте его заново.</Text>
          )}
          <View style={s.row}>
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
