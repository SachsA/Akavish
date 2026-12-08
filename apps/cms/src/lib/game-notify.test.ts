import { describe, expect, it } from 'vitest'
import { articleGames, firstFollowed, gameUrl, mergeGame } from './game-notify'
import { pushText } from './web-push'

describe('followed games', () => {
  it('the article’s games, main first', () => {
    expect(articleGames({ game: { id: 3 }, relatedGames: [5, { id: 3 }, 7] })).toEqual([3, 5, 7])
    expect(articleGames({ game: null, relatedGames: null })).toEqual([])
  })
  it('one game per reader: the first they follow', () => {
    const m = firstFollowed(
      [3, 5, 7],
      [
        { reader: 1, game: 7 },
        { reader: 1, game: 5 },
        { reader: 2, game: { id: 7 } },
        { reader: 3, game: 99 },
      ],
    )
    expect([...m]).toEqual([
      [1, 5],
      [2, 7],
    ])
  })
  it('groups while unread, then leads to the game', () => {
    const base = {
      gameId: 3,
      game: 'Elden Ring',
      gameSlug: 'elden-ring',
      articleId: 10,
      title: 'A',
      slug: 'a',
      spoiler: false,
    }
    const one = mergeGame(null, base)
    expect(one.count).toBe(1)
    expect(gameUrl(one)).toBe('/article/a')
    const two = mergeGame(one, { ...base, articleId: 11, title: 'B', slug: 'b' })
    expect(two).toMatchObject({ count: 2, title: 'B' })
    expect(gameUrl(two)).toBe('/game/elden-ring')
  })
  it('push text', () => {
    const d = { game: 'Elden Ring', count: 1, title: 'DLC dated', spoiler: false }
    expect(pushText('game_article', d, 'en', false)).toEqual({
      title: 'New article about Elden Ring',
      body: 'DLC dated',
    })
    expect(pushText('game_article', { ...d, count: 3 }, 'fr', false)).toEqual({
      title: '3 nouveaux articles sur Elden Ring',
      body: 'DLC dated',
    })
    expect(pushText('game_article', { ...d, spoiler: true }, 'en', true).body).toBe('Result hidden')
  })
})
