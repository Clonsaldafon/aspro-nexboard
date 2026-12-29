import { Text, View } from 'react-native'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react-native'

export function Priority({ value, compact }: { value: string; compact?: boolean }) {
  const [label, color, backgroundColor] =
    value === 'low'
      ? ['Низкий', '#1B7459', '#DEF1E8']
      : value === 'normal'
        ? ['Обычный', '#58666F', '#EDF0F1']
        : ['Высокий', '#A23321', '#FCE8E6']
  if (compact) {
    const Symbol = value === 'high' ? ArrowUp : value === 'low' ? ArrowDown : Minus
    return (
      <View
        accessible
        accessibilityLabel={`Приоритет: ${label}`}
        style={{ backgroundColor, padding: 4, borderRadius: 6 }}
      >
        <Symbol color={color} size={15} strokeWidth={2.5} />
      </View>
    )
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor,
      }}
    >
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ fontWeight: '600', fontSize: 12, color }}>{label}</Text>
    </View>
  )
}
