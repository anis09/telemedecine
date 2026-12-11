import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { fail, isDuplicateKey, json, serverError } from "@/lib/http";
import ForumComment from "@/models/ForumComment";
import ForumPost from "@/models/ForumPost";
import { canDeleteReply, canEditReply, canReply, cleanText, validateReply } from "@/lib/forum/rules";
import { toForumQuestion, toForumReply } from "@/lib/forum/server";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

type Ctx = { params: Promise<{ id: string }> };
type ReplyInput = { questionId?: unknown; content?: unknown };

const isClientId = (id: string) => /^[A-Za-z0-9_-]{1,80}$/.test(id);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Idempotent create/update used by the offline outbox. */
export async function PUT(req: Request, { params }: Ctx) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireUser(req, ["PATIENT", "DOCTOR"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const { id } = await params;
    if (!isClientId(id)) return fail(400, "Identifiant de réponse invalide.");
    const raw = await req.json().catch(() => null);
    if (!isRecord(raw)) return fail(400, "Requête invalide.");
    const body = raw as ReplyInput;
    const errors = validateReply(body.content);
    if (errors.length) return fail(400, errors.join("\n"));

    await connectDB();
    const existing = await ForumComment.findOne({ clientId: id });
    if (existing) {
      if (existing.status !== "PUBLISHED")
        return fail(404, "Réponse introuvable.");

      // Détection de conflit concurrentiel (If-Unmodified-Since)
      const ifUnmodifiedSince = req.headers.get("if-unmodified-since");
      if (ifUnmodifiedSince) {
        const clientSince = new Date(ifUnmodifiedSince).getTime();
        const serverUpdated = existing.updatedAt ? existing.updatedAt.getTime() : 0;
        if (serverUpdated > clientSince) {
          return fail(409, "Conflit : la réponse a été modifiée par un autre appareil. Rechargez et réessayez.");
        }
      }

      const post = await ForumPost.findById(existing.postId).lean();
      if (!post || post.status !== "PUBLISHED")
        return fail(404, "Question introuvable.");
      const questionId = post.clientId || String(post._id);
      if (!canEditReply(toForumReply(existing.toObject(), questionId), user))
        return fail(403, "Vous ne pouvez modifier que vos propres réponses.");

      existing.content = cleanText(body.content);
      await existing.save();
      return json(toForumReply(existing.toObject(), questionId));
    }

    const questionId = typeof body.questionId === "string" ? body.questionId : "";
    if (!isClientId(questionId))
      return fail(400, "Identifiant de question invalide.");
    const post = await ForumPost.findOne({
      clientId: questionId,
      status: "PUBLISHED",
    });
    if (!post) return fail(404, "Question introuvable.");

    const comments = await ForumComment.find({ postId: post._id, status: "PUBLISHED" }).lean();
    const question = toForumQuestion(post.toObject());
    const replies = comments.map((comment) =>
      toForumReply(comment, question.id),
    );
    if (!canReply(user, question, replies))
      return fail(409, "Cette discussion est clôturée ou vous ne pouvez pas y répondre.");

    try {
      const reply = await ForumComment.create({
        clientId: id,
        postId: post._id,
        authorId: new Types.ObjectId(user.id),
        authorName: user.name,
        authorRole: user.role === "DOCTOR" ? "DOCTOR" : "PATIENT",
        content: cleanText(body.content),
      });
      if (user.role === "DOCTOR") {
        post.isClosed = true;
        post.isLocked = true;
        post.closedAt = new Date();
        post.closedBy = user.name;
        await post.save();
      }

      return json(toForumReply(reply.toObject(), question.id), 201);
    } catch (e) {
      if (isDuplicateKey(e)) return fail(409, "Cette réponse existe déjà.");
      throw e;
    }
  } catch (e) {
    return serverError(e);
  }
}

/** Soft-delete a reply so the discussion's moderation history remains intact. */
export async function DELETE(req: Request, { params }: Ctx) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireUser(req, ["PATIENT", "DOCTOR"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  try {
    const { id } = await params;
    if (!isClientId(id)) return fail(404, "Réponse introuvable.");
    await connectDB();
    const reply = await ForumComment.findOne({ clientId: id, status: "PUBLISHED" });
    if (!reply) return fail(404, "Réponse introuvable.");
    const post = await ForumPost.findById(reply.postId).lean();
    if (!post) return fail(404, "Question introuvable.");
    if (!canDeleteReply(
      toForumReply(reply.toObject(), post.clientId || String(post._id)),
      user,
    )) {
      return fail(403, "Vous ne pouvez pas supprimer cette réponse.");
    }

    reply.status = "DELETED";
    await reply.save();
    return new Response(null, { status: 204 });
  } catch (e) {
    return serverError(e);
  }
}
