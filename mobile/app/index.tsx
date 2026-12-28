import { useState } from 'react'
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronRight, Columns3, Inbox, LogOut, Plus, Users, LockKeyhole } from 'lucide-react-native'
import { type M, useData, useSession, useWrite } from '../src/api'
import { Button, Field, Header, Icon, s, c, State } from '../src/ui'
import { TaskCard } from '../src/TaskCard'

function Boards() {
  const query = useData<M['Board'][]>('boards')
  const [creating, create] = useState(false)
  const [name, set] = useState('')
  const { pending, run } = useWrite()
  const open = (id: string) => router.push({ pathname: '/board', params: { id } })
  function save() {
    if (name.trim())
      void run<M['BoardSnapshot']>('boards', 'POST', { name: name.trim() }, undefined, (b) => {
        create(false)
        set('')
        open(b.id)
      })
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.stack}>
      <View style={s.row}>
        <Text style={[s.heading, s.grow]}>Доски</Text>
        <Button label="Создать" icon={Plus} onPress={() => create(true)} />
      </View>
      {creating && (
        <View style={s.card}>
          <Field
            label="Название доски"
            autoFocus
            maxLength={100}
            value={name}
            onChangeText={set}
            onSubmitEditing={save}
          />
          <View style={s.row}>
            <Button kind="quiet" label="Отмена" disabled={pending} onPress={() => create(false)} />
            <Button label="Создать доску" disabled={pending || !name.trim()} onPress={save} />
          </View>
        </View>
      )}
      <State query={query} />
      {!query.error && query.data?.length === 0 && !creating && (
        <View style={s.center}>
          <Columns3 color={c.muted} size={38} />
          <Text style={s.text}>Создайте первую доску или запишите задачу во «Входящие».</Text>
        </View>
      )}
      {!query.error &&
        query.data?.map((b, i) => {
          const [bg, ink] = [
            ['#DCE9F9', '#235C9E'],
            ['#D6EBE1', '#1B7459'],
            ['#F6E6C9', '#865217'],
            ['#FBE0DA', '#A23927'],
          ][i % 4]
          const Pic = b.is_shared ? Users : LockKeyhole
          return (
            <Pressable
              accessibilityRole="button"
              key={b.id}
              onPress={() => open(b.id)}
              style={({ pressed }) => [s.card, s.row, { gap: 14, opacity: pressed ? 0.6 : 1 }]}
            >
              <View style={{ backgroundColor: bg, borderRadius: 12, padding: 12 }}>
                <Columns3 size={24} color={ink} />
              </View>
              <View style={[s.grow, { gap: 5 }]}>
                <Text numberOfLines={2} style={s.title}>
                  {b.name}
                </Text>
                <View style={s.row}>
                  <Pic size={14} color={c.muted} />
                  <Text style={s.muted}>
                    {b.role === 'member' ? 'Участник' : b.is_shared ? 'Общая · владелец' : 'Личная'}
                  </Text>
                </View>
              </View>
              <ChevronRight color={c.muted} size={19} />
            </Pressable>
          )
        })}
    </ScrollView>
  )
}
function Incoming() {
  const [offset, set] = useState(0)
  const query = useData<M['TaskPage']>(`tasks?scope=inbox&limit=50&offset=${offset}`)
  return (
    <View style={s.grow}>
      <View style={[s.row, { padding: 16 }]}>
        <Text style={[s.heading, s.grow]}>Входящие</Text>
        <Button label="Задача" icon={Plus} onPress={() => router.push('/task')} />
      </View>
      <State query={query} />
      {!query.error && query.data && (
        <FlatList
          data={query.data.items}
          contentContainerStyle={[s.stack, { paddingTop: 0, gap: 0 }]}
          renderItem={({ item }) => <TaskCard task={item} />}
          ListEmptyComponent={
            <View style={s.center}>
              <Inbox size={38} color={c.muted} />
              <Text style={s.text}>Здесь пока нет задач без доски</Text>
            </View>
          }
          ListFooterComponent={
            <View style={s.row}>
              {offset > 0 && <Button kind="quiet" label="Назад" onPress={() => set(offset - 50)} />}
              {query.data.has_more && <Button label="Дальше" onPress={() => set(offset + 50)} />}
            </View>
          }
        />
      )}
    </View>
  )
}
export default function Home() {
  const [inbox, select] = useState(false)
  const { bottom } = useSafeAreaInsets()
  const { logout, user } = useSession()
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.grow}>
      <Header
        title=""
        home
        action={<Icon light label={'Выйти: ' + user.email} icon={LogOut} onPress={logout} />}
      />
      {inbox ? <Incoming /> : <Boards />}
      <View style={[s.row, { backgroundColor: c.nav, paddingBottom: bottom }]}>
        {['Доски', 'Входящие'].map((name, i) => {
          const selected = !!i === inbox
          const Pic = i ? Inbox : Columns3
          const color = selected ? c.brand : '#D9E1DE'
          return (
            <Pressable
              key={name}
              onPress={() => select(!!i)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 10, gap: 4 }}
            >
              <Pic color={color} size={23} />
              <Text style={{ color, fontSize: 13, fontWeight: '600' }}>{name}</Text>
            </Pressable>
          )
        })}
      </View>
    </KeyboardAvoidingView>
  )
}
