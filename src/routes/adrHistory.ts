import { Router, type RequestHandler } from 'express';
import { readAdrHistory } from '../services/adrHistory.js';
import { ArtifactError } from '../services/artifacts/provenance.js';
import { CanonicalMapNotFoundError, RevisionNotReadyError } from '../services/canonicalRevision.js';

const router = Router();
const read: RequestHandler = async (req, res) => {
  res.set('Cache-Control', 'no-store'); res.vary('Cookie');
  if (!req.hasEstablishedAnonSession) { res.status(401).json({ error: 'session_required' }); return; }
  try {
    const result = await readAdrHistory(String(req.params.id), req.anonId, req.query,
      req.params.generationId === undefined ? undefined : String(req.params.generationId));
    res.set('X-Mappr-Current-Revision', String(result.currentRevision));
    if ('generation' in result) res.set('X-Mappr-Artifact-Generation', result.generation.generationId);
    res.status(200).json(result);
  } catch (error) {
    // Never forward arbitrary details, exception messages, snapshots or Zod data.
    let status = 500, code = 'internal_error';
    if (error instanceof CanonicalMapNotFoundError) { status = 404; code = 'not_found'; }
    else if (error instanceof RevisionNotReadyError) { status = 503; code = 'revision_not_ready'; }
    else if (['42703','42P01','55P03','57014'].includes((error as { code?: string } | null)?.code ?? '')) {
      status = 503; code = 'artifact_safety_not_ready';
    } else if (error instanceof ArtifactError && ((error.status === 400 && error.code === 'invalid_request')
      || (error.status === 404 && error.code === 'not_found'))) { status = error.status; code = error.code; }
    res.status(status).json({ error: code });
  }
};

// Express GET handlers also serve HEAD with identical checks/headers, no body.
router.get('/maps/:id/adrs/generations', read);
router.get('/maps/:id/adrs/generations/:generationId', read);
export default router;
