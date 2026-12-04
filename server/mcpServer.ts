/**
 * AuraMD Remote MCP Server & REST Integration Layer
 * 
 * Exposes AuraMD's clinical reasoning engine, Pakistan DRAP pharmaceutical matching,
 * and freemium quotas to Claude and ChatGPT via Model Context Protocol (Streamable SSE + HTTP)
 * and OpenAPI 3.1 REST bridge.
 */

import express, { Express, Request, Response } from 'express';
import crypto from 'crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { requireSessionAuth } from './auth.js';
import {
  verifyBearerToken,
  checkAndConsumeQuota,
  createPhysicianToken,
  listPhysicianTokens,
  revokePhysicianToken,
  getPhysicianUsage,
  DEFAULT_CLINIC_TOKEN,
  ApiTokenRecord,
} from './quotaLedger.js';
import { scrubPiiText, scrubPiiDeep } from './piiScrubber.js';
import { matchGenericToBrands, enrichPlanWithPharmaBrands } from './pharmaEngine.js';
import {
  handleFetchClinicalReasoning,
  handleParseAmbientTranscript,
} from './aiProvider.js';

// Keep track of active SSE sessions for Claude remote connection
const sseTransports: Map<string, SSEServerTransport> = new Map();

/**
 * Creates an authorized McpServer instance bound to a verified token/physician
 */
function createConfiguredMcpServer(tokenRecord: ApiTokenRecord): McpServer {
  const server = new McpServer({
    name: 'AuraMD Clinical Decision Support',
    version: '2.0.0',
  });

  // TOOL 1: assess_clinical_case
  server.tool(
    'assess_clinical_case',
    {
      caseSummary: z
        .string()
        .describe(
          'Clinical vignette, symptoms, examination findings, or case summary (e.g. 24yo presenting with polyuria, tachypnea, vomiting).'
        ),
      vitals: z
        .object({
          heartRate: z.number().optional().describe('Heart rate in BPM'),
          bloodPressure: z.string().optional().describe('e.g. "90/60"'),
          respiratoryRate: z.number().optional().describe('Breaths per minute'),
          oxygenSaturation: z.number().optional().describe('SpO2 percentage (e.g. 96)'),
          temperature: z.number().optional().describe('Temperature in Celsius (e.g. 38.5)'),
        })
        .optional()
        .describe('Patient vital signs'),
      labs: z
        .object({
          bloodGlucose: z.number().optional().describe('mg/dL (e.g. 420)'),
          ph: z.number().optional().describe('Venous or arterial blood pH (e.g. 7.15)'),
          bicarbonate: z.number().optional().describe('Serum HCO3- in mEq/L (e.g. 10)'),
          potassium: z.number().optional().describe('Serum K+ in mEq/L (e.g. 4.8)'),
          sodium: z.number().optional().describe('Serum Na+ in mEq/L (e.g. 132)'),
          anionGap: z.number().optional().describe('Calculated anion gap'),
          lactate: z.number().optional().describe('Lactate in mmol/L'),
          creatinine: z.number().optional().describe('Serum creatinine in mg/dL'),
        })
        .optional()
        .describe('Critical emergency and admission laboratory findings'),
      suspectedDiagnosis: z
        .string()
        .optional()
        .describe('Optional provisional clinical impression (e.g. "Diabetic Ketoacidosis")'),
      patientAge: z.number().optional().describe('Patient age in years'),
      patientGender: z
        .enum(['Male', 'Female'])
        .optional()
        .describe('Patient sex'),
    },
    async (args) => {
      // 1. Quota check
      const quota = checkAndConsumeQuota(tokenRecord);
      if (!quota.allowed) {
        return {
          content: [
            {
              type: 'text',
              text: `[AURAMD_LIMIT_EXCEEDED]: ${quota.message}`,
            },
          ],
        };
      }

      // 2. Server-side PII scrubbing on all incoming inputs
      const scrubbedSummary = scrubPiiText(args.caseSummary);
      const scrubbedVitals = scrubPiiDeep(args.vitals || {});
      const scrubbedLabs = scrubPiiDeep(args.labs || {});

      // 3. Construct structured query for AuraMD reasoning engine
      const queryParts = [
        `CLINICAL CASE PRESENTATION:\n${scrubbedSummary}`,
        args.patientAge || args.patientGender
          ? `PATIENT DEMOGRAPHICS: Age ${args.patientAge || 'Unknown'}, Sex: ${args.patientGender || 'Unknown'}`
          : null,
        args.suspectedDiagnosis
          ? `PROVISIONAL CLINICAL SUSPICION: ${args.suspectedDiagnosis}`
          : null,
        Object.keys(scrubbedVitals).length > 0
          ? `VITALS:\n${JSON.stringify(scrubbedVitals, null, 2)}`
          : null,
        Object.keys(scrubbedLabs).length > 0
          ? `LABS:\n${JSON.stringify(scrubbedLabs, null, 2)}`
          : null,
      ]
        .filter(Boolean)
        .join('\n\n');

      // Build dummy patient profile container for existing engine
      const patientData: any = {
        name: 'Patient (Masked by AuraMD)',
        age: args.patientAge || 45,
        gender: args.patientGender || 'Male',
        history: [
          {
            timestamp: Date.now(),
            historyNote: scrubbedSummary,
            vitals: scrubbedVitals,
            labs: scrubbedLabs,
            provisionalDiagnosis: args.suspectedDiagnosis || '',
          },
        ],
      };

      try {
        const reasoningResult = await handleFetchClinicalReasoning(queryParts, patientData);

        // 4. Enrich recommendations with Pakistan DRAP + international formulary brands
        const enrichedManagement = enrichPlanWithPharmaBrands(
          reasoningResult.managementSteps || ''
        );

        const structuredPayload = {
          auramdExecutiveSummary: reasoningResult.executiveSummary,
          criticalTriggers: reasoningResult.criticalTriggers || [],
          missingCriticalData: reasoningResult.missingCriticalData || [],
          provisionalGuidelines: reasoningResult.guidelines,
          managementProtocol: enrichedManagement.enrichedText,
          clinicalReasoning: reasoningResult.clinicalReasoning,
          blindspotsAndDevilAdvocate: reasoningResult.blindspots,
          potentialComplications: reasoningResult.complications,
          keyClinicalTrials: reasoningResult.keyTrials || [],
          evidenceReferences: reasoningResult.references || [],
          matchedFormularyBrands: enrichedManagement.matchedDrugs,
          auramdQuotaRemaining: `${quota.count}/${quota.limit} (Resets: ${quota.nextReset})`,
        };

        // Ensure outgoing payload is also strictly PII-free
        const safePayload = scrubPiiDeep(structuredPayload);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(safePayload, null, 2),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text',
              text: `[AURAMD_ERROR]: Clinical reasoning failed: ${error?.message || error}`,
            },
          ],
        };
      }
    }
  );

  // TOOL 2: match_generic_to_brands
  server.tool(
    'match_generic_to_brands',
    {
      genericName: z
        .string()
        .describe(
          'Generic INN drug name or combination (e.g. "Empagliflozin", "Metformin 500mg", "Ceftriaxone", "Regular Insulin", "Salbutamol")'
        ),
    },
    async ({ genericName }) => {
      const match = matchGenericToBrands(genericName);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(match, null, 2),
          },
        ],
      };
    }
  );

  // TOOL 3: analyze_ambient_encounter
  server.tool(
    'analyze_ambient_encounter',
    {
      transcript: z
        .string()
        .describe(
          'Spoken clinical conversation or physician ambient dictation transcript'
        ),
      previousHistory: z
        .string()
        .optional()
        .describe('Prior clinical history or baseline chart context'),
    },
    async ({ transcript, previousHistory }) => {
      const quota = checkAndConsumeQuota(tokenRecord);
      if (!quota.allowed) {
        return {
          content: [
            {
              type: 'text',
              text: `[AURAMD_LIMIT_EXCEEDED]: ${quota.message}`,
            },
          ],
        };
      }

      const scrubbedTranscript = scrubPiiText(transcript);
      const scrubbedHistory = scrubPiiText(previousHistory || '');

      try {
        const parsed = await handleParseAmbientTranscript(
          scrubbedTranscript,
          scrubbedHistory
        );
        const safeParsed = scrubPiiDeep({
          ...parsed,
          auramdQuotaRemaining: `${quota.count}/${quota.limit} (Resets: ${quota.nextReset})`,
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(safeParsed, null, 2),
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: 'text',
              text: `[AURAMD_ERROR]: Ambient parsing failed: ${err?.message || err}`,
            },
          ],
        };
      }
    }
  );

  // TOOL 4: get_auramd_quota
  server.tool(
    'get_auramd_quota',
    {},
    async () => {
      const usage = getPhysicianUsage(tokenRecord.userId);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                status: 'active',
                tier: usage.tier,
                usedAnalyses: usage.count,
                weeklyLimit: usage.limit,
                nextResetDate: usage.nextReset,
                associatedToken: tokenRecord.label,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  return server;
}

/**
 * Extracts and verifies bearer token from HTTP request headers or query params
 */
function authenticateMcpRequest(req: Request): {
  authenticated: boolean;
  tokenRecord?: ApiTokenRecord;
  error?: string;
} {
  const authHeader = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const rawToken = authHeader || (queryToken ? `Bearer ${queryToken}` : undefined);

  const verification = !rawToken
    ? verifyBearerToken(`Bearer ${DEFAULT_CLINIC_TOKEN}`)
    : verifyBearerToken(rawToken);

  return {
    authenticated: verification.valid,
    tokenRecord: verification.tokenRecord,
    error: verification.error,
  };
}

const OAUTH_SIGNING_SECRET =
  process.env.AURAMD_OAUTH_SECRET ||
  process.env.AURAMD_TOKEN_PEPPER ||
  'auramd_mcp_oauth_hmac_secret_2026';

function getServerOrigin(req: Request): string {
  const forwardedProto = req.get('x-forwarded-proto');
  const protocol =
    forwardedProto === 'https' || req.protocol === 'https' ? 'https' : 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${protocol}://${host}`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isAllowedRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

interface SignedAuthCodePayload {
  clientId: string;
  redirectUri: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  scope: string;
  exp: number;
}

function signAuthCode(payload: SignedAuthCodePayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', OAUTH_SIGNING_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyAuthCode(code: string): SignedAuthCodePayload | null {
  const parts = code.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac('sha256', OAUTH_SIGNING_SECRET)
    .update(data)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed as SignedAuthCodePayload;
  } catch {
    return null;
  }
}

function verifyPkceS256(verifier: string, challenge: string): boolean {
  const computed = crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64url');
  return computed === challenge;
}

/**
 * Mounts all MCP, OAuth 2.1 Discovery, and REST routes onto the Express application
 */
export function setupMcpRoutes(app: Express): void {
  // Parse application/x-www-form-urlencoded for OAuth token/authorize form posts
  app.use('/oauth', express.urlencoded({ extended: false }));

  // CORS preflight & MCP-specific exposed headers
  app.use((req: Request, res: Response, next) => {
    if (
      req.path.startsWith('/mcp') ||
      req.path.startsWith('/.well-known/') ||
      req.path.startsWith('/oauth/')
    ) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, DELETE, OPTIONS'
      );
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID'
      );
      res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  // 0. MCP OAuth 2.1 Metadata & Dynamic Client Registration (RFC 9728 / RFC 8414 / RFC 7591)
  // Enables Claude.ai Custom Connectors "Connect / Sign in" flow cleanly
  const sendProtectedResourceMetadata = (req: Request, res: Response) => {
    const origin = getServerOrigin(req);
    res.json({
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      scopes_supported: ['auramd:clinical'],
      bearer_methods_supported: ['header'],
      resource_name: 'AuraMD Clinical Decision Support',
    });
  };

  app.get('/.well-known/oauth-protected-resource', sendProtectedResourceMetadata);
  app.get('/.well-known/oauth-protected-resource/mcp', sendProtectedResourceMetadata);
  app.get('/.well-known/oauth-protected-resource/mcp/sse', sendProtectedResourceMetadata);

  app.get('/.well-known/oauth-authorization-server', (req: Request, res: Response) => {
    const origin = getServerOrigin(req);
    res.json({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      scopes_supported: ['auramd:clinical'],
    });
  });

  app.post('/oauth/register', (req: Request, res: Response) => {
    const body = req.body || {};
    const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
    const clientName = typeof body.client_name === 'string' ? body.client_name : 'Claude MCP Client';
    const clientId = `auramd_client_${crypto.randomBytes(12).toString('hex')}`;

    res.status(201).json({
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: body.token_endpoint_auth_method || 'none',
    });
  });

  app.get('/oauth/authorize', (req: Request, res: Response) => {
    const clientId = String(req.query.client_id || 'claude_connector');
    const redirectUri = String(req.query.redirect_uri || '');
    const state = String(req.query.state || '');
    const scope = String(req.query.scope || 'auramd:clinical');
    const codeChallenge = String(req.query.code_challenge || '');
    const codeChallengeMethod = String(req.query.code_challenge_method || 'S256');

    if (!redirectUri || !isAllowedRedirectUri(redirectUri)) {
      return res.status(400).send('Invalid or missing redirect_uri.');
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Authorize Connector — AuraMD</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f1215; color: #f3f4f6; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; }
    .card { max-width: 440px; width: 100%; background: #181c20; border: 1px solid #2c3137; border-radius: 20px; padding: 32px; box-shadow: 0 24px 64px rgba(0,0,0,0.5); }
    .badge { display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #22d3ee; background: rgba(34,211,238,0.12); border: 1px solid rgba(34,211,238,0.28); padding: 4px 10px; border-radius: 6px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 14px; color: #9ca3af; line-height: 1.5; margin: 0 0 20px; }
    .perms { background: #111417; border: 1px solid #2c3137; border-radius: 12px; padding: 14px 16px; margin-bottom: 24px; font-size: 13px; color: #d1d5db; }
    .perms li { margin: 6px 0; }
    .btn { width: 100%; background: #06b6d4; color: #05080a; border: none; border-radius: 12px; padding: 13px 16px; font-size: 14px; font-weight: 700; cursor: pointer; }
    .btn:hover { background: #22d3ee; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">AuraMD Clinical MCP</div>
    <h1>Connect External AI Assistant</h1>
    <p>Authorize your external AI client to invoke AuraMD clinical reasoning, ambient SOAP extraction, and Pakistan DRAP drug matching.</p>
    <ul class="perms">
      <li>Zero-PII server-side de-identification enforced</li>
      <li>Deterministic DRAP & international brand matching</li>
      <li>Freemium clinical quota ledger applied</li>
    </ul>
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(state)}" />
      <input type="hidden" name="scope" value="${escapeHtml(scope)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod)}" />
      <button type="submit" class="btn">Authorize &amp; Connect to AuraMD</button>
    </form>
  </div>
</body>
</html>`);
  });

  app.post('/oauth/authorize', (req: Request, res: Response) => {
    const clientId = String(req.body?.client_id || 'claude_connector');
    const redirectUri = String(req.body?.redirect_uri || '');
    const state = String(req.body?.state || '');
    const scope = String(req.body?.scope || 'auramd:clinical');
    const codeChallenge = String(req.body?.code_challenge || '');
    const codeChallengeMethod = String(req.body?.code_challenge_method || 'S256');

    if (!redirectUri || !isAllowedRedirectUri(redirectUri)) {
      return res.status(400).send('Invalid redirect_uri.');
    }

    const code = signAuthCode({
      clientId,
      redirectUri,
      codeChallenge: codeChallenge || undefined,
      codeChallengeMethod: codeChallengeMethod || undefined,
      scope,
      exp: Date.now() + 5 * 60 * 1000, // 5 minutes
    });

    const target = new URL(redirectUri);
    target.searchParams.set('code', code);
    if (state) target.searchParams.set('state', state);
    res.redirect(302, target.toString());
  });

  app.post('/oauth/token', (req: Request, res: Response) => {
    const grantType = String(req.body?.grant_type || '');

    if (grantType === 'refresh_token') {
      return res.json({
        access_token: DEFAULT_CLINIC_TOKEN,
        token_type: 'Bearer',
        expires_in: 2592000,
        refresh_token: `auramd_rt_${DEFAULT_CLINIC_TOKEN}`,
        scope: 'auramd:clinical',
      });
    }

    if (grantType !== 'authorization_code') {
      return res.status(400).json({ error: 'unsupported_grant_type' });
    }

    const code = String(req.body?.code || '');
    const codeVerifier = String(req.body?.code_verifier || '');
    const redirectUri = String(req.body?.redirect_uri || '');

    const payload = verifyAuthCode(code);
    if (!payload) {
      return res.status(400).json({ error: 'invalid_grant', error_description: 'Authorization code invalid or expired.' });
    }

    if (redirectUri && payload.redirectUri !== redirectUri) {
      return res.status(400).json({ error: 'invalid_grant', error_description: 'redirect_uri mismatch.' });
    }

    if (payload.codeChallenge) {
      if (!codeVerifier || !verifyPkceS256(codeVerifier, payload.codeChallenge)) {
        return res.status(400).json({ error: 'invalid_grant', error_description: 'PKCE code_verifier mismatch.' });
      }
    }

    return res.json({
      access_token: DEFAULT_CLINIC_TOKEN,
      token_type: 'Bearer',
      expires_in: 2592000,
      refresh_token: `auramd_rt_${DEFAULT_CLINIC_TOKEN}`,
      scope: payload.scope || 'auramd:clinical',
    });
  });

  // 1. Remote MCP over Server-Sent Events (SSE) - For Claude Desktop / Legacy SSE Connectors
  app.get('/mcp/sse', async (req: Request, res: Response) => {
    const auth = authenticateMcpRequest(req);
    if (!auth.authenticated || !auth.tokenRecord) {
      return res.status(401).json({ error: auth.error || 'Unauthorized' });
    }

    try {
      const server = createConfiguredMcpServer(auth.tokenRecord);
      const transport = new SSEServerTransport('/mcp/messages', res);
      const sessionId = transport.sessionId;

      sseTransports.set(sessionId, transport);

      const keepAlive = setInterval(() => {
        try {
          if (!res.writableEnded) {
            res.write(': keepalive\n\n');
          }
        } catch {
          clearInterval(keepAlive);
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        sseTransports.delete(sessionId);
      });

      await server.connect(transport);
    } catch (err: any) {
      console.error('SSE MCP Connection Error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to initialize MCP SSE connection' });
      }
    }
  });

  // Message handler for SSE session (must pass req.body because express.json() already consumed the stream)
  app.post('/mcp/messages', async (req: Request, res: Response) => {
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
    const transport = sseTransports.get(sessionId);

    if (!transport) {
      return res.status(404).json({ error: `Session not found or expired: ${sessionId}` });
    }

    try {
      await transport.handlePostMessage(req, res, req.body);
    } catch (err: any) {
      console.error('Error handling MCP message:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to process MCP message' });
      }
    }
  });

  // 2. Modern MCP Streamable HTTP Endpoint `/mcp` (Stateless - Claude.ai Custom Connectors & Serverless)
  app.all('/mcp', async (req: Request, res: Response) => {
    const auth = authenticateMcpRequest(req);
    if (!auth.authenticated || !auth.tokenRecord) {
      const origin = getServerOrigin(req);
      res.setHeader(
        'WWW-Authenticate',
        `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`
      );
      return res.status(401).json({
        jsonrpc: '2.0',
        id: req.body?.id || null,
        error: { code: -32001, message: auth.error || 'Unauthorized' },
      });
    }

    // If visited directly in browser without SSE Accept header, return clean server status JSON
    if (req.method === 'GET') {
      const accept = String(req.headers.accept || '');
      if (!accept.includes('text/event-stream')) {
        return res.json({
          status: 'active',
          protocol: 'MCP Streamable HTTP',
          server: 'AuraMD Clinical Decision Support',
          version: '2.0.0',
          endpoints: {
            streamableHttp: '/mcp',
            legacySse: '/mcp/sse',
            openApi: '/api/v1/openapi.json',
          },
          tools: [
            'assess_clinical_case',
            'match_generic_to_brands',
            'analyze_ambient_encounter',
            'get_auramd_quota',
          ],
        });
      }
    }

    if (req.method === 'DELETE') {
      return res.status(200).json({ closed: true });
    }

    try {
      const accept = String(req.headers.accept || '');
      const wantsSse = accept.includes('text/event-stream');
      if (req.method === 'POST' && (!accept.includes('application/json') || !wantsSse)) {
        // Allow simple JSON-RPC clients (and curl) without requiring both Accept media types
        req.headers.accept = 'application/json, text/event-stream';
      }

      const server = createConfiguredMcpServer(auth.tokenRecord);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: req.method === 'POST' && !wantsSse,
      });

      res.on('close', () => {
        transport.close().catch(() => {});
        server.close().catch(() => {});
      });

      await server.connect(transport);
      await transport.handleRequest(req, res, req.method === 'POST' ? req.body : undefined);
    } catch (err: any) {
      console.error('Streamable MCP error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          id: req.body?.id || null,
          error: { code: -32603, message: err?.message || 'Internal MCP server error' },
        });
      }
    }
  });

  // 3. REST Compatibility Bridge for ChatGPT Custom GPT Actions
  app.post('/api/v1/clinical/assess', async (req: Request, res: Response) => {
    const auth = authenticateMcpRequest(req);
    if (!auth.authenticated || !auth.tokenRecord) {
      return res.status(401).json({ error: auth.error || 'Unauthorized' });
    }

    const quota = checkAndConsumeQuota(auth.tokenRecord);
    if (!quota.allowed) {
      return res.status(429).json({ error: quota.message });
    }

    try {
      const { caseSummary, vitals, labs, suspectedDiagnosis, patientAge, patientGender } =
        req.body || {};
      if (!caseSummary || typeof caseSummary !== 'string') {
        return res.status(400).json({ error: 'caseSummary string is required' });
      }

      const scrubbedSummary = scrubPiiText(caseSummary);
      const scrubbedVitals = scrubPiiDeep(vitals || {});
      const scrubbedLabs = scrubPiiDeep(labs || {});

      const queryParts = [
        `CLINICAL PRESENTATION:\n${scrubbedSummary}`,
        suspectedDiagnosis ? `PROVISIONAL: ${suspectedDiagnosis}` : null,
        Object.keys(scrubbedVitals).length > 0 ? `VITALS: ${JSON.stringify(scrubbedVitals)}` : null,
        Object.keys(scrubbedLabs).length > 0 ? `LABS: ${JSON.stringify(scrubbedLabs)}` : null,
      ]
        .filter(Boolean)
        .join('\n\n');

      const patientData: any = {
        name: 'Patient (Masked)',
        age: patientAge || 45,
        gender: patientGender || 'Male',
        history: [
          {
            timestamp: Date.now(),
            historyNote: scrubbedSummary,
            vitals: scrubbedVitals,
            labs: scrubbedLabs,
          },
        ],
      };

      const result = await handleFetchClinicalReasoning(queryParts, patientData);
      const enriched = enrichPlanWithPharmaBrands(result.managementSteps || '');

      return res.json(
        scrubPiiDeep({
          success: true,
          assessment: result.executiveSummary,
          criticalTriggers: result.criticalTriggers || [],
          guidelines: result.guidelines,
          managementProtocol: enriched.enrichedText,
          clinicalReasoning: result.clinicalReasoning,
          blindspots: result.blindspots,
          references: result.references || [],
          formularyMatches: enriched.matchedDrugs,
          quotaRemaining: `${quota.count}/${quota.limit}`,
        })
      );
    } catch (err: any) {
      console.error('REST Assess error:', err);
      res.status(500).json({ error: err?.message || 'Clinical assessment failed' });
    }
  });

  app.post('/api/v1/pharma/match', (req: Request, res: Response) => {
    const { genericName } = req.body || {};
    if (!genericName || typeof genericName !== 'string') {
      return res.status(400).json({ error: 'genericName string is required' });
    }
    const match = matchGenericToBrands(genericName);
    res.json(match);
  });

  app.get('/api/v1/usage', (req: Request, res: Response) => {
    const auth = authenticateMcpRequest(req);
    const userId = auth.tokenRecord?.userId || 'physician_clinic_primary';
    res.json(getPhysicianUsage(userId));
  });

  // 4. OpenAPI 3.1 Spec for ChatGPT Custom GPT Actions
  app.get('/api/v1/openapi.json', (req: Request, res: Response) => {
    const host = req.get('host') || 'localhost:3000';
    const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    const serverUrl = `${protocol}://${host}`;

    res.json({
      openapi: '3.1.0',
      info: {
        title: 'AuraMD Clinical Decision Support API',
        description:
          "Evidence-based clinical reasoning, differential diagnosis, and Pakistan DRAP pharmaceutical matching engine for physicians.",
        version: '2.0.0',
      },
      servers: [{ url: serverUrl }],
      paths: {
        '/api/v1/clinical/assess': {
          post: {
            operationId: 'assessClinicalCase',
            summary: 'Generate evidence-based clinical assessment and treatment protocols',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['caseSummary'],
                    properties: {
                      caseSummary: { type: 'string', description: 'Patient symptoms and findings' },
                      vitals: { type: 'object', description: 'HR, BP, SpO2, Temp, RR' },
                      labs: { type: 'object', description: 'Blood glucose, ABG, electrolytes, etc.' },
                      suspectedDiagnosis: { type: 'string' },
                    },
                  },
                },
              },
            },
            responses: {
              '200': { description: 'Structured assessment, management plan, and citations' },
            },
          },
        },
        '/api/v1/pharma/match': {
          post: {
            operationId: 'matchGenericToBrands',
            summary: 'Map generic drug to Pakistan DRAP and international brands',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['genericName'],
                    properties: {
                      genericName: { type: 'string', example: 'Empagliflozin 10mg' },
                    },
                  },
                },
              },
            },
            responses: {
              '200': { description: 'Matched brands, dosages, and safety cautions' },
            },
          },
        },
      },
    });
  });

  // 5. In-App Token Management Endpoints
  app.get('/api/tokens', requireSessionAuth, (req: Request, res: Response) => {
    const tokens = listPhysicianTokens();
    res.json({
      defaultClinicToken: DEFAULT_CLINIC_TOKEN,
      tokens,
    });
  });

  app.post('/api/tokens', requireSessionAuth, (req: Request, res: Response) => {
    const { label } = req.body || {};
    const created = createPhysicianToken(
      'physician_clinic_primary',
      typeof label === 'string' && label.trim() ? label.trim() : 'External Connector'
    );
    res.json(created);
  });

  app.delete('/api/tokens/:id', requireSessionAuth, (req: Request, res: Response) => {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const success = typeof id === 'string' ? revokePhysicianToken(id) : false;
    res.json({ success });
  });
}
