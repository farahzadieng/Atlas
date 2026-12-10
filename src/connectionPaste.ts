const fieldLabels = {
  url: /^(?:api[ _-]*url|pocketbase[ _-]*url|url|آدرس\s*(?:api|سرویس|دیتابیس))$/i,
  email: /^(?:user[ _-]*email|email|ایمیل(?:\s*(?:حساب|کاربر))?)$/i,
  userId: /^(?:user[ _-]*id|id|شناسه(?:[ٔ‌\s]*کاربر)?(?:\s*\(اختیاری\))?)$/i,
  password:
    /^(?:user[ _-]*(?:pass|password)|password|رمز(?:\s*(?:کاربر|عبور))?)$/i,
}

export type ConnectionField = keyof typeof fieldLabels

function trimCopiedValue(value: string) {
  return value
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/(?:\s|&nbsp;|&#x20;|&#32;)+$/gi, '')
    .trimStart()
}

export function parseConnectionPaste(field: ConnectionField, text: string) {
  const values: Partial<Record<ConnectionField, string>> = {}
  for (const line of text.split(/\r?\n/)) {
    const pair =
      line.trimStart().match(/^([^:=]{1,48})\s*[:=][ \t]+(.*)$/) ??
      line.trimStart().match(/^([a-z][a-z _-]+)[:=](.*)$/i)
    if (!pair) continue
    for (const name of Object.keys(fieldLabels) as ConnectionField[]) {
      if (!fieldLabels[name].test(pair[1].trim())) continue
      const value = name === 'password' ? pair[2] : trimCopiedValue(pair[2])
      if (value) values[name] = value
      break
    }
  }

  if (Object.keys(values).length) return values
  if (field === 'password') return null

  const value = trimCopiedValue(
    text.split(/\r?\n/).find((line) => trimCopiedValue(line)) ?? '',
  )
  const firstValue =
    field === 'url'
      ? value.match(/^(https?:\/\/\S+)(?=\s)/i)?.[1]
      : field === 'email'
        ? value.match(/^([^\s@]+@[^\s@]+\.[^\s@]+)(?=\s)/)?.[1]
        : undefined
  if (firstValue) return { [field]: firstValue }
  if (value && value !== text) return { [field]: value }
  return null
}
