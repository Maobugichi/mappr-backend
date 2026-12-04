import type { generateStructured as SharedGenerator } from '../aiClient.js';
import type { MapprSystem } from '../../schema/mapprSystem.js';
import { SummaryOutputSchema } from '../../schema/changeProposal.js';
import { buildOverviewPrompt } from './overview.js';
import { ChangeError } from './errors.js';
import { throwIfCancelled, withAISignal } from '../aiCancellation.js';
import type { ZodType } from 'zod';
import type { PreviewRequest } from '../../schema/changeProposal.js';
import { ArchitectureOutputSchema, buildArchitectureChangePrompt } from './architecture.js';
import { TechStackOutputSchema, buildTechStackChangePrompt } from './techStack.js';
import { DatabaseOutputSchema, DATABASE_RELATION_TYPES, buildDatabaseChangePrompt } from './database.js';
import { DesignSystemOutputSchema, buildDesignSystemChangePrompt } from './designSystem.js';
import { DevelopmentPlanOutputSchema, buildDevelopmentPlanChangePrompt } from './developmentPlan.js';
import { ApiContractOutputSchema, buildApiContractChangePrompt, type ApiContractPayload } from './apiContract.js';
import { geminiApiContractResponseSchema } from '../../schema/apiContract.js';
import { RelationalSchemaOutputSchema, DocumentSchemaOutputSchema, buildRelationalSchemaChangePrompt, buildDocumentSchemaChangePrompt } from './dbSchema.js';
import { geminiRelationalResponseSchema } from '../../schema/relationalSchema.js';
import { geminiDocumentResponseSchema } from '../../schema/documentSchema.js';
import { buildReadmeChangePrompt, ReadmeContentOutputSchema } from './readmePreviewPolicy.js';
import type { ReadmePayload } from './readme.js';

export const OVERVIEW_GENERATOR_ID = 'overview-summary:shared-ai-v1';
const responseSchema = { type: 'OBJECT', properties: { summary: { type: 'STRING' } }, required: ['summary'] };
type ProviderOptions = { structured?: typeof SharedGenerator; timeoutMs?: number };
function scopedProvider<T, A = ApiContractPayload>(definition: { schema: ZodType<T>; response: object; name: string;
  prompt: (base: MapprSystem, instruction: string, context: PreviewRequest['context'], artifact?: A) => string; correction: string }, options: ProviderOptions) {
  const timeout = options.timeoutMs ?? 120000;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) throw new Error('Invalid change provider deadline');
  return async (base: MapprSystem, instruction: string, parent: AbortSignal,
    context: PreviewRequest['context'] = { activeView: 'overview', selectedTarget: null }, artifact?: A) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    parent.addEventListener('abort', abort, { once: true });
    if (parent.aborted) abort();
    const timer = setTimeout(abort, timeout);
    try {
      throwIfCancelled(controller.signal);
      // Lazy import: constructing the production engine never initializes SDKs.
      const structured = options.structured ?? (await withAISignal(import('../aiClient.js'), controller.signal)).generateStructured;
      throwIfCancelled(controller.signal);
      const output = await withAISignal(structured({
        buildPrompt: correction => definition.prompt(base, instruction, context, artifact) + (correction ? definition.correction : ''),
        zodSchema: definition.schema, geminiResponseSchema: definition.response, groqSchemaName: definition.name,
        signal: controller.signal, redactErrors: true,
      }), controller.signal);
      throwIfCancelled(controller.signal);
      const validated = definition.schema.safeParse(output);
      if (!validated.success) throw new ChangeError('change_not_valid');
      return validated.data;
    } catch (error) {
      if (controller.signal.aborted) throw new ChangeError('generation_timeout');
      if (error instanceof ChangeError) throw error;
      throw new ChangeError('change_generation_failed');
    } finally { clearTimeout(timer); parent.removeEventListener('abort', abort); }
  };
}
export function createOverviewProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: SummaryOutputSchema, response: responseSchema, name: 'overview_summary', prompt: buildOverviewPrompt,
    correction: '\nThe previous response did not match the schema. Return only one nonblank summary string, at most 4000 characters; no additional fields.' }, options);
}
export const generateOverviewSummary = createOverviewProvider();

const readmeStep = { type: 'OBJECT', properties: { description: { type: 'STRING' }, command: { type: 'STRING', nullable: true } }, required: ['description','command'] };
const readmeResponse = { type: 'OBJECT', properties: { operations: { type: 'ARRAY', minItems: 1, maxItems: 2, items: { anyOf: [
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['set_field'] }, path: { type: 'STRING', enum: ['readme.overview'] }, value: { type: 'STRING' } }, required: ['op','path','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['set_field'] }, path: { type: 'STRING', enum: ['readme.gettingStarted'] }, value: { type: 'ARRAY', items: readmeStep }, sourceIndices: { type: 'ARRAY', items: { type: 'INTEGER', nullable: true, minimum: 0 } } }, required: ['op','path','value','sourceIndices'] },
] } } }, required: ['operations'] };
export function createReadmeProvider(options: ProviderOptions = {}) {
  return scopedProvider<unknown,ReadmePayload>({ schema: ReadmeContentOutputSchema, response: readmeResponse, name: 'readme_change',
    prompt: buildReadmeChangePrompt, correction: '\nReturn only strict README set_field operations and complete known steps with sourceIndices. No metadata, summary, diff, provenance or canonical changes.' }, options);
}
export const generateReadmeChange = createReadmeProvider();

export const ARCHITECTURE_GENERATOR_ID = 'architecture-operations:shared-ai-v1';
const string = { type: 'STRING' }, node = { type: 'OBJECT', properties: { id: string, label: string, type: string, description: string }, required: ['id','label','type','description'] };
const edge = { type: 'OBJECT', properties: { from: string, to: string, label: { type: 'STRING', nullable: true } }, required: ['from','to'] };
const architectureResponse = { type: 'OBJECT', properties: { operations: { type: 'ARRAY', items: { anyOf: [
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: ['architecture.nodes'] }, value: node }, required: ['op','collection','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['remove_item'] }, collection: { type: 'STRING', enum: ['architecture.nodes'] }, key: string }, required: ['op','collection','key'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['replace_list'] }, path: { type: 'STRING', enum: ['architecture.edges'] }, value: { type: 'ARRAY', items: edge } }, required: ['op','path','value'] },
] } } }, required: ['operations'] };
export function createArchitectureProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: ArchitectureOutputSchema, response: architectureResponse, name: 'architecture_change',
    prompt: buildArchitectureChangePrompt, correction: '\nThe previous response did not match the schema. Return only allowed architecture operations and their required fields; no additional fields.' }, options);
}
export const generateArchitectureChange = createArchitectureProvider();

export const TECH_STACK_GENERATOR_ID = 'tech-stack-operations:shared-ai-v1';
const techStackItem = { type: 'OBJECT', properties: { category: string, choice: string, rationale: string }, required: ['category','choice','rationale'] };
const techStackResponse = { type: 'OBJECT', properties: { operations: { type: 'ARRAY', items: { anyOf: [
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: ['techStack'] }, value: techStackItem }, required: ['op','collection','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['remove_item'] }, collection: { type: 'STRING', enum: ['techStack'] }, key: string }, required: ['op','collection','key'] },
] } } }, required: ['operations'] };
export function createTechStackProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: TechStackOutputSchema, response: techStackResponse, name: 'tech_stack_change',
    prompt: buildTechStackChangePrompt, correction: '\nThe previous response did not match the schema. Return only allowed techStack operations with category, choice and rationale for upserts; no additional fields.' }, options);
}
export const generateTechStackChange = createTechStackProvider();

export const DATABASE_GENERATOR_ID = 'database-operations:shared-ai-v1';
const databaseField = { type: 'OBJECT', properties: { name: string, type: string }, required: ['name','type'] };
const databaseEntity = { type: 'OBJECT', properties: { id: string, name: string, fields: { type: 'ARRAY', items: databaseField } }, required: ['id','name','fields'] };
const databaseRelation = { type: 'OBJECT', properties: { from: string, to: string, type: { type: 'STRING', enum: DATABASE_RELATION_TYPES }, label: { type: 'STRING', nullable: true } }, required: ['from','to','type'] };
const databaseResponse = { type: 'OBJECT', properties: { operations: { type: 'ARRAY', items: { anyOf: [
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: ['dataModel.entities'] }, value: databaseEntity }, required: ['op','collection','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['remove_item'] }, collection: { type: 'STRING', enum: ['dataModel.entities'] }, key: string }, required: ['op','collection','key'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['replace_list'] }, path: { type: 'STRING', enum: ['dataModel.relations'] }, value: { type: 'ARRAY', items: databaseRelation } }, required: ['op','path','value'] },
] } } }, required: ['operations'] };
export function createDatabaseProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: DatabaseOutputSchema, response: databaseResponse, name: 'database_change',
    prompt: buildDatabaseChangePrompt, correction: '\nThe previous response did not match the schema. Return only allowed dataModel operations with canonical entity/field/relationship fields; no physical-schema fields or additional properties.' }, options);
}
export const generateDatabaseChange = createDatabaseProvider();

export const DESIGN_SYSTEM_GENERATOR_ID = 'design-system-operations:shared-ai-v1';
const designToken = { type: 'OBJECT', properties: { token: string, value: string }, required: ['token','value'] };
const designComponent = { type: 'OBJECT', properties: { name: string, description: string }, required: ['name','description'] };
const designSystemResponse = { type: 'OBJECT', properties: { operations: { type: 'ARRAY', items: { anyOf: [
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: ['designSystem.colors','designSystem.typography','designSystem.spacing'] }, value: designToken }, required: ['op','collection','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: ['designSystem.components'] }, value: designComponent }, required: ['op','collection','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['remove_item'] }, collection: { type: 'STRING', enum: ['designSystem.colors','designSystem.typography','designSystem.spacing','designSystem.components'] }, key: string }, required: ['op','collection','key'] },
] } } }, required: ['operations'] };
export function createDesignSystemProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: DesignSystemOutputSchema, response: designSystemResponse, name: 'design_system_change',
    prompt: buildDesignSystemChangePrompt, correction: '\nThe previous response did not match the schema. Return only allowed designSystem operations with token/value or name/description; no unsupported properties.' }, options);
}
export const generateDesignSystemChange = createDesignSystemProvider();

export const DEVELOPMENT_PLAN_GENERATOR_ID = 'development-plan-operations:shared-ai-v1';
const planItem = { type: 'OBJECT', properties: { description: string, relatedFeatures: { type: 'ARRAY', items: string } }, required: ['description','relatedFeatures'] };
const planPhase = { type: 'OBJECT', properties: { phase: { type: 'INTEGER', minimum: 1 }, title: string, items: { type: 'ARRAY', items: planItem } }, required: ['phase','title','items'] };
const developmentPlanResponse = { type: 'OBJECT', properties: { operations: { type: 'ARRAY', items: { anyOf: [
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: ['developmentPlan'] }, value: planPhase }, required: ['op','collection','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['remove_item'] }, collection: { type: 'STRING', enum: ['developmentPlan'] }, key: { type: 'INTEGER', minimum: 1 } }, required: ['op','collection','key'] },
] } } }, required: ['operations'] };
export function createDevelopmentPlanProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: DevelopmentPlanOutputSchema, response: developmentPlanResponse, name: 'development_plan_change',
    prompt: buildDevelopmentPlanChangePrompt, correction: '\nThe previous response did not match the schema. Return only allowed developmentPlan operations using numeric phases and description/relatedFeatures items; no invented task fields.' }, options);
}
export const generateDevelopmentPlanChange = createDevelopmentPlanProvider();

export const API_CONTRACT_GENERATOR_ID = 'api-contract-operations:shared-ai-v1';
const apiContractResponse = { type: 'OBJECT', properties: { operations: { type: 'ARRAY', items: { anyOf: [
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: ['apiContract.endpoints'] }, value: geminiApiContractResponseSchema.properties.endpoints.items }, required: ['op','collection','value'] },
  { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['remove_item'] }, collection: { type: 'STRING', enum: ['apiContract.endpoints'] }, key: string }, required: ['op','collection','key'] },
] } } }, required: ['operations'] };
export function createApiContractProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: ApiContractOutputSchema, response: apiContractResponse, name: 'api_contract_change',
    prompt: buildApiContractChangePrompt, correction: '\nThe previous response did not match the schema. Return only permitted apiContract.endpoints operations and complete declared endpoint fields; no read-only extensions, summary, diff or canonical changes.' }, options);
}
export const generateApiContractChange = createApiContractProvider();

export const RELATIONAL_SCHEMA_GENERATOR_ID = 'relational-schema-operations:shared-ai-v1';
export const DOCUMENT_SCHEMA_GENERATOR_ID = 'document-schema-operations:shared-ai-v1';
// Exactly the existing container models: no SQL/script or alternate schema model.
function schemaOperationsResponse(collection: string, value: object) {
  return { type: 'OBJECT', properties: { operations: { type: 'ARRAY', items: { anyOf: [
    { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['upsert_item'] }, collection: { type: 'STRING', enum: [collection] }, value }, required: ['op','collection','value'] },
    { type: 'OBJECT', properties: { op: { type: 'STRING', enum: ['remove_item'] }, collection: { type: 'STRING', enum: [collection] }, key: string }, required: ['op','collection','key'] },
  ] } } }, required: ['operations'] };
}
export function createRelationalSchemaProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: RelationalSchemaOutputSchema,
    response: schemaOperationsResponse('relationalSchema.tables', geminiRelationalResponseSchema.properties.tables.items),
    name: 'relational_schema_change', prompt: buildRelationalSchemaChangePrompt,
    correction: '\nThe previous response did not match the schema. Return only permitted relationalSchema.tables operations with complete declared table/column fields; no extensions, SQL, summary, diff or canonical changes.' }, options);
}
export function createDocumentSchemaProvider(options: ProviderOptions = {}) {
  return scopedProvider({ schema: DocumentSchemaOutputSchema,
    response: schemaOperationsResponse('documentSchema.collections', geminiDocumentResponseSchema.properties.collections.items),
    name: 'document_schema_change', prompt: buildDocumentSchemaChangePrompt,
    correction: '\nThe previous response did not match the schema. Return only permitted documentSchema.collections operations with complete declared collection/field fields and raw names; no extensions, script, summary, diff or canonical changes.' }, options);
}
export const generateRelationalSchemaChange = createRelationalSchemaProvider();
export const generateDocumentSchemaChange = createDocumentSchemaProvider();
