import { Router,type RequestHandler } from 'express';
import { readReadmeHistory } from '../services/readmeHistory.js';
import { ArtifactError } from '../services/artifacts/provenance.js';
import { CanonicalMapNotFoundError,RevisionNotReadyError } from '../services/canonicalRevision.js';
const router=Router();
const read:RequestHandler=async(req,res)=>{
  res.set('Cache-Control','no-store');res.vary('Cookie');
  if(!req.hasEstablishedAnonSession){res.status(401).json({error:'session_required'});return;}
  try{
    const result=await readReadmeHistory(String(req.params.id),req.anonId,req.query,req.params.generationId===undefined?undefined:String(req.params.generationId));
    res.set('X-Mappr-Current-Revision',String(result.currentRevision));
    if('generation'in result)res.set('X-Mappr-Artifact-Generation',result.generation.generationId);
    res.status(200).json(result);
  }catch(error){
    let status=500,code='internal_error';
    if(error instanceof CanonicalMapNotFoundError){status=404;code='not_found';}
    else if(error instanceof RevisionNotReadyError){status=503;code='revision_not_ready';}
    else if(['42703','42P01','55P03','57014'].includes((error as {code?:string})?.code??'')){status=503;code='artifact_safety_not_ready';}
    else if(error instanceof ArtifactError&&[400,404,503].includes(error.status)&&['invalid_request','not_found','artifact_safety_not_ready'].includes(error.code)){status=error.status;code=error.code;}
    res.status(status).json({error:code});
  }
};
router.get('/maps/:id/readme/generations',read);
router.get('/maps/:id/readme/generations/:generationId',read);
export default router;
