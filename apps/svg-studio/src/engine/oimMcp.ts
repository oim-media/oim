/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { OimBatchDesignPayload } from '../types/oim';

/** Official OIM MCP Streamable HTTP endpoint (no other external agent endpoints allowed). */
export const OIM_MCP_ENDPOINT = 'https://mcp.oim.media/mcp' as const;

export interface OimMcpToolSpec {
  name: string;
  purpose: string;
  status: 'available' | 'missing_in_mcp_repo';
  fallbackNote?: string;
}

/**
 * Only MCP tools confirmed to exist in this repo's integration contract.
 * Do NOT add unimplemented or invented tools here.
 */
export const OIM_MCP_EXISTING_TOOLS: readonly OimMcpToolSpec[] = [
  {
    name: 'oim_batch_design',
    purpose: 'Inserta una capa SVG nueva (creates[]) en un proyecto OIM con el payload validado.',
    status: 'available',
  },
];

/**
 * Tools intentionally NOT implemented in this editor because they belong in the MCP repo.
 */
export const OIM_MCP_MISSING_TOOLS: readonly OimMcpToolSpec[] = [
  {
    name: 'oim_get_svg_layer',
    purpose: 'Leer el SVG y los metadatos de una capa existente por ID para editarla.',
    status: 'missing_in_mcp_repo',
    fallbackNote: 'En modo embebido, OIM Studio envía la capa vía OIM_SVG_LOAD.',
  },
  {
    name: 'oim_update_svg_layer',
    purpose: 'Actualizar una capa SVG existente conservando su ID y sus variantes por idioma.',
    status: 'missing_in_mcp_repo',
    fallbackNote: 'En modo embebido, este editor devuelve la capa vía OIM_SVG_COMMIT.',
  },
  {
    name: 'oim_validate_svg',
    purpose: 'Validar en el servidor MCP la seguridad y compatibilidad del SVG con el player.',
    status: 'missing_in_mcp_repo',
    fallbackNote: 'Usa la pestaña Auditor para la validación local en cliente.',
  },
];

const EXISTING_TOOL_NAMES = new Set<string>(OIM_MCP_EXISTING_TOOLS.map((t) => t.name));

export interface OimMcpToolCallEnvelope {
  jsonrpc: '2.0';
  id: number;
  method: 'tools/call';
  params: {
    name: 'oim_batch_design';
    arguments: OimBatchDesignPayload;
  };
}

export interface OimMcpClientConfig {
  mcpServers: {
    oim: {
      url: typeof OIM_MCP_ENDPOINT;
    };
  };
}

/** Strict exact-match check ensuring only https://mcp.oim.media/mcp is accepted. */
export function isOfficialOimMcpEndpoint(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.trim() === OIM_MCP_ENDPOINT;
}

/** Returns true strictly for tools confirmed available in the official OIM MCP. */
export function isAvailableOimMcpTool(name: string): boolean {
  if (!name || typeof name !== 'string') return false;
  return EXISTING_TOOL_NAMES.has(name.trim());
}

/** Build the standard MCP client configuration pointing only to the official OIM MCP. */
export function buildOimMcpConfigSnippet(): OimMcpClientConfig {
  return {
    mcpServers: {
      oim: {
        url: OIM_MCP_ENDPOINT,
      },
    },
  };
}

/** Return a clear Spanish notice explaining why a missing tool cannot be invoked from this editor. */
export function getMissingMcpToolNotice(toolName: string): string {
  const spec = OIM_MCP_MISSING_TOOLS.find((t) => t.name === toolName);
  if (spec) {
    const suffix = spec.fallbackNote ? ` ${spec.fallbackNote}` : '';
    return `La herramienta "${spec.name}" aún no existe en el MCP oficial (${OIM_MCP_ENDPOINT}): debe implementarse en el repo del MCP, no en este editor.${suffix}`;
  }
  return `La herramienta "${toolName}" no está disponible en el MCP oficial (${OIM_MCP_ENDPOINT}) y no se inventa desde este editor.`;
}

/**
 * Guarded JSON-RPC tools/call builder that refuses any missing or invented MCP tool name.
 */
export function buildOimMcpToolCall(
  toolName: string,
  args: OimBatchDesignPayload,
  id = 1
): OimMcpToolCallEnvelope {
  if (!isAvailableOimMcpTool(toolName)) {
    throw new Error(getMissingMcpToolNotice(toolName));
  }
  return {
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: {
      name: 'oim_batch_design',
      arguments: args,
    },
  };
}

/** Build the JSON-RPC tools/call envelope for the existing `oim_batch_design` MCP tool. */
export function buildOimMcpBatchDesignCall(
  payload: OimBatchDesignPayload,
  id = 1
): OimMcpToolCallEnvelope {
  return buildOimMcpToolCall('oim_batch_design', payload, id);
}
