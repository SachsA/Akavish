// The private MCP server (src/mcp/endpoint.ts): OAuth with Clerk, owner only.
import config from '@payload-config'
import { getPayload } from 'payload'
import { serveStudio } from '../../mcp/endpoint'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const handle = (req: Request) => serveStudio(req, () => getPayload({ config }))

export const GET = handle
export const POST = handle
export const DELETE = handle
export const OPTIONS = handle
