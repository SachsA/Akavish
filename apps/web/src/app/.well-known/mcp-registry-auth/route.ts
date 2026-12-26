// /.well-known/mcp-registry-auth: proves to the official MCP Registry that we
// own akavish.gg, so our server is listed as gg.akavish/akavish (server.json).
// The public half of an Ed25519 key; the private one stays on the owner's Mac
// (.mcp-registry-key.pem, gitignored). docs/development.md → MCP server → Registry.
const PROOF = 'v=MCPv1; k=ed25519; p=HZ6G9WrpEGdMA0kJ5Q+Yz2ibiUX790xJ+bZZvtcbroE='

export const dynamic = 'force-static'

export function GET() {
  return new Response(`${PROOF}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
}
