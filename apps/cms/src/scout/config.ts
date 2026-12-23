// ─── Scout configuration ─────────────────────────────────────────────────────
// Everything comes from environment variables (Railway in production,
// apps/cms/.env locally). The scout is OFF unless SCOUT_ENABLED=true, so a
// fresh clone, CI and the e2e tests never collect anything or spend money.

export interface DiscordBotConfig {
  token: string
  applicationId: string
  /** Verifies that interactions (button clicks) really come from Discord. */
  publicKey: string
  channelId: string
  /** Optional: a channel of its own for event mode (/live cards, updates, recaps). */
  liveChannelId?: string
  /** Optional: a channel of its own for the budget alerts. */
  budgetChannelId?: string
  /** Optional: a channel of its own for the weekly report. */
  reportChannelId?: string
  /** Optional: the monitoring channel (alerts, jobs, budget, MCP audit, Monday health). */
  monitoringChannelId?: string
  /** The only Discord user whose clicks are accepted. */
  ownerId: string
}

export interface ScoutConfig {
  enabled: boolean
  /** No AI call and no Discord post: everything is logged instead. */
  dryRun: boolean
  anthropicKey?: string
  discordWebhook?: string
  /** Step 2: the bot that posts drafts with Publish / Edit / Reject. */
  bot?: DiscordBotConfig
  triageModel: string
  draftModel: string
  monthlyBudgetUsd: number
  dailyBudgetUsd: number
  /** Links in Discord messages. */
  serverUrl: string
  webUrl: string
  /** IGDB (Twitch app): official screenshots and artworks for the game image library (game-images.ts). */
  igdb?: { clientId: string; clientSecret: string }
}

/**
 * The bot posting in a channel of its own when one is set: `live` (event
 * mode), `budget` (budget alerts: their own channel, else monitoring),
 * `report` (weekly report), `monitoring` (src/monitoring/). Else the scout
 * channel, where digests and drafts go.
 */
export function botIn(
  bot: DiscordBotConfig,
  channel: 'live' | 'budget' | 'report' | 'monitoring',
): DiscordBotConfig {
  const id = {
    live: bot.liveChannelId,
    budget: bot.budgetChannelId ?? bot.monitoringChannelId,
    report: bot.reportChannelId,
    monitoring: bot.monitoringChannelId,
  }[channel]
  return id ? { ...bot, channelId: id } : bot
}

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v)
  return v && Number.isFinite(n) && n > 0 ? n : fallback
}

export function scoutConfig(env: Record<string, string | undefined> = process.env): ScoutConfig {
  const anthropicKey = env.ANTHROPIC_API_KEY || undefined
  const bot =
    env.DISCORD_BOT_TOKEN &&
    env.DISCORD_APPLICATION_ID &&
    env.DISCORD_PUBLIC_KEY &&
    env.SCOUT_DISCORD_CHANNEL_ID &&
    env.SCOUT_DISCORD_OWNER_ID
      ? {
          token: env.DISCORD_BOT_TOKEN,
          applicationId: env.DISCORD_APPLICATION_ID,
          publicKey: env.DISCORD_PUBLIC_KEY,
          channelId: env.SCOUT_DISCORD_CHANNEL_ID,
          ownerId: env.SCOUT_DISCORD_OWNER_ID,
          ...(env.SCOUT_DISCORD_LIVE_CHANNEL_ID
            ? { liveChannelId: env.SCOUT_DISCORD_LIVE_CHANNEL_ID }
            : {}),
          ...(env.SCOUT_DISCORD_BUDGET_CHANNEL_ID
            ? { budgetChannelId: env.SCOUT_DISCORD_BUDGET_CHANNEL_ID }
            : {}),
          ...(env.SCOUT_DISCORD_REPORT_CHANNEL_ID
            ? { reportChannelId: env.SCOUT_DISCORD_REPORT_CHANNEL_ID }
            : {}),
          ...(env.SCOUT_DISCORD_MONITORING_CHANNEL_ID
            ? { monitoringChannelId: env.SCOUT_DISCORD_MONITORING_CHANNEL_ID }
            : {}),
        }
      : undefined
  return {
    enabled: env.SCOUT_ENABLED === 'true',
    // Without an API key there is nothing to call: run dry rather than fail.
    dryRun: env.SCOUT_DRY_RUN === 'true' || !anthropicKey,
    anthropicKey,
    discordWebhook: env.SCOUT_DISCORD_WEBHOOK_URL || undefined,
    bot,
    triageModel: env.SCOUT_TRIAGE_MODEL || 'claude-haiku-5-5',
    draftModel: env.SCOUT_DRAFT_MODEL || 'claude-sonnet-5-5',
    // In dollars, as Anthropic bills: 50 $ sits just under the 50 € agreed.
    monthlyBudgetUsd: num(env.SCOUT_MONTHLY_BUDGET_USD, 50),
    dailyBudgetUsd: num(env.SCOUT_DAILY_BUDGET_USD, 5),
    serverUrl: (env.SERVER_URL || 'http://localhost:3001').replace(/\/+$/, ''),
    webUrl: (env.WEB_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    ...(env.IGDB_CLIENT_ID && env.IGDB_CLIENT_SECRET
      ? { igdb: { clientId: env.IGDB_CLIENT_ID, clientSecret: env.IGDB_CLIENT_SECRET } }
      : {}),
  }
}
