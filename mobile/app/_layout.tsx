import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Text,
  View,
} from 'react-native'
import { Stack } from 'expo-router'
import * as SecureStore from 'expo-secure-store'
import { SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { QueryClientProvider } from '@tanstack/react-query'
import { HttpError, type M, newCache, request, sessionKey, SessionContext, useSync } from '../src/api'
import { Button, c, s } from '../src/ui'
import { Login } from '../src/Login'

type Credentials = M['MobileSession']

// Edge-to-edge may leave the root at full height even with adjustResize.
// On Android the hide event reports a visible-frame height, not a screen Y.
function Window({ children }: { children: React.ReactNode }) {
  const [height, setHeight] = useState(0)
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null)
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKeyboardTop(e.endCoordinates.screenY))
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardTop(null))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return (
    <SafeAreaView
      edges={{ top: 'additive', left: 'additive', right: 'additive', bottom: 'maximum' }}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={{
        flex: 1,
        backgroundColor: c.nav,
        paddingBottom: keyboardTop === null ? 0 : Math.max(0, height - keyboardTop),
      }}
    >
      {Platform.OS === 'ios' ? (
        <KeyboardAvoidingView behavior="padding" style={s.grow}>
          {children}
        </KeyboardAvoidingView>
      ) : (
        children
      )}
    </SafeAreaView>
  )
}

export default function Layout() {
  const [auth, setAuth] = useState<Credentials | null>(null)
  const [restoring, setRestoring] = useState(true)
  const [error, setError] = useState('')
  const [clearing, setClearing] = useState(false)
  const [cache, setCache] = useState(newCache)
  const [generation, bump] = useState(0)
  const current = useRef('')
  const reset = useCallback(() => {
    setCache(newCache())
    bump((n) => n + 1)
  }, [])
  const clear = useCallback(
    async (token: string) => {
      if (current.current !== token) return
      current.current = ''
      setRestoring(true)
      setClearing(true)
      setError('')
      setAuth(null)
      reset()
      try {
        await SecureStore.deleteItemAsync(sessionKey)
        setClearing(false)
        setRestoring(false)
      } catch {
        setError('Не удалось очистить защищённое хранилище.')
      }
    },
    [reset],
  )
  const restore = useCallback(async () => {
    setError('')
    try {
      const token = await SecureStore.getItemAsync(sessionKey)
      current.current = token || ''
      if (token) setAuth({ token, user: await request<M['User']>(token, 'me') })
      setRestoring(false)
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) await clear(current.current)
      else setError(e instanceof HttpError ? e.message : 'Хранилище сессии недоступно.')
    }
  }, [clear])
  useEffect(() => {
    void restore()
  }, [restore])
  const session = useMemo(() => {
    if (!auth) return null
    const expire = () => {
      void clear(auth.token)
    }
    const logout = () =>
      Alert.alert('Выйти из аккаунта?', auth.user.email, [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Выйти',
          style: 'destructive',
          onPress: async () => {
            expire()
            try {
              await request(auth.token, 'auth/logout', 'POST')
            } catch (e) {
              if (!(e instanceof HttpError && e.status === 401))
                Alert.alert(
                  'Вы вышли на устройстве',
                  'Не удалось подтвердить завершение сессии на сервере.',
                )
            }
          },
        },
      ])
    return { ...auth, expire, logout }
  }, [auth, clear])
  const offline = useSync(session, cache, reset)
  return (
    <Window>
      <StatusBar style="light" />
      {restoring ? (
        <View style={[s.center, s.grow]}>
          {error ? (
            <>
              <Text style={{ color: 'white' }}>{error}</Text>
              <Button label="Повторить" onPress={clearing ? () => clear(current.current) : restore} />
              {!clearing && (
                <Button label="Забыть сессию" kind="quiet" onPress={() => clear(current.current)} />
              )}
            </>
          ) : (
            <ActivityIndicator color={c.brand} />
          )}
        </View>
      ) : !session ? (
        <Login
          enter={async (data) => {
            try {
              await SecureStore.setItemAsync(sessionKey, data.token, {
                keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
              })
            } catch {
              void request(data.token, 'auth/logout', 'POST').catch(() => {})
              throw Error('Не удалось сохранить сессию на устройстве')
            }
            current.current = data.token
            setAuth(data)
          }}
        />
      ) : (
        <SessionContext.Provider value={session}>
          <QueryClientProvider client={cache}>
            {offline && (
              <Text
                accessibilityLiveRegion="polite"
                style={{
                  padding: 8,
                  textAlign: 'center',
                  color: '#794419',
                  backgroundColor: '#FFF1D8',
                }}
              >
                Восстанавливаем соединение…
              </Text>
            )}
            <Stack
              key={generation}
              screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.canvas } }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="board" />
              <Stack.Screen name="settings" />
              <Stack.Screen name="task" />
              <Stack.Screen name="comments" />
            </Stack>
          </QueryClientProvider>
        </SessionContext.Provider>
      )}
    </Window>
  )
}
