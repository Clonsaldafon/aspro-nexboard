exports.origin = (address = 'http://127.0.0.1:3000') => {
  const url = new URL(address)
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) ||
    (address !== url.origin && address !== url.origin + '/')
  )
    throw Error('Укажите HTTPS origin без пути или http://127.0.0.1:3000 для adb reverse')
  return url.origin
}
