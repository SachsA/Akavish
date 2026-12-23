// The monitoring channel (SCOUT_DISCORD_MONITORING_CHANNEL_ID): the alerts of
// src/monitoring/, the jobs watchdog (🔧 Jobs), the budget alerts and the
// private MCP's audit. Without it, the scout's channel as before.

import type { Payload } from 'payload'
import { botIn } from '../scout/config'
import type { DiscordMessage } from '../scout/discord'
import { sendBotMessage } from '../scout/discord-bot'
import { makeContext } from '../scout/run'

export async function notifyOps(payload: Payload, message: string | DiscordMessage): Promise<void> {
  const msg = typeof message === 'string' ? { content: message } : message
  const ctx = makeContext(payload)
  const bot = ctx.config.bot
  if (bot?.monitoringChannelId && !ctx.config.dryRun) {
    await sendBotMessage(botIn(bot, 'monitoring'), msg as never, ctx.fetch)
    return
  }
  await ctx.notify(msg)
}
