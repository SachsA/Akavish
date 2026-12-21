// Stateless MCP server factory for Akavish public content.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { registerArticleTools } from './articles'
import { registerEsportTools } from './esport'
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
  registerEsportTools(server)
  return server
}
