/* POST /api/autoparts/jobcards/plate-scan  (multipart, field "image"): read the number plate in a photo. Returns { plate } or { plate: null }; nothing is saved. */
import pool from '../config/database.js';
import config from '../config/env.js';
import { looksLikeImage } from '../middleware/upload.js';
import { AIProviderError, isConfigured } from '../modules/ai/provider.js';
import { scanPlate } from '../modules/ai/plateScan.js';
import { readPlate } from '../modules/ai/plateOcr.js';
import { allowance, enabled } from './ai.controller.js';

const bad = (res, message, status = 400, code) => res.status(status).json({ success: false, message, ...(code && { code }) });

const scan = async (req, res) => {
  const { businessId } = req.tenant;
  const f = req.file;
  if (!f) return bad(res, 'Take a photo of the number plate');
  // a phone camera may call a JPEG "image/jpg" or give no type at all: trust the file's own first bytes, not the label
  const mediaType = ['image/jpeg', 'image/png', 'image/webp'].find((m) => looksLikeImage(f.buffer, m));
  if (!mediaType) return bad(res, 'Use a JPEG, PNG or WebP photo');
  // our own reader first: free, no key, no plan allowance used
  let own = null;
  try { own = await readPlate(f.buffer); } catch (error) { console.error('plate ocr failed:', error.message); }
  if (own?.plate) return res.json({ success: true, data: { plate: own.plate, confidence: own.confidence, problem: null, make: null, colour: null } });
  // nothing found: if the AI service is set up and allowed, it gets one look (and uses an AI request); otherwise say why
  const ai = isConfigured() && (await enabled(businessId)) && (await allowance(businessId)).remaining !== 0;
  if (!ai) return res.json({ success: true, data: { plate: null, confidence: null, problem: 'no_plate', make: null, colour: null } });
  let r;
  try { r = await scanPlate({ mediaType, data: f.buffer.toString('base64') }); }
  catch (error) { if (error instanceof AIProviderError) return res.json({ success: true, data: { plate: null, confidence: null, problem: 'no_plate', make: null, colour: null } }); throw error; }
  await pool.query(`INSERT INTO ai_usage (business_id, user_id, model, input_tokens, output_tokens) VALUES ($1,$2,$3,$4,$5)`,
    [businessId, req.auth.userId, r.model || config.ai.model, r.usage.input_tokens, r.usage.output_tokens]);
  res.json({ success: true, data: { plate: r.plate, confidence: r.confidence, problem: r.problem, make: r.make, colour: r.colour } });
};

export default { scan };
