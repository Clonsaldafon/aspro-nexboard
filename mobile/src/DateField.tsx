import { useState } from 'react'
import { Keyboard, Modal, Platform, Pressable, Text, View } from 'react-native'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { CalendarDays, X } from 'lucide-react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { calendarDate, dateLabel, pickerDate } from './dates'
import { Button, Icon, c, s } from './ui'

export function DateField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string
  value: string
  onChange: (day: string) => void
  disabled: boolean
}) {
  const [draft, setDraft] = useState<Date | null>(null)
  const close = () => setDraft(null)
  function open() {
    Keyboard.dismiss()
    const date = pickerDate(value)
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: date,
        mode: 'date',
        positiveButton: { label: 'Выбрать', textColor: c.action },
        negativeButton: { label: 'Отмена', textColor: c.muted },
        onChange: (event, day) => {
          if (event.type === 'set' && day) onChange(calendarDate(day))
        },
      })
    } else setDraft(date)
  }
  return (
    <View style={[s.row, { borderBottomWidth: 1, borderColor: c.line }]}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={open}
        style={[s.grow, s.row, { minHeight: 48, flexWrap: 'wrap', alignContent: 'center' }]}
      >
        <CalendarDays size={18} color={c.muted} />
        <Text style={s.text}>{label}</Text>
        <Text style={[s.text, { color: c.action, fontWeight: '600' }]}>
          {value ? dateLabel(value) : 'Выбрать дату'}
        </Text>
      </Pressable>
      {!!value && (
        <Icon disabled={disabled} label={`Снять дату: ${label}`} icon={X} onPress={() => onChange('')} />
      )}
      {draft && (
        <Modal transparent animationType="slide" onRequestClose={close}>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#10181866' }}>
            <SafeAreaView edges={['bottom', 'left', 'right']} style={{ backgroundColor: 'white' }}>
              <View style={[s.row, { padding: 8, justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                <Button label="Отмена" kind="quiet" onPress={close} />
                <Text style={s.title}>{label}</Text>
                <Button
                  label="Готово"
                  onPress={() => {
                    onChange(calendarDate(draft))
                    close()
                  }}
                />
              </View>
              <DateTimePicker
                mode="date"
                display="spinner"
                locale="ru-RU"
                themeVariant="light"
                value={draft}
                onChange={(_, date) => {
                  if (date) setDraft(date)
                }}
              />
            </SafeAreaView>
          </View>
        </Modal>
      )}
    </View>
  )
}
