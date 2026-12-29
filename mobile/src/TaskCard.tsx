import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { CalendarDays, Layers, ArrowRightLeft, MessageSquare } from 'lucide-react-native'
import type { M } from './api'
import { Priority } from './Priority'
import { calendarDate, dateLabel } from './dates'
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
  const late = date && date < calendarDate(new Date())
  const count = card?.visible_board_count ?? 0
  const comments = card?.comment_count ?? 0
  return (
    <View style={[s.card, { padding: 0, marginBottom: 8, gap: 0, boxShadow: '0 1px 0 #E7EAE5' }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/task', params: { id: task.id } })}
        style={({ pressed }) => ({ padding: 12, gap: 7, minHeight: 48, opacity: pressed ? 0.6 : 1 })}
      >
        <View style={[s.row, { paddingRight: move ? 40 : 0, flexWrap: 'wrap' }]}>
          <Text style={[s.muted, { fontWeight: '600', fontSize: 13 }]}>{task.key}</Text>
          <Priority value={task.priority} />
        </View>
        <Text numberOfLines={5} style={[s.text, { fontWeight: '600' }]}>
          {task.title}
        </Text>
        {(date || count > 1 || comments > 0) && (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {comments > 0 && (
              <View style={[s.row, { gap: 4 }]}>
                <MessageSquare size={16} color={c.muted} />
                <Text style={s.muted}>{comments}</Text>
              </View>
            )}
            {date && (
              <View style={[s.row, { gap: 4 }]}>
                <CalendarDays size={16} color={late ? c.red : c.muted} />
                <Text style={[s.muted, late && { color: c.red }]}>{dateLabel(date)}</Text>
              </View>
            )}
            {count > 1 && (
              <View style={[s.row, { gap: 4 }]}>
                <Layers color={c.muted} size={16} />
                <Text style={s.muted}>Доски: {count}</Text>
              </View>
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
