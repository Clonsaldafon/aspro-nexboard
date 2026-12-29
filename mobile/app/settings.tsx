import { useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react-native'
import { type M, useData, useWrite } from '../src/api'
import { beforeId } from '../src/core'
import { Button, Field, Icon, Screen, State, s } from '../src/ui'

function confirm(title: string, message: string, action: () => void) {
  Alert.alert(title, message, [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Подтвердить', style: 'destructive', onPress: action },
  ])
}
export default function Settings() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const query = useData<M['BoardSnapshot']>(`boards/${encodeURIComponent(id)}`)
  const b = query.data
  return (
    <Screen title="Настройки и доступ">
      <State query={query} />
      {b && !query.error && <SettingsBody board={b} />}
    </Screen>
  )
}
function SettingsBody({ board: b }: { board: M['BoardSnapshot'] }) {
  const owner = b.role === 'owner'
  const url = `boards/${b.id}`
  const version = b.layout_version
  const members = useData<M['Member'][]>(url + '/members')
  const { run, pending } = useWrite()
  const [email, setEmail] = useState('')
  const [draft, set] = useState<{ target: string; name: string; version: number } | null>(null)
  function edit(target: string, name = '') {
    set({ target, name, version })
  }
  function editor(target: string) {
    if (!draft || draft.target !== target) return null
    const add = target === url + '/columns'
    return (
      <View style={{ gap: 10 }}>
        <Field
          label={target === url ? 'Название доски' : 'Название колонки'}
          autoFocus
          editable={!pending}
          maxLength={100}
          value={draft.name}
          onChangeText={(name) => set({ ...draft, name })}
        />
        {draft.version !== version && (
          <Text style={s.muted}>Доска изменилась. Откройте редактирование заново.</Text>
        )}
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Button kind="quiet" label="Отмена" disabled={pending} onPress={() => set(null)} />
          <Button
            label={add ? 'Добавить' : 'Сохранить'}
            disabled={pending || !draft.name.trim() || draft.version !== version}
            onPress={() =>
              run(target, add ? 'POST' : 'PATCH', { name: draft.name.trim() }, draft.version, () =>
                set(null),
              )
            }
          />
        </View>
      </View>
    )
  }
  return (
    <>
      <View style={s.card}>
        <View style={s.row}>
          <Text style={[s.title, s.grow]}>{b.name}</Text>
          {owner && <Icon icon={Pencil} label="Переименовать доску" onPress={() => edit(url, b.name)} />}
        </View>
        {editor(url)}
      </View>
      <Text style={s.title}>Колонки</Text>
      <View style={s.card}>
        {b.columns.map((col, i) => {
          const target = `${url}/columns/${col.id}`
          function move(step: 1 | -1) {
            void run(target, 'PATCH', { before_column_id: beforeId(b.columns, i, step) }, version)
          }
          const selected = draft?.target === target
          return (
            <View key={col.id} style={{ gap: 8 }}>
              <View style={s.row}>
                <Text style={[s.text, s.grow]}>{col.name}</Text>
                {owner && (
                  <>
                    <Icon
                      icon={ArrowUp}
                      disabled={pending || !i}
                      label={`${col.name} выше`}
                      onPress={() => move(-1)}
                    />
                    <Icon
                      icon={ArrowDown}
                      disabled={pending || i === b.columns.length - 1}
                      label={`${col.name} ниже`}
                      onPress={() => move(1)}
                    />
                    <Icon
                      icon={Pencil}
                      label={`Изменить ${col.name}`}
                      onPress={() => edit(target, col.name)}
                    />
                  </>
                )}
              </View>
              {editor(target)}
              {selected && (
                <Button
                  kind="danger"
                  label="Удалить колонку"
                  disabled={pending}
                  onPress={() =>
                    confirm('Удалить колонку?', 'Удалить можно только пустую колонку.', () =>
                      run(target, 'DELETE', undefined, version, () => set(null)),
                    )
                  }
                />
              )}
            </View>
          )
        })}
        {owner &&
          (editor(url + '/columns') ?? (
            <Button
              icon={Plus}
              label="Новая колонка"
              kind="quiet"
              onPress={() => edit(url + '/columns')}
            />
          ))}
      </View>
      <Text style={s.title}>Участники</Text>
      <View style={s.card}>
        <State query={members} />
        {!members.error &&
          members.data?.map((member) => (
            <View key={member.id} style={s.row}>
              <View style={s.grow}>
                <Text style={s.text}>{member.email}</Text>
                <Text style={s.muted}>{member.role === 'owner' ? 'Владелец' : 'Участник'}</Text>
              </View>
              {owner && member.role !== 'owner' && (
                <Icon
                  icon={UserMinus}
                  disabled={pending}
                  label={`Отозвать доступ ${member.email}`}
                  onPress={() =>
                    confirm('Отозвать доступ?', 'Участник больше не увидит эту доску.', () =>
                      run(`${url}/members/${member.id}`, 'DELETE'),
                    )
                  }
                />
              )}
            </View>
          ))}
        {owner && (
          <>
            <Field
              label="Почта участника"
              placeholder="name@example.com"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
            />
            <Button
              label="Пригласить"
              icon={UserPlus}
              disabled={pending || !email.trim()}
              onPress={() =>
                run(url + '/members', 'POST', { email: email.trim() }, undefined, () => setEmail(''))
              }
            />
          </>
        )}
      </View>
      {owner && (
        <Button
          label="Удалить доску"
          kind="danger"
          icon={Trash2}
          disabled={pending}
          onPress={() =>
            confirm('Удалить доску?', 'Колонки будут удалены. Сами задачи сохранятся.', () =>
              run(url, 'DELETE', undefined, version, () => router.dismissAll()),
            )
          }
        />
      )}
    </>
  )
}
