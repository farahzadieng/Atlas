import { describe, expect, it } from 'vitest'
import { parseConnectionPaste } from './connectionPaste'

describe('PocketBase connection paste', () => {
  it('fills recognized fields from a pasted settings block without including labels or notes', () => {
    const clipboard = [
      'اطلاعات اتصال',
      'API-URL: https://db.example.com&#x20;',
      'USER-EMAIL=member@example.com',
      'USER-ID:abc123',
      'USER-PASS: example:pass=word',
      'Use the same account on all devices.',
    ].join('\r\n')
    expect(parseConnectionPaste('url', clipboard)).toEqual({
      url: 'https://db.example.com',
      email: 'member@example.com',
      userId: 'abc123',
      password: 'example:pass=word',
    })
  })

  it('handles a labeled value or a URL followed by a description', () => {
    expect(
      parseConnectionPaste('userId', 'شناسهٔ کاربر: abc123\u200f '),
    ).toEqual({ userId: 'abc123' })
    expect(
      parseConnectionPaste('url', 'https://db.example.com (آدرس سرویس)'),
    ).toEqual({ url: 'https://db.example.com' })
    expect(
      parseConnectionPaste('url', 'https://db.example.com\nتوضیحات بیشتر'),
    ).toEqual({ url: 'https://db.example.com' })
  })

  it('lets the browser insert a raw password without changing its characters', () => {
    expect(parseConnectionPaste('password', ' a:b c &nbsp; ')).toBeNull()
  })
})
