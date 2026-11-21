import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { fail, isDuplicateKey, json, serverError } from "@/lib/http";
import { analyzeQuestionPhoto, AiUnavailableError } from "@/lib/forum/ai";
import { AI_AUTHOR, cleanText, validateQuestion } from "@/lib/forum/rules";
import ForumComment from "@/models/ForumComment";
import ForumPost from "@/models/ForumPost";

/**
 * Analyse par l'IA de la photo jointe à une question du forum et sauvegarde
 * la réponse côté serveur.
 */
export async function POST(req: Request) {
  const auth = await requireUser(req, ["PATIENT"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Requête invalide.");
  const { questionId, replyId, title, content, photo } = body as Record<string, unknown>;
  if (
    typeof questionId !== "string" ||
    !/^[A-Za-z0-9_-]{1,80}$/.test(questionId) ||
    typeof replyId !== "string" ||
    !/^[A-Za-z0-9_-]{1,80}$/.test(replyId)
  ) {
    return fail(400, "Identifiants de question ou de réponse invalides.");
  }
  if (!photo) return fail(400, "Aucune photo à analyser.");
  const errors = validateQuestion({ title, content, photo } as never);
  if (errors.length) return fail(400, errors.join("\n"));

  try {
    await connectDB();
    let post = await ForumPost.findOne({ clientId: questionId });
    if (!post) {
      try {
        post = await ForumPost.create({
          clientId: questionId,
          authorId: new Types.ObjectId(auth.user.id),
          authorName: auth.user.name,
          authorRole: "PATIENT",
          title: cleanText(title),
          content: cleanText(content),
          photo: photo as string,
          aiAnalysis: "pending",
        });
      } catch (e) {
        if (!isDuplicateKey(e)) throw e;
        post = await ForumPost.findOne({ clientId: questionId });
      }
    }
    if (!post) return fail(409, "La question est en cours de synchronisation. Réessayez.");
    if (String(post.authorId) !== auth.user.id || post.status !== "PUBLISHED")
      return fail(404, "Question introuvable.");
    if (post.photo !== photo)
      return fail(409, "La photo de la question a changé. Rechargez la discussion.");
    const existing = await ForumComment.findOne({ clientId: replyId });
    if (existing && (String(existing.postId) !== String(post._id) || existing.authorRole !== "AI"))
      return fail(409, "Cette réponse existe déjà.");

    const text = await analyzeQuestionPhoto({
      title: post.title,
      content: post.content,
      photo: post.photo,
    });
    await ForumComment.updateMany(
      { postId: post._id, authorRole: "AI", status: "PUBLISHED" },
      { $set: { status: "DELETED" } },
    );
    const reply = existing
      ? Object.assign(existing, { content: text, status: "PUBLISHED" as const })
      : await ForumComment.create({
          clientId: replyId,
          postId: post._id,
          authorName: AI_AUTHOR.name,
          authorRole: "AI",
          content: text,
        });
    if (existing) await reply.save();
    post.aiAnalysis = "done";
    await post.save();
    return json({ text, replyId });
  } catch (e) {
    if (e instanceof AiUnavailableError) return fail(503, e.message);
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError"))
      return fail(504, "L'analyse a pris trop de temps. Réessayez.");
    return serverError(e);
  }
}
