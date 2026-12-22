// The queries the three searches are judged on (semantic search, step 3),
// written with Alex on 2026-12-22, as readers type them: exact titles, vague
// ideas, typos, other wordings, esport. `expect`: the slugs of the articles a
// good search puts in its top 3 (any one counts as found; production data).
// Add a query that fails on the site when you meet one.

export type EvalKind = 'exact' | 'vague' | 'typo' | 'reworded' | 'esport'

export interface EvalQuery {
  q: string
  kind: EvalKind
  expect: string[]
}

export const EVAL_QUERIES: EvalQuery[] = [
  {
    q: 'gta 6 record speedrun',
    kind: 'exact',
    expect: ['gta-6-beaten-in-21-hours-38-minutes-in-new-any-world-record'],
  },
  {
    q: 'geralt jouable witcher 4',
    kind: 'exact',
    expect: ['geralt-will-not-be-playable-in-the-witcher-4-cd-projekt-red-confirms'],
  },
  {
    q: 'date de sortie injustice 3',
    kind: 'exact',
    expect: ['injustice-3-officially-announced-for-april-27-2027'],
  },
  {
    q: 'squadron 42 date de sortie',
    kind: 'exact',
    expect: ['squadron-42-gets-a-june-30-2027-release-date-on-pc'],
  },
  { q: 'test resident evil requiem', kind: 'exact', expect: ['resident-evil-requiem-review'] },
  {
    q: 'annonces game awards 2026',
    kind: 'exact',
    expect: ['the-game-awards-2026-every-announcement-and-winner'],
  },
  {
    q: 'le nouveau jeu de FromSoftware',
    kind: 'vague',
    expect: [
      'fromsoftware-announces-armored-core-prisoner-s-vigil-for-2027',
      'the-duskbloods-launches-march-18-2027-on-switch-2',
    ],
  },
  {
    q: 'jeu de cartes de Post Malone',
    kind: 'vague',
    expect: ['post-malone-s-card-game-sundown-revealed-for-pc-early-access-in-2027'],
  },
  {
    q: "le remake de KOTOR va changer l'histoire ?",
    kind: 'vague',
    expect: [
      'kotor-remake-director-promises-to-stay-faithful-to-the-original-story',
      'kotor-remake-will-draw-on-kotor-2-and-expanded-lore-directors-say',
    ],
  },
  {
    q: 'Lady Gaga dans un jeu vidéo',
    kind: 'vague',
    expect: [
      'cd-projekt-red-explains-how-lady-gaga-ended-up-in-the-witcher-4',
      'lady-gaga-shares-mocap-footage-from-her-witcher-4-role-as-aurelia',
    ],
  },
  {
    q: 'jeux dont les serveurs ferment',
    kind: 'vague',
    expect: [
      'destiny-rising-to-shut-down-servers-on-feb-21-2027',
      'ubisoft-to-shut-down-rainbow-six-mobile-on-january-15-2027',
      'arkheron-shuts-down-december-31-as-bonfire-studios-closes',
    ],
  },
  {
    q: 'studios qui licencient',
    kind: 'vague',
    expect: [
      'gamemaker-lays-off-staff-and-says-it-must-change-its-business-model',
      'network-n-lays-off-most-editorial-staff-at-pcgamesn-and-pocket-tactics',
      'splitgate-studio-1047-games-explains-failed-launches-and-layoffs',
    ],
  },
  {
    q: 'IA générative dans le jeu vidéo',
    kind: 'vague',
    expect: [
      'paradox-makes-ai-use-mandatory-for-all-employees-report-says',
      'kotor-remake-devs-say-no-generative-ai-used-not-even-for-code',
      'cd-projekt-red-is-building-internal-ai-tools-but-says-player-facing-content-stays-human-made',
    ],
  },
  {
    q: 'un bon jeu à faire à deux',
    kind: 'vague',
    expect: ['it-takes-two-review', 'split-fiction-review'],
  },
  {
    q: 'le jeu solo tiré de Ready or Not',
    kind: 'vague',
    expect: ['ready-or-not-gets-a-singleplayer-spinoff-warrants-due-in-2027'],
  },
  {
    q: "le nouveau jeu d'horreur de Kojima",
    kind: 'vague',
    expect: ['kojima-says-horror-game-od-is-entering-its-refinement-phase'],
  },
  {
    q: 'combien de joueurs ont fini GTA 6',
    kind: 'vague',
    expect: ['only-11-of-gta-6-players-have-finished-the-story-tracking-data-shows'],
  },
  {
    q: 'zelad film direct',
    kind: 'typo',
    expect: ['nintendo-sets-legend-of-zelda-movie-direct-for-december-22'],
  },
  {
    q: 'witchr 4 trailer',
    kind: 'typo',
    expect: ['the-witcher-4-gets-a-new-cinematic-trailer-at-the-game-awards-2026'],
  },
  { q: 'baldurs gate 3 tets', kind: 'typo', expect: ['baldurs-gate-3-review'] },
  {
    q: 'persna 6',
    kind: 'typo',
    expect: [
      'persona-6-protagonist-and-first-music-shown-at-the-game-awards',
      'persona-6-steam-page-updated-days-before-the-game-awards',
    ],
  },
  {
    q: 'film Halo',
    kind: 'reworded',
    expect: ['microsoft-and-skydance-to-make-a-halo-film-and-a-warcraft-tv-series'],
  },
  {
    q: 'Steam en panne',
    kind: 'reworded',
    expect: ['steam-hit-by-reported-global-outage-as-winter-sale-begins'],
  },
  {
    q: 'GTA 6 interdit en Chine',
    kind: 'reworded',
    expect: ['china-bans-gta-6-from-livestreaming-platforms-like-bilibili-and-douyin'],
  },
  {
    q: "Nintendo interdit les jeux copiés sur l'eShop",
    kind: 'reworded',
    expect: ['nintendo-bans-low-effort-and-copycat-games-from-the-eshop-from-january-6'],
  },
  {
    q: 'transfert Twistzz',
    kind: 'esport',
    expect: ['sources-navi-in-talks-with-faze-to-sign-twistzz'],
  },
  {
    q: 'qui a gagné le Major de Singapour',
    kind: 'esport',
    expect: ['furia-beat-navi-3-1-to-win-pgl-major-singapore-2026'],
  },
  {
    q: 'karrigan mis sur le banc',
    kind: 'esport',
    expect: [
      'falcons-bench-karrigan-and-kyousuke-after-disappointing-season',
      'karrigan-speaks-out-after-falcons-benching-i-put-in-the-time-and-effort',
    ],
  },
  {
    q: 'nouveau roster Team Liquid Valorant',
    kind: 'esport',
    expect: ['team-liquid-sign-kachoww-and-bring-back-kicks-for-vct-2027'],
  },
  {
    q: 'ShowMaker dernière saison',
    kind: 'esport',
    expect: ['showmaker-says-2027-will-likely-be-his-last-season-as-an-lol-pro'],
  },
  {
    q: 'cs joueur bench',
    kind: 'esport',
    expect: [
      'falcons-bench-karrigan-and-kyousuke-after-disappointing-season',
      'wildcard-bench-entire-cs2-roster-to-renegotiate-contracts',
      'dendele-to-bench-awper-maxxkor-after-res-showdown-5',
      'sinners-bench-kisserek-and-open-roster-to-investors-or-a-takeover',
      'alliance-reportedly-set-to-bench-cs2-roster-after-losing-key-sponsor',
    ],
  },
  {
    q: 'award esport',
    kind: 'esport',
    expect: ['the-game-awards-2026-every-announcement-and-winner'],
  },
]
