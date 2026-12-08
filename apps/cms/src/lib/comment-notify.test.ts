import { describe, expect, it } from 'vitest'
import { mergeReply, snippet, whoText } from './comment-notify'
import { pushText } from './web-push'

describe('comment notifications', () => {
  it('snippet', () => {
    expect(snippet('  a\n\nb  ')).toBe('a b')
    expect(snippet('x'.repeat(200), 10)).toBe(`${'x'.repeat(9)}…`)
    expect(snippet(null)).toBe('')
  })
  it('who', () => {
    expect(whoText(['Lucas'], 1, 'en')).toBe('Lucas')
    expect(whoText(['Lucas', 'Marie'], 2, 'en')).toBe('Lucas and Marie')
    expect(whoText(['Lucas', 'Marie'], 13, 'en')).toBe('Lucas and 12 others')
    expect(whoText(['Lucas', 'Marie'], 2, 'fr')).toBe('Lucas et Marie')
    expect(whoText(['Lucas'], 3, 'fr')).toBe('Lucas et 2 autres')
    expect(whoText(['Lucas'], 2, 'fr')).toBe('Lucas et 1 autre')
    expect(whoText([], 0, 'en')).toBe('Someone')
  })
  it('groups replies while unread', () => {
    const base = { commentId: 1, articleId: 2, title: 'T' }
    const one = mergeReply(null, { id: 10, body: 'First', name: 'Lucas', readerId: 5 }, base)
    expect(one).toMatchObject({
      count: 1,
      names: ['Lucas'],
      snippet: 'First',
      replyId: 10,
      actorIds: [5],
    })
    const two = mergeReply(one, { id: 11, body: 'Second', name: 'Marie', readerId: 6 }, base)
    expect(two).toMatchObject({
      count: 2,
      names: ['Marie', 'Lucas'],
      snippet: 'Second',
      replyId: 11,
      actorIds: [6, 5],
    })
    const three = mergeReply(two, { id: 12, body: 'Again', name: 'Lucas', readerId: 5 }, base)
    expect(three).toMatchObject({ count: 3, names: ['Lucas', 'Marie'], actorIds: [5, 6] })
  })
  it('push text', () => {
    const data = { names: ['Lucas', 'Marie'], count: 13, snippet: 'My take' }
    expect(pushText('comment_like', data, 'en', false)).toEqual({
      title: 'Lucas and 12 others liked your comment',
      body: 'My take',
    })
    expect(pushText('comment_reply', { ...data, count: 1 }, 'fr', false)).toEqual({
      title: 'Lucas a répondu à votre commentaire',
      body: 'My take',
    })
    expect(pushText('comment_reply', data, 'fr', false).title).toBe(
      'Lucas et 12 autres ont répondu à votre commentaire',
    )
  })
})
