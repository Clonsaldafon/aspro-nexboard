import { useEffect, useRef, useState } from 'react'
import { FlatList, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Plus, Settings2, X } from 'lucide-react-native'
import { type M, useData, useWrite } from '../src/api'
import { Button, Header, Icon, s, c, State } from '../src/ui'
import { TaskCard } from '../src/TaskCard'

const colors = ['#58666F', '#235C9E', '#865217', '#1B7459']
export default function Board() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const query = useData<M['BoardSnapshot']>(`boards/${encodeURIComponent(id)}`)
  const board = query.data
  return (
    <View style={s.grow}>
      <Header
        title={query.error ? 'Доска' : (board?.name ?? 'Доска')}
        action={
          board &&
          !query.error && (
            <Icon
              light
              label="Настройки и доступ"
              icon={Settings2}
              onPress={() => router.push({ pathname: '/settings', params: { id: board.id } })}
            />
          )
        }
      />
      <State query={query} />
      {board && !query.error && <Kanban board={board} />}
    </View>
  )
}
function Kanban({ board }: { board: M['BoardSnapshot'] }) {
  const { columns } = board
  const insets = useSafeAreaInsets()
  const { width: screenWidth } = useWindowDimensions()
  const width = screenWidth - insets.left - insets.right
  const scroll = useRef<ScrollView>(null)
  const tabs = useRef<ScrollView>(null)
  const positions = useRef<number[]>([])
  const [selected, select] = useState(columns[0]?.id)
  const index = Math.max(
    0,
    columns.findIndex((item) => item.id === selected),
  )
  const [moving, move] = useState<M['Card'] | null>(null)
  const write = useWrite()
  const version = useRef(board.layout_version)
  useEffect(() => {
    scroll.current?.scrollTo({ x: width * index, animated: true })
    tabs.current?.scrollTo({ x: Math.max(0, (positions.current[index] ?? 0) - 36), animated: true })
  }, [index, width])
  const add = (col: string) => router.push({ pathname: '/task', params: { board: board.id, col } })
  return (
    <>
      <View style={{ backgroundColor: 'white', borderBottomColor: c.line, borderBottomWidth: 1 }}>
        <ScrollView
          horizontal
          ref={tabs}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 10 }}
        >
          {columns.map((col, i) => {
            const active = index === i
            return (
              <Pressable
                key={col.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onLayout={(e) => {
                  positions.current[i] = e.nativeEvent.layout.x
                }}
                onPress={() => select(col.id)}
                style={[
                  s.row,
                  {
                    paddingHorizontal: 10,
                    minHeight: 54,
                    borderBottomWidth: 3,
                    borderBottomColor: active ? c.brand : 'transparent',
                  },
                ]}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    backgroundColor: colors[col.color_index % 4],
                  }}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    maxWidth: width * 0.56,
                    fontSize: 15,
                    fontWeight: '600',
                    color: active ? c.ink : c.muted,
                  }}
                >
                  {col.name}
                </Text>
                <Text
                  style={{
                    fontWeight: '600',
                    fontSize: 13,
                    color: c.muted,
                    backgroundColor: c.canvas,
                    borderRadius: 6,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                  }}
                >
                  {col.cards.length}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </View>
      <ScrollView
        horizontal
        ref={scroll}
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const col = columns[Math.round(e.nativeEvent.contentOffset.x / width)]
          if (col) select(col.id)
        }}
      >
        {columns.map((col, i) => (
          <View key={col.id} style={{ width, paddingBottom: insets.bottom + 12 }}>
            <FlatList
              data={col.cards}
              keyExtractor={(item) => item.placement.id}
              contentContainerStyle={[s.stack, { gap: 0 }]}
              renderItem={({ item }) => (
                <TaskCard
                  task={item.task}
                  card={item}
                  move={() => {
                    version.current = board.layout_version
                    move(item)
                  }}
                />
              )}
              ListEmptyComponent={
                <View style={s.center}>
                  <Text style={s.title}>{col.name}</Text>
                  <Text style={s.muted}>Пока нет задач</Text>
                </View>
              }
            />
            <View style={{ paddingHorizontal: 16, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
              <Button icon={Plus} label="Добавить задачу" onPress={() => add(col.id)} />
            </View>
          </View>
        ))}
      </ScrollView>
      <Modal visible={!!moving} transparent animationType="slide" onRequestClose={() => move(null)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#10181866' }}>
          <Pressable accessibilityLabel="Отмена" style={s.grow} onPress={() => move(null)} />
          <View
            style={{
              backgroundColor: 'white',
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              maxHeight: '80%',
              padding: 20,
              paddingBottom: insets.bottom + 20,
              gap: 12,
            }}
          >
            <View style={s.row}>
              <Text style={[s.title, s.grow]}>Переместить {moving?.task.key}</Text>
              <Icon icon={X} label="Закрыть" onPress={() => move(null)} />
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              {moving &&
                columns.map((col) => (
                  <Button
                    key={col.id}
                    label={col.name}
                    kind="quiet"
                    disabled={write.pending || moving.placement.column_id === col.id}
                    onPress={() => {
                      void write.run(
                        `boards/${board.id}/placements/${moving.placement.id}`,
                        'PATCH',
                        {
                          column_id: col.id,
                          before_placement_id: null,
                          layout_version: version.current,
                        },
                        undefined,
                        () => {
                          select(col.id)
                        },
                      )
                      move(null)
                    }}
                  />
                ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  )
}
