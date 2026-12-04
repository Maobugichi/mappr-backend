import { z } from 'zod';
import { Type } from '@google/genai';

// README objects have required, declared own JSON data keys. Zod strict object
// projection alone can silently drop __proto__; reject extras BEFORE projection.
// Retained legacy step metadata deliberately does not use this schema builder.
export function readmeObjectSchema<S extends z.ZodRawShape>(shape: S) {
  const keys = new Set(Object.keys(shape));
  return z.preprocess((value, ctx) => {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const descriptors = Object.getOwnPropertyDescriptors(value), ownKeys = Reflect.ownKeys(descriptors);
      const prototype = Object.getPrototypeOf(value);
      if ((prototype !== Object.prototype && prototype !== null) || ownKeys.length !== keys.size
        || ownKeys.some(key => typeof key !== 'string' || !keys.has(key)
          || !Object.hasOwn(descriptors[key]!, 'value') || !descriptors[key]!.enumerable)) {
        ctx.addIssue({ code: 'custom', message: 'Invalid README object properties.' }); return z.NEVER;
      }
    }
    return value;
  }, z.strictObject(shape));
}

// Deliberately small — Features, Tech Stack, Architecture, Roadmap, and
// the cross-references to other generated artifacts are all assembled
// in code from data already in the map (see readmeRender.ts). Only
// these two sections have no existing equivalent to draw from.
const GettingStartedStepSchema = z.object({
  description: z.string(),
  // Not every step reduces to a literal command (e.g. "set up a
  // Postgres database and get a connection string") — null when there
  // isn't one, same "nullable, not optional" convention used
  // throughout this project since relationalSchema.ts.
  command: z.string().nullable(),
});

export const GeneratedReadmeSchema = readmeObjectSchema({
  overview: z.string(),
  // Strict only at new generation: saved legacy steps may retain extensions.
  gettingStarted: z.array(readmeObjectSchema(GettingStartedStepSchema.shape)),
});

export type GettingStartedStep = z.infer<typeof GettingStartedStepSchema>;
export type GeneratedReadme = z.infer<typeof GeneratedReadmeSchema>;

// Tied to map version, same convention as api_contracts/relational_schemas
// (not the ADR's hash-based approach — a README draws on features and
// the dev plan too, which the ADR's narrower techStack+architecture
// hash deliberately excludes).
export const ReadmeRecordSchema = z.object({
  mapId: z.string(),
  version: z.number().int(),
  overview: z.string(),
  gettingStarted: z.array(GettingStartedStepSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ReadmeRecord = z.infer<typeof ReadmeRecordSchema>;

const geminiStepSchema = {
  type: Type.OBJECT,
  properties: {
    description: { type: Type.STRING },
    command: { type: Type.STRING, nullable: true },
  },
  required: ['description', 'command'],
};

export const geminiReadmeResponseSchema = {
  type: Type.OBJECT,
  properties: {
    overview: { type: Type.STRING },
    gettingStarted: { type: Type.ARRAY, items: geminiStepSchema },
  },
  required: ['overview', 'gettingStarted'],
};
