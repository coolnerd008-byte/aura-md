/**
 * AuraMD Remote MCP Server & REST Integration Layer
 * 
 * Exposes AuraMD's clinical reasoning engine, Pakistan DRAP pharmaceutical matching,
 * and freemium quotas to Claude and ChatGPT via Model Context Protocol (Streamable SSE + HTTP)
 * and OpenAPI 3.1 REST bridge.
 */

import { Express, Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { z } from 'zod';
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

/**
 * Mounts all MCP and REST routes onto the Express application
 */
export function setupMcpRoutes(app: Express): void {
  // 1. Remote MCP over Server-Sent Events (SSE) - For Claude Desktop & Claude.ai Remote Connectors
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

      req.on('close', () => {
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

  // Message handler for SSE session
  app.post('/mcp/messages', async (req: Request, res: Response) => {
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
    const transport = sseTransports.get(sessionId);

    if (!transport) {
      return res.status(404).json({ error: `Session not found or expired: ${sessionId}` });
    }

    try {
      await transport.handlePostMessage(req, res);
    } catch (err: any) {
      console.error('Error handling MCP message:', err);
      res.status(500).json({ error: 'Failed to process MCP message' });
    }
  });

  // 2. Streamable Direct HTTP POST `/mcp` (Stateless JSON-RPC 2.0 Handler)
  app.post('/mcp', async (req: Request, res: Response) => {
    const auth = authenticateMcpRequest(req);
    if (!auth.authenticated || !auth.tokenRecord) {
      return res.status(401).json({
        jsonrpc: '2.0',
        id: req.body?.id || null,
        error: { code: -32001, message: auth.error || 'Unauthorized' },
      });
    }

    const { method, params, id } = req.body || {};

    if (method === 'initialize') {
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'AuraMD Clinical Decision Support',
            version: '2.0.0',
          },
        },
      });
    }

    if (method === 'tools/list') {
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          tools: [
            {
              name: 'assess_clinical_case',
              description:
                "Invoke AuraMD's clinical reasoning engine to generate evidence-based clinical assessments, differential diagnoses, critical triggers, and guideline management protocols with Pakistan DRAP & international brand equivalents.",
              inputSchema: {
                type: 'object',
                properties: {
                  caseSummary: {
                    type: 'string',
                    description: 'Clinical vignette, presentation, or SOAP note.',
                  },
                  vitals: {
                    type: 'object',
                    properties: {
                      heartRate: { type: 'number' },
                      bloodPressure: { type: 'string' },
                      respiratoryRate: { type: 'number' },
                      oxygenSaturation: { type: 'number' },
                      temperature: { type: 'number' },
                    },
                  },
                  labs: {
                    type: 'object',
                    properties: {
                      bloodGlucose: { type: 'number' },
                      ph: { type: 'number' },
                      bicarbonate: { type: 'number' },
                      potassium: { type: 'number' },
                      sodium: { type: 'number' },
                      anionGap: { type: 'number' },
                      lactate: { type: 'number' },
                      creatinine: { type: 'number' },
                    },
                  },
                  suspectedDiagnosis: { type: 'string' },
                  patientAge: { type: 'number' },
                  patientGender: { type: 'string', enum: ['Male', 'Female'] },
                },
                required: ['caseSummary'],
              },
            },
            {
              name: 'match_generic_to_brands',
              description:
                'Deterministic rule-based pharmaceutical matcher mapping generic INNs to Pakistan DRAP and international registered brands with safety alerts.',
              inputSchema: {
                type: 'object',
                properties: {
                  genericName: {
                    type: 'string',
                    description: 'Generic INN name (e.g. "Empagliflozin", "Metformin 500mg")',
                  },
                },
                required: ['genericName'],
              },
            },
            {
              name: 'get_auramd_quota',
              description: 'Check remaining weekly/monthly analysis quota for AuraMD.',
              inputSchema: { type: 'object', properties: {} },
            },
          ],
        },
      });
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};

      try {
        if (toolName === 'assess_clinical_case') {
          const quota = checkAndConsumeQuota(auth.tokenRecord);
          if (!quota.allowed) {
            return res.json({
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: `[AURAMD_LIMIT_EXCEEDED]: ${quota.message}` }],
              },
            });
          }

          const scrubbedSummary = scrubPiiText(toolArgs.caseSummary || '');
          const scrubbedVitals = scrubPiiDeep(toolArgs.vitals || {});
          const scrubbedLabs = scrubPiiDeep(toolArgs.labs || {});

          const queryParts = [
            `CLINICAL CASE PRESENTATION:\n${scrubbedSummary}`,
            toolArgs.suspectedDiagnosis
              ? `PROVISIONAL SUSPICION: ${toolArgs.suspectedDiagnosis}`
              : null,
            Object.keys(scrubbedVitals).length > 0
              ? `VITALS: ${JSON.stringify(scrubbedVitals)}`
              : null,
            Object.keys(scrubbedLabs).length > 0
              ? `LABS: ${JSON.stringify(scrubbedLabs)}`
              : null,
          ]
            .filter(Boolean)
            .join('\n\n');

          const patientData: any = {
            name: 'Patient (Masked)',
            age: toolArgs.patientAge || 45,
            gender: toolArgs.patientGender || 'Male',
            history: [
              {
                timestamp: Date.now(),
                historyNote: scrubbedSummary,
                vitals: scrubbedVitals,
                labs: scrubbedLabs,
              },
            ],
          };

          const reasoningResult = await handleFetchClinicalReasoning(queryParts, patientData);
          const enrichedManagement = enrichPlanWithPharmaBrands(
            reasoningResult.managementSteps || ''
          );

          const payload = scrubPiiDeep({
            auramdExecutiveSummary: reasoningResult.executiveSummary,
            criticalTriggers: reasoningResult.criticalTriggers || [],
            guidelines: reasoningResult.guidelines,
            managementProtocol: enrichedManagement.enrichedText,
            clinicalReasoning: reasoningResult.clinicalReasoning,
            blindspots: reasoningResult.blindspots,
            keyTrials: reasoningResult.keyTrials || [],
            references: reasoningResult.references || [],
            matchedBrands: enrichedManagement.matchedDrugs,
            quota: `${quota.count}/${quota.limit}`,
          });

          return res.json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
            },
          });
        }

        if (toolName === 'match_generic_to_brands') {
          const match = matchGenericToBrands(toolArgs.genericName || '');
          return res.json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(match, null, 2) }],
            },
          });
        }

        if (toolName === 'get_auramd_quota') {
          const usage = getPhysicianUsage(auth.tokenRecord.userId);
          return res.json({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(usage, null, 2) }],
            },
          });
        }

        return res.json({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Tool not found: ${toolName}` },
        });
      } catch (err: any) {
        return res.json({
          jsonrpc: '2.0',
          id,
          error: { code: -32000, message: err?.message || 'Execution error' },
        });
      }
    }

    return res.json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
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
  app.get('/api/tokens', (req: Request, res: Response) => {
    const tokens = listPhysicianTokens();
    res.json({
      defaultClinicToken: DEFAULT_CLINIC_TOKEN,
      tokens,
    });
  });

  app.post('/api/tokens', (req: Request, res: Response) => {
    const { label } = req.body || {};
    const created = createPhysicianToken(
      'physician_clinic_primary',
      typeof label === 'string' && label.trim() ? label.trim() : 'External Connector'
    );
    res.json(created);
  });

  app.delete('/api/tokens/:id', (req: Request, res: Response) => {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const success = typeof id === 'string' ? revokePhysicianToken(id) : false;
    res.json({ success });
  });
}
