import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { CalendarDays, Layers, ArrowRightLeft, MessageSquare } from 'lucide-react-native'
import type { M } from './api'
import { Priority } from './Priority'
import { Icon, s, c } from './ui'

export function TaskCard({
  task,
  card,
  move,
}: {
  task: M['TaskSummary']
  card?: M['Card']
  move?: () => void
}) {
  const date = task.due_date
  const late = date && new Date(date + 'T23:59:59') < new Date()
  const count = card?.visible_board_count ?? 0
  const comments = card?.comment_count ?? 0
  return (
    <View style={[s.card, { padding: 0, marginBottom: 10, gap: 0, boxShadow: '0 2px 0 #E7EAE5' }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/task', params: { id: task.id } })}
        style={({ pressed }) => ({ padding: 15, gap: 10, opacity: pressed ? 0.6 : 1 })}
      >
        <View style={[s.row, { paddingRight: move ? 40 : 0 }]}>
          <Text style={[s.muted, { fontWeight: '600', fontSize: 13 }]}>{task.key}</Text>
          <Priority value={task.priority} />
        </View>
        <Text numberOfLines={5} style={[s.text, { fontWeight: '600', fontSize: 17, lineHeight: 24 }]}>
          {task.title}
        </Text>
        {(date || count > 1 || comments > 0) && (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {comments > 0 && (
              <>
                <MessageSquare size={16} color={c.muted} />
                <Text style={s.muted}>{comments}</Text>
              </>
            )}
            {date && (
              <>
                <CalendarDays size={16} color={late ? c.red : c.muted} />
                <Text style={[s.muted, late && { color: c.red }]}>
                  {date.split('-').reverse().join('.')}
                </Text>
              </>
            )}
            {count > 1 && (
              <>
                <Layers color={c.muted} size={16} />
                <Text style={s.muted}>Доски: {count}</Text>
              </>
            )}
          </View>
        )}
      </Pressable>
      {move && (
        <View style={{ position: 'absolute', right: 1, top: 2 }}>
          <Icon icon={ArrowRightLeft} label={`Переместить ${task.key}`} onPress={move} />
        </View>
      )}
    </View>
  )
}
