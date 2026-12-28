import { useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native'
import { ArrowRight } from 'lucide-react-native'
import { type M, request, server } from './api'
import { Button, Field, Logo, c, s } from './ui'

type Auth = { token: string; user: M['User'] }
export function Login({ enter }: { enter: (auth: Auth) => Promise<void> }) {
  const [register, toggle] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    if (busy) return
    if (!email.trim() || password.length < 8) {
      setError('Укажите почту и пароль от 8 символов')
      return
    }
    setBusy(true)
    setError('')
    try {
      await enter(
        await request<Auth>('', register ? 'mobile/register' : 'mobile/login', 'POST', {
          email: email.trim(),
          password,
        }),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.grow}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          padding: 24,
          gap: 32,
          maxWidth: 520,
          width: '100%',
          alignSelf: 'center',
        }}
      >
        <Logo />
        <View style={[s.card, { borderRadius: 20, padding: 22, gap: 18 }]}>
          <Text style={s.heading}>{register ? 'Регистрация' : 'Вход'}</Text>
          <Field
            label="Электронная почта"
            editable={!busy}
            value={email}
            onChangeText={setEmail}
            placeholder="name@example.com"
            autoComplete="email"
            autoCapitalize="none"
            keyboardType="email-address"
            autoCorrect={false}
          />
          <Field
            label="Пароль"
            editable={!busy}
            value={password}
            onChangeText={setPassword}
            autoComplete={register ? 'new-password' : 'current-password'}
            placeholder="От 8 символов"
            secureTextEntry
            maxLength={256}
            onSubmitEditing={submit}
          />
          {error && (
            <Text accessibilityRole="alert" style={{ color: c.red }}>
              {error}
            </Text>
          )}
          <Button
            label={busy ? 'Подключение…' : register ? 'Создать аккаунт' : 'Войти'}
            icon={ArrowRight}
            onPress={submit}
            disabled={busy}
          />
          <Button
            label={register ? 'Уже есть аккаунт' : 'Регистрация'}
            kind="quiet"
            disabled={busy}
            onPress={() => {
              toggle(!register)
              setError('')
              setPassword('')
            }}
          />
        </View>
        <Text style={[s.muted, { color: '#BFCAC6', textAlign: 'center' }]}>{server}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
