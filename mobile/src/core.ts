export function events(onEvent: (event: string) => void) {
  let buffer = ''
  return (chunk: string) => {
    const records = (buffer + chunk).split(/\r?\n\r?\n/)
    buffer = records.pop()!
    for (const record of records) {
      const event = record.match(/^event: *(\w+)/m)?.[1]
      if (event) onEvent(event)
    }
  }
}

export function beforeId(items: { id: string }[], index: number, step: 1 | -1) {
  return items[index + (step === 1 ? 2 : -1)]?.id ?? null
}
