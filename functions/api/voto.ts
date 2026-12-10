import { handleVote, type VoteDb } from '../../src/data/votes.ts';

// --- Funzione Cloudflare Pages: POST /api/voto ---

export const onRequest = (ctx: { request: Request; env: { VOTI?: VoteDb } }) => handleVote(ctx.request, ctx.env.VOTI);
