import { handle, json, body, idOf } from '@/lib/http.js';
import { requireUser } from '@/lib/auth.js';
export const dynamic = 'force-dynamic';
import { openThread, reply, closeInquiry } from '@/lib/inquiries.js';
export const GET = handle(async (req, ctx) => json(openThread(requireUser(req, 'patient', 'receptionist'), idOf(ctx))));
export const POST = handle(async (req, ctx) => json(reply(requireUser(req, 'patient', 'receptionist'), idOf(ctx), await body(req)), 201));
export const DELETE = handle(async (req, ctx) => json(closeInquiry(requireUser(req, 'patient', 'receptionist'), idOf(ctx))));
