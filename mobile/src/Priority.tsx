import { Text, View } from 'react-native'

export function Priority({ value }: { value: string }) {
  const [label, color, backgroundColor] =
    value === 'low'
      ? ['Низкий', '#1B7459', '#DEF1E8']
      : value === 'normal'
        ? ['Обычный', '#58666F', '#EDF0F1']
        : ['Высокий', '#A23321', '#FCE8E6']
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 7,
        paddingVertical: 4,
        borderRadius: 6,
        backgroundColor,
      }}
    >
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ fontWeight: '600', fontSize: 12, color }}>{label}</Text>
    </View>
  )
}
