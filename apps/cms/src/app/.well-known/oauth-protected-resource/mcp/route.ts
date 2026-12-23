// RFC 9728 metadata of the private MCP server (/mcp): which authorization
// server (Akavish's Clerk) issues its tokens. Served by the same handler.
import config from '@payload-config'
import { getPayload } from 'payload'
import { serveStudio } from '../../../../mcp/endpoint'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const handle = (req: Request) => serveStudio(req, () => getPayload({ config }))

export const GET = handle
export const HEAD = handle
export const OPTIONS = handle
