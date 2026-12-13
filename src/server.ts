/**
 * Builds the McpServer for a profile.
 *
 *   server — network-hosted: retrieval, research craft, and the canon resources.
 *   local  — on the user's machine: vault, Zotero, and local PDFs.
 *
 * Neither profile registers prompts.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerLocalTools, registerServerTools } from './tools/index.js';
import { registerResources } from './resources/index.js';

export const SERVER_NAME = 'research-mcp-server';
export const SERVER_VERSION = '0.1.0';

export type Profile = 'server' | 'local';

export function parseProfile(value: string | undefined): Profile {
  if (value === 'server' || value === 'local') return value;
  throw new Error(`RESEARCH_MCP_PROFILE must be 'server' or 'local' (got ${value === undefined ? 'nothing' : `'${value}'`})`);
}

export function createServer(profile: Profile): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  if (profile === 'server') {
    registerServerTools(server);
    registerResources(server);
  } else {
    registerLocalTools(server);
  }
  return server;
}
