/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  OIM_MCP_ENDPOINT,
  OIM_MCP_EXISTING_TOOLS,
  OIM_MCP_MISSING_TOOLS,
  buildOimMcpBatchDesignCall,
  buildOimMcpConfigSnippet,
  buildOimMcpToolCall,
  getMissingMcpToolNotice,
  isAvailableOimMcpTool,
  isOfficialOimMcpEndpoint,
} from './oimMcp';
import type { OimBatchDesignPayload } from '../types/oim';

const SAMPLE_PAYLOAD: OimBatchDesignPayload = {
  project_id: 'proj-123',
  creates: [
    {
      id: 'layer-1',
      type: 'svg',
      x: 0,
      y: 0,
      width: 120,
      height: 80,
      svgRawXml: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80"/></svg>',
      alt: { es: 'Rectángulo' },
    },
  ],
};

describe('OIM MCP official endpoint guard', () => {
  it('points strictly to https://mcp.oim.media/mcp and rejects lookalikes or other endpoints', () => {
    assert.equal(OIM_MCP_ENDPOINT, 'https://mcp.oim.media/mcp');
    assert.equal(isOfficialOimMcpEndpoint('https://mcp.oim.media/mcp'), true);
    assert.equal(isOfficialOimMcpEndpoint('  https://mcp.oim.media/mcp  '), true);

    assert.equal(isOfficialOimMcpEndpoint('http://mcp.oim.media/mcp'), false);
    assert.equal(isOfficialOimMcpEndpoint('https://mcp.oim.media.evil.example/mcp'), false);
    assert.equal(isOfficialOimMcpEndpoint('https://mcp.oim.media/mcp/extra'), false);
    assert.equal(isOfficialOimMcpEndpoint('https://mcp.oim.media/mcp?x=1'), false);
    assert.equal(isOfficialOimMcpEndpoint('/api/agent/step'), false);
    assert.equal(isOfficialOimMcpEndpoint(''), false);

    assert.deepEqual(buildOimMcpConfigSnippet(), {
      mcpServers: {
        oim: {
          url: 'https://mcp.oim.media/mcp',
        },
      },
    });
  });
});

describe('OIM MCP available vs missing tools', () => {
  it('exposes only existing oim_batch_design and marks missing SVG layer tools explicitly', () => {
    assert.deepEqual(
      OIM_MCP_EXISTING_TOOLS.map((t) => t.name),
      ['oim_batch_design']
    );
    assert.deepEqual(
      OIM_MCP_MISSING_TOOLS.map((t) => t.name),
      ['oim_get_svg_layer', 'oim_update_svg_layer', 'oim_validate_svg']
    );

    assert.equal(isAvailableOimMcpTool('oim_batch_design'), true);
    assert.equal(isAvailableOimMcpTool('oim_get_svg_layer'), false);
    assert.equal(isAvailableOimMcpTool('oim_update_svg_layer'), false);
    assert.equal(isAvailableOimMcpTool('oim_validate_svg'), false);
    assert.equal(isAvailableOimMcpTool('oim_invented_tool'), false);
  });

  it('throws clear MCP-repo notice when attempting to build calls for missing or invented tools', () => {
    for (const missing of ['oim_get_svg_layer', 'oim_update_svg_layer', 'oim_validate_svg']) {
      assert.throws(
        () => buildOimMcpToolCall(missing, SAMPLE_PAYLOAD),
        (err: unknown) =>
          err instanceof Error &&
          err.message.includes(missing) &&
          err.message.includes('repo del MCP')
      );
      const notice = getMissingMcpToolNotice(missing);
      assert.match(notice, /repo del MCP/i);
      assert.ok(notice.includes(OIM_MCP_ENDPOINT));
    }

    assert.throws(() => buildOimMcpToolCall('oim_fake_tool', SAMPLE_PAYLOAD));
  });

  it('builds valid JSON-RPC 2.0 tools/call envelope for oim_batch_design', () => {
    const req = buildOimMcpBatchDesignCall(SAMPLE_PAYLOAD, 7);
    assert.deepEqual(req, {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'oim_batch_design',
        arguments: SAMPLE_PAYLOAD,
      },
    });
  });
});
