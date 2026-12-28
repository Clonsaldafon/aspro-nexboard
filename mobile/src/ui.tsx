import { type ReactNode } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { ArrowLeft, type LucideIcon } from 'lucide-react-native'
import Svg, { Path } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export const c = {
  nav: '#1C2526',
  ink: '#192123',
  muted: '#606B6B',
  line: '#DCE0DC',
  brand: '#FF704B',
  action: '#C73E24',
  canvas: '#F3F4F1',
  red: '#B23426',
}
export const s = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: 'white',
    gap: 12,
    borderWidth: 1,
    borderColor: c.line,
  },
  title: { fontSize: 18, fontWeight: '700', letterSpacing: -0.35, color: c.ink },
  heading: { fontSize: 27, fontWeight: '700', letterSpacing: -0.7, color: c.ink },
  text: { fontSize: 16, lineHeight: 22, color: c.ink },
  muted: { fontSize: 14, lineHeight: 20, color: c.muted },
  stack: { padding: 16, gap: 14, width: '100%', maxWidth: 720, alignSelf: 'center' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  input: {
    fontSize: 16,
    color: c.ink,
    borderWidth: 1,
    borderColor: '#B9C1BF',
    backgroundColor: 'white',
    borderRadius: 10,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
})
export function Logo() {
  return (
    <View style={s.row}>
      <Svg width={30} height={24} viewBox="0 0 30 24">
        <Path fill={c.brand} d="M0 24 6 0H12L20 14 23 0H30L24 24H18L10 10 7 24Z" />
      </Svg>
      <Text style={{ color: 'white', fontSize: 18, fontWeight: '800', letterSpacing: 1 }}>
        NEXBOARD
      </Text>
    </View>
  )
}
export function Icon({
  icon: Pic,
  label,
  onPress,
  light = false,
  disabled = false,
}: {
  icon: LucideIcon
  label: string
  onPress: () => void
  light?: boolean
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 48,
        width: 48,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.3 : pressed ? 0.5 : 1,
      })}
    >
      <Pic size={22} color={light ? 'white' : c.ink} />
    </Pressable>
  )
}
export function Button({
  label,
  onPress,
  disabled,
  kind = 'primary',
  icon: Pic,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  kind?: 'primary' | 'quiet' | 'danger'
  icon?: LucideIcon
}) {
  const color = kind === 'primary' ? 'white' : kind === 'quiet' ? c.ink : c.red
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        {
          minHeight: 50,
          borderRadius: 11,
          justifyContent: 'center',
          paddingHorizontal: 14,
          paddingVertical: 10,
          opacity: disabled ? 0.45 : pressed ? 0.68 : 1,
          backgroundColor: kind === 'primary' ? c.action : kind === 'danger' ? '#FCE8E6' : '#E9EDE9',
        },
      ]}
    >
      {Pic && <Pic size={20} color={color} />}
      <Text style={{ color, fontSize: 16, fontWeight: '600', flexShrink: 1 }}>{label}</Text>
    </Pressable>
  )
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.muted, { fontWeight: '600' }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#78817D"
        selectionColor={c.brand}
        {...props}
        style={[s.input, props.multiline && { minHeight: 100, textAlignVertical: 'top' }, props.style]}
      />
    </View>
  )
}
export function back() {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}
export function Header({ title, action, home }: { title: string; action?: ReactNode; home?: boolean }) {
  return (
    <View style={[s.row, { backgroundColor: c.nav, minHeight: 60, paddingHorizontal: 6 }]}>
      {home ? (
        <View style={{ flex: 1, paddingLeft: 12 }}>
          <Logo />
        </View>
      ) : (
        <>
          <Icon label="Назад" icon={ArrowLeft} onPress={back} light />
          <Text numberOfLines={1} style={[s.title, s.grow, { color: 'white' }]}>
            {title}
          </Text>
        </>
      )}
      {action}
    </View>
  )
}
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.grow}>
      <Header title={title} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.stack, { paddingBottom: bottom + 32 }]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
export function State({
  query,
}: {
  query: { data: unknown; error: Error | null; refetch: () => unknown }
}) {
  if (query.error)
    return (
      <View style={s.center}>
        <Text accessibilityRole="alert" style={s.text}>
          {query.error.message}
        </Text>
        <Button label="Повторить" kind="quiet" onPress={() => query.refetch()} />
      </View>
    )
  return query.data ? null : <ActivityIndicator size="large" color={c.action} style={{ margin: 32 }} />
}
