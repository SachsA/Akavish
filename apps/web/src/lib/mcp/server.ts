// Stateless MCP server factory for Akavish public content.
import { McpServer } from '@modelcontextprotocol/server'
import { registerArticleTools } from './articles'
import { registerEventTools } from './events'
import { registerGameTools } from './games'

export const MCP_SERVER_INFO = {
  name: 'akavish',
  version: '1.0.0',
} as const

export function createMcpServer(): McpServer {
  const server = new McpServer(MCP_SERVER_INFO)
  registerArticleTools(server)
  registerGameTools(server)
  registerEventTools(server)
  return server
}
