import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { fail, isDuplicateKey, json, serverError } from "@/lib/http";
import ForumComment from "@/models/ForumComment";
import ForumPost from "@/models/ForumPost";
import { canDeleteQuestion, canEditQuestion, cleanText, validateQuestion } from "@/lib/forum/rules";
import { toForumQuestion, toForumReply } from "@/lib/forum/server";
import type { QuestionInput } from "@/lib/forum/types";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";

type Ctx = { params: Promise<{ id: string }> };
type Body = Partial<QuestionInput>;

const isClientId = (id: string) => /^[A-Za-z0-9_-]{1,80}$/.test(id);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export async function GET(req: Request, { params }: Ctx) {
  const auth = await requireUser(req, ["PATIENT", "DOCTOR"]);
  if (auth.error) return auth.error;

  try {
    const { id } = await params;
    if (!isClientId(id)) return fail(404, "Question introuvable.");
    await connectDB();

    const post = await ForumPost.findOne({ clientId: id, status: "PUBLISHED" }).lean();
    if (!post) return fail(404, "Question introuvable.");
    const comments = await ForumComment.find({
      postId: post._id,
      status: "PUBLISHED",
    })
      .sort({ createdAt: 1 })
      .lean();

    return json({
      question: toForumQuestion(post),
      replies: comments.map((comment) => toForumReply(comment, id)),
    });
  } catch (e) {
    return serverError(e);
  }
}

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
    if (!isClientId(id)) return fail(400, "Identifiant de question invalide.");
    const raw = await req.json().catch(() => null);
    if (!isRecord(raw)) return fail(400, "Requête invalide.");
    const body = raw as Body;
    const input: Partial<QuestionInput> = {
      title: body.title,
      content: body.content,
      photo: body.photo,
    };
    const errors = validateQuestion(input);
    if (errors.length) return fail(400, errors.join("\n"));

    await connectDB();
    let post = await ForumPost.findOne({ clientId: id });
    if (!post) {
      if (user.role !== "PATIENT")
        return fail(403, "Seul un patient peut créer une question.");
      try {
        post = await ForumPost.create({
          clientId: id,
          authorId: new Types.ObjectId(user.id),
          authorName: user.name,
          authorRole: user.role,
          title: cleanText(input.title),
          content: cleanText(input.content),
          photo: input.photo || undefined,
          aiAnalysis: input.photo ? "pending" : undefined,
        });
      } catch (e) {
        if (isDuplicateKey(e)) return fail(409, "Cette question existe déjà.");
        throw e;
      }
      return json(toForumQuestion(post.toObject()), 201);
    }
    if (post.status !== "PUBLISHED") return fail(404, "Question introuvable.");

    const dto = toForumQuestion(post.toObject());
    if (!canEditQuestion(dto, user))
      return fail(403, "Vous ne pouvez modifier que vos propres questions ouvertes.");

    const doctorReply = await ForumComment.exists({
      postId: post._id,
      authorRole: "DOCTOR",
      status: "PUBLISHED",
    });
    if (post.isClosed || post.isLocked || doctorReply)
      return fail(409, "Cette question est clôturée et ne peut plus être modifiée.");

    // Détection de conflit concurrentiel (If-Unmodified-Since)
    const ifUnmodifiedSince = req.headers.get("if-unmodified-since");
    if (ifUnmodifiedSince) {
      const clientSince = new Date(ifUnmodifiedSince).getTime();
      const serverUpdated = post.updatedAt ? post.updatedAt.getTime() : 0;
      if (serverUpdated > clientSince) {
        return json({
          error: "CONFLICT",
          message: "La question a été modifiée sur le serveur.",
          serverVersion: {
            title: post.title,
            content: post.content,
            photo: post.photo,
            updatedAt: post.updatedAt,
          },
          localVersion: {
            title: cleanText(input.title),
            content: cleanText(input.content),
            photo: input.photo,
          },
          resolutionRequired: true,
        }, 409);
      }
    }

    const nextPhoto = input.photo === undefined ? post.photo : input.photo || undefined;
    const photoChanged = nextPhoto !== post.photo;
    post.title = cleanText(input.title);
    post.content = cleanText(input.content);
    if (photoChanged) {
      if (nextPhoto) {
        post.photo = nextPhoto;
        post.aiAnalysis = "pending";
      } else {
        post.photo = undefined;
        post.aiAnalysis = undefined;
      }
      await ForumComment.updateMany(
        { postId: post._id, authorRole: "AI" },
        { $set: { status: "DELETED" } },
      );
    }
    await post.save();
    return json(toForumQuestion(post.toObject()));
  } catch (e) {
    return serverError(e);
  }
}

/** Soft-delete a question and its replies so moderation history is retained. */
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
    if (!isClientId(id)) return fail(404, "Question introuvable.");
    await connectDB();
    const post = await ForumPost.findOne({ clientId: id, status: "PUBLISHED" });
    if (!post) return fail(404, "Question introuvable.");
    if (!canDeleteQuestion(toForumQuestion(post.toObject()), user))
      return fail(403, "Vous ne pouvez pas supprimer cette question.");

    post.status = "DELETED";
    await post.save();
    await ForumComment.updateMany(
      { postId: post._id, status: { $ne: "DELETED" } },
      { $set: { status: "DELETED" } },
    );
    return new Response(null, { status: 204 });
  } catch (e) {
    return serverError(e);
  }
}
