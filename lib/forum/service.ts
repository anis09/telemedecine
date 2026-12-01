import { getDB } from "../db";
import { apiFetch, apiJson, ApiError } from "../api";
import { getSessionUser } from "../session";
import type {
  Actor,
  ForumQuestion,
  ForumQuestionSummary,
  ForumReply,
  QuestionInput,
} from "./types";
import {
  AI_AUTHOR,
  canAskQuestion,
  canRequestAiAnalysis,
  isAiReply,
  LIMITS,
  canDeleteQuestion,
  canDeleteReply,
  canEditQuestion,
  canEditReply,
  canReply,
  cleanText,
  isQuestionClosed,
  validateQuestion,
  validateReply,
} from "./rules";

// Toutes les écritures passent par ce service : il vérifie la session,
// les droits et la validation avant de toucher à la base. L'auteur est
// toujours pris dans la session, jamais dans les données envoyées.

export class ForumError extends Error {
  constructor(
    message: string,
    public code: "VALIDATION" | "FORBIDDEN" | "NOT_FOUND" | "UNAUTHENTICATED",
  ) {
    super(message);
    this.name = "ForumError";
  }
}

function requireActor(actor: Actor | null | undefined): Actor {
  if (!actor?.id || !actor.role || !actor.name)
    throw new ForumError("Vous devez être connecté.", "UNAUTHENTICATED");
  return actor;
}

function assertValid(errors: string[]) {
  if (errors.length) throw new ForumError(errors.join("\n"), "VALIDATION");
}

const now = () => new Date().toISOString();
const syncInBackground = () => {
  syncPendingForum().catch((e) => console.warn("Synchronisation du forum reportée :", e));
};

// --- Lecture ---------------------------------------------------------------

export async function listQuestions(): Promise<ForumQuestionSummary[]> {
  const db = await getDB();
  const [questions, replies] = await Promise.all([
    db.getAll("forumQuestions"),
    db.getAll("forumReplies"),
  ]);
  const byQuestion = new Map<string, ForumReply[]>();
  for (const r of replies) {
    const list = byQuestion.get(r.question_id) ?? [];
    list.push(r);
    byQuestion.set(r.question_id, list);
  }
  return questions
    .map((q) => {
      const list = byQuestion.get(q.id) ?? [];
      const hasDoctorReply = list.some((r) => r.author_role === "DOCTOR");
      const isClosed = Boolean(q.isClosed || hasDoctorReply);
      const lastReply = list.reduce<ForumReply | undefined>(
        (last, r) => (!last || r.created_at > last.created_at ? r : last),
        undefined,
      );
      return {
        ...q,
        isClosed,
        hasDoctorReply,
        replyCount: list.length,
        lastReply,
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getQuestion(id: string) {
  const db = await getDB();
  const local = await db.get("forumQuestions", id);
  if (typeof navigator !== "undefined" && !navigator.onLine) return local;

  try {
    const remote = await apiJson<{ question: ForumQuestion; replies: ForumReply[] }>(
      `/api/forum/questions/${encodeURIComponent(id)}`,
    );
    await db.put("forumQuestions", {
      ...remote.question,
      photo: remote.question.photo ?? local?.photo,
      ai_analysis: remote.question.ai_analysis ?? local?.ai_analysis,
    });
    for (const reply of remote.replies) await db.put("forumReplies", reply);
    return remote.question;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return undefined;
    throw e;
  }
}

export async function listReplies(questionId: string): Promise<ForumReply[]> {
  const db = await getDB();
  const replies = await db.getAllFromIndex("forumReplies", "by-question", questionId);
  return sortReplies(replies);
}

/** Ordre du fil : la réponse de l'IA d'abord, puis les autres par date. */
export const sortReplies = (replies: ForumReply[]) =>
  [...replies].sort(
    (a, b) => Number(isAiReply(b)) - Number(isAiReply(a)) || a.created_at.localeCompare(b.created_at),
  );

// --- Questions -------------------------------------------------------------

export async function createQuestion(
  actor: Actor | null | undefined,
  input: Partial<QuestionInput>,
): Promise<ForumQuestion> {
  const user = requireActor(actor);
  if (!canAskQuestion(user))
    throw new ForumError("Seuls les patients peuvent poser une question.", "FORBIDDEN");
  assertValid(validateQuestion(input));

  const t = now();
  const question: ForumQuestion = {
    id: crypto.randomUUID(),
    author_id: user.id,
    author_name: user.name,
    author_role: user.role,
    title: cleanText(input.title),
    content: cleanText(input.content),
    created_at: t,
    updated_at: t,
    syncStatus: "pending",
    isClosed: false,
  };
  if (input.photo) {
    question.photo = input.photo;
    question.ai_analysis = "pending";
  }
  await (await getDB()).add("forumQuestions", question);
  syncInBackground();
  return question;
}

export async function updateQuestion(
  actor: Actor | null | undefined,
  id: string,
  input: Partial<QuestionInput>,
): Promise<ForumQuestion> {
  const user = requireActor(actor);
  const db = await getDB();
  const tx = db.transaction(["forumQuestions", "forumReplies", "deleted"], "readwrite");
  const store = tx.objectStore("forumQuestions");
  const old = await store.get(id);
  if (!old) throw new ForumError("Question introuvable.", "NOT_FOUND");
  if (!canEditQuestion(old, user))
    throw new ForumError(
      old.isClosed
        ? "Cette question est clôturée et ne peut plus être modifiée."
        : "Vous ne pouvez modifier que vos propres questions.",
      "FORBIDDEN",
    );
  assertValid(validateQuestion(input));

  // Seuls le titre, le contenu et la photo sont modifiables : id, auteur et
  // date de création viennent de l'enregistrement existant.
  const next: ForumQuestion = {
    ...old,
    title: cleanText(input.title),
    content: cleanText(input.content),
    updated_at: now(),
    syncStatus: "pending",
  };

  // Photo : `undefined` = inchangée. Nouvelle photo ou photo retirée : la
  // réponse de l'IA ne correspond plus, elle est supprimée (et refaite si
  // une nouvelle photo est jointe).
  const photo = input.photo === undefined ? old.photo : input.photo || undefined;
  if (photo !== old.photo) {
    const replies = tx.objectStore("forumReplies");
    const aiReplies = (await replies.index("by-question").getAll(id)).filter(isAiReply);
    await Promise.all(
      aiReplies.flatMap((r) => [
        replies.delete(r.id),
        tx.objectStore("deleted").put({ id: r.id, entity: "FORUM_REPLY" as const }),
      ]),
    );
    if (photo) {
      next.photo = photo;
      next.ai_analysis = "pending";
    } else {
      delete next.photo;
      delete next.ai_analysis;
    }
  }
  await store.put(next);
  await tx.done;
  syncInBackground();
  return next;
}

/** Supprime la question et toutes ses réponses dans une seule transaction. */
export async function deleteQuestion(actor: Actor | null | undefined, id: string) {
  const user = requireActor(actor);
  const db = await getDB();
  const tx = db.transaction(["forumQuestions", "forumReplies", "deleted"], "readwrite");
  const question = await tx.objectStore("forumQuestions").get(id);
  if (!question) throw new ForumError("Question introuvable.", "NOT_FOUND");
  if (!canDeleteQuestion(question, user))
    throw new ForumError("Vous ne pouvez pas supprimer cette question.", "FORBIDDEN");

  const replies = tx.objectStore("forumReplies");
  const replyIds = await replies.index("by-question").getAllKeys(id);
  const deleted = tx.objectStore("deleted");
  await Promise.all([
    ...replyIds.map((rid) => replies.delete(rid)),
    ...replyIds.map((rid) => deleted.put({ id: rid, entity: "FORUM_REPLY" as const })),
    tx.objectStore("forumQuestions").delete(id),
    deleted.put({ id, entity: "FORUM_QUESTION" as const }),
  ]);
  await tx.done;
  syncInBackground();
}

// --- Réponses --------------------------------------------------------------

export async function createReply(
  actor: Actor | null | undefined,
  questionId: string,
  content: unknown,
): Promise<ForumReply> {
  const user = requireActor(actor);
  assertValid(validateReply(content));

  const db = await getDB();
  // Transaction atomique sur les questions et les réponses
  const tx = db.transaction(["forumQuestions", "forumReplies"], "readwrite");
  const qStore = tx.objectStore("forumQuestions");
  const rStore = tx.objectStore("forumReplies");

  const question = await qStore.get(questionId);
  if (!question) throw new ForumError("Question introuvable.", "NOT_FOUND");

  // Vérifier si un médecin a déjà répondu ou si la question est déjà clôturée
  const existingReplies = await rStore.index("by-question").getAll(questionId);
  const alreadyClosed = isQuestionClosed(question, existingReplies);

  if (alreadyClosed) {
    throw new ForumError(
      "Cette question est clôturée suite à la réponse d'un médecin. Aucune autre réponse ne peut être ajoutée.",
      "FORBIDDEN",
    );
  }

  if (!canReply(user, question, existingReplies)) {
    throw new ForumError("Vous ne pouvez pas répondre à cette question.", "FORBIDDEN");
  }

  const t = now();
  const reply: ForumReply = {
    id: crypto.randomUUID(),
    question_id: question.id,
    author_id: user.id,
    author_name: user.name,
    author_role: user.role,
    content: cleanText(content),
    created_at: t,
    updated_at: t,
    syncStatus: "pending",
  };

  await rStore.add(reply);

  // RÈGLE MÉTIER : Si un médecin répond, la question est clôturée définitivement
  if (user.role === "DOCTOR") {
    const updatedQuestion: ForumQuestion = {
      ...question,
      isClosed: true,
      closedAt: t,
      closedBy: user.name,
      updated_at: t,
    };
    await qStore.put(updatedQuestion);
  }

  await tx.done;
  syncInBackground();
  return reply;
}

export async function updateReply(
  actor: Actor | null | undefined,
  id: string,
  content: unknown,
): Promise<ForumReply> {
  const user = requireActor(actor);
  const db = await getDB();
  const tx = db.transaction("forumReplies", "readwrite");
  const old = await tx.store.get(id);
  if (!old) throw new ForumError("Réponse introuvable.", "NOT_FOUND");
  if (!canEditReply(old, user))
    throw new ForumError("Vous ne pouvez modifier que vos propres réponses.", "FORBIDDEN");
  assertValid(validateReply(content));

  const next: ForumReply = {
    ...old,
    content: cleanText(content),
    updated_at: now(),
    syncStatus: "pending",
  };
  await tx.store.put(next);
  await tx.done;
  syncInBackground();
  return next;
}

export async function deleteReply(actor: Actor | null | undefined, id: string) {
  const user = requireActor(actor);
  const db = await getDB();
  const tx = db.transaction(["forumReplies", "deleted"], "readwrite");
  const reply = await tx.objectStore("forumReplies").get(id);
  if (!reply) throw new ForumError("Réponse introuvable.", "NOT_FOUND");
  if (!canDeleteReply(reply, user))
    throw new ForumError("Vous ne pouvez pas supprimer cette réponse.", "FORBIDDEN");
  await Promise.all([
    tx.objectStore("forumReplies").delete(id),
    tx.objectStore("deleted").put({ id, entity: "FORUM_REPLY" as const }),
  ]);
  await tx.done;
  syncInBackground();
}

// --- Analyse de la photo par l'IA -------------------------------------------
// L'appel au modèle se fait côté serveur (/api/forum/analyze-photo, la clé
// d'API n'est jamais envoyée au navigateur) ; ces fonctions enregistrent le
// résultat localement, comme les autres réponses.

function requireAiAccess(question: ForumQuestion | undefined, actor: Actor) {
  if (!question) throw new ForumError("Question introuvable.", "NOT_FOUND");
  if (!canRequestAiAnalysis(question, actor))
    throw new ForumError("Seul l'auteur de la question peut demander l'analyse de sa photo.", "FORBIDDEN");
  return question;
}

/**
 * Enregistre la réponse de l'IA comme première réponse de la question.
 * Remplace une éventuelle réponse précédente de l'IA.
 */
export async function saveAiReply(
  actor: Actor | null | undefined,
  questionId: string,
  content: unknown,
  replyId = crypto.randomUUID(),
): Promise<ForumReply> {
  const user = requireActor(actor);
  const text = cleanText(content).slice(0, LIMITS.aiReplyMax);
  if (!text) throw new ForumError("L'analyse de l'IA est vide.", "VALIDATION");

  const db = await getDB();
  const tx = db.transaction(["forumQuestions", "forumReplies"], "readwrite");
  const questions = tx.objectStore("forumQuestions");
  const question = requireAiAccess(await questions.get(questionId), user);

  const replies = tx.objectStore("forumReplies");
  const previous = (await replies.index("by-question").getAll(questionId)).filter(isAiReply);
  await Promise.all(previous.map((r) => replies.delete(r.id)));

  const t = now();
  const reply: ForumReply = {
    id: replyId,
    question_id: question.id,
    author_id: AI_AUTHOR.id,
    author_name: AI_AUTHOR.name,
    author_role: "AI",
    content: text,
    created_at: t,
    updated_at: t,
    syncStatus: "synced",
  };
  await replies.add(reply);
  await questions.put({ ...question, ai_analysis: "done" });
  await tx.done;
  syncInBackground();
  return reply;
}

/** Marque l'analyse comme échouée (l'auteur pourra la relancer). */
export async function markAiAnalysisFailed(actor: Actor | null | undefined, questionId: string) {
  const user = requireActor(actor);
  const db = await getDB();
  const tx = db.transaction("forumQuestions", "readwrite");
  const question = requireAiAccess(await tx.store.get(questionId), user);
  const next: ForumQuestion = { ...question, ai_analysis: "failed" };
  await tx.store.put(next);
  await tx.done;
  return next;
}

// --- Synchronisation hors-ligne ---------------------------------------------

async function runSyncPendingForum() {
  const user = getSessionUser();
  if (!user || (typeof navigator !== "undefined" && !navigator.onLine)) return;

  const db = await getDB();
  const tombstones = (await db.getAll("deleted")).filter(
    (item) => item.entity === "FORUM_QUESTION" || item.entity === "FORUM_REPLY",
  );
  for (const { id, entity } of tombstones) {
    const path =
      entity === "FORUM_QUESTION"
        ? `/api/forum/questions/${encodeURIComponent(id)}`
        : `/api/forum/replies/${encodeURIComponent(id)}`;
    const response = await apiFetch(path, { method: "DELETE" });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Suppression du forum refusée (${response.status}).`);
    }
    await db.delete("deleted", id);
  }

  for (const question of await db.getAll("forumQuestions")) {
    if (question.syncStatus !== "pending") continue;
    try {
      const saved = await apiJson<ForumQuestion>(
        `/api/forum/questions/${encodeURIComponent(question.id)}`,
        {
          method: "PUT",
          headers: { "If-Unmodified-Since": question.updated_at },
          body: JSON.stringify({
            title: question.title,
            content: question.content,
            photo: question.photo,
          }),
        },
      );
      await db.put("forumQuestions", { ...saved, photo: saved.photo ?? question.photo });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Conflit : une autre onglet/appareil a modifié la question entre-temps.
        // On récupère la version serveur et on l'emporte localement (serveur gagne).
        try {
          const remote = await apiJson<{ question: ForumQuestion; replies: ForumReply[] }>(
            `/api/forum/questions/${encodeURIComponent(question.id)}`,
          );
          await db.put("forumQuestions", {
            ...remote.question,
            photo: remote.question.photo ?? question.photo,
            ai_analysis: remote.question.ai_analysis ?? question.ai_analysis,
            syncStatus: "synced",
          });
        } catch {
          // Si le GET échoue aussi, on laisse le statut pending pour réessayer plus tard.
        }
      } else {
        throw e;
      }
    }
  }

  for (const reply of await db.getAll("forumReplies")) {
    if (reply.syncStatus !== "pending" || isAiReply(reply)) continue;
    try {
      const saved = await apiJson<ForumReply>(
        `/api/forum/replies/${encodeURIComponent(reply.id)}`,
        {
          method: "PUT",
          headers: { "If-Unmodified-Since": reply.updated_at },
          body: JSON.stringify({ questionId: reply.question_id, content: reply.content }),
        },
      );
      await db.put("forumReplies", saved);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        try {
          const remote = await apiJson<{ question: ForumQuestion; replies: ForumReply[] }>(
            `/api/forum/questions/${encodeURIComponent(reply.question_id)}`,
          );
          const remoteReply = remote.replies.find((r) => r.id === reply.id);
          if (remoteReply) {
            await db.put("forumReplies", { ...remoteReply, syncStatus: "synced" });
          }
        } catch {
          // Laisser pending pour réessayer plus tard.
        }
      } else {
        throw e;
      }
    }
  }

  const snapshot = await apiJson<{ questions: ForumQuestion[]; replies: ForumReply[] }>(
    "/api/forum/questions",
  );
  const remoteQuestionIds = new Set(snapshot.questions.map((question) => question.id));
  const remoteReplyIds = new Set(snapshot.replies.map((reply) => reply.id));

  for (const question of snapshot.questions) {
    const local = await db.get("forumQuestions", question.id);
    await db.put("forumQuestions", {
      ...question,
      photo: question.photo ?? local?.photo,
      ai_analysis: question.ai_analysis ?? local?.ai_analysis,
    });
  }
  for (const reply of snapshot.replies) await db.put("forumReplies", reply);

  for (const question of await db.getAll("forumQuestions")) {
    if (question.syncStatus === "synced" && !remoteQuestionIds.has(question.id))
      await db.delete("forumQuestions", question.id);
  }
  for (const reply of await db.getAll("forumReplies")) {
    if (reply.syncStatus === "synced" && !remoteReplyIds.has(reply.id))
      await db.delete("forumReplies", reply.id);
  }
}

let forumSyncQueue: Promise<void> = Promise.resolve();

export function syncPendingForum(): Promise<void> {
  const run = forumSyncQueue.catch(() => undefined).then(runSyncPendingForum);
  forumSyncQueue = run;
  return run;
}

// --- Données de démo au premier lancement ------------------------------------

export async function seedForumIfEmpty() {
  const db = await getDB();
  const tx = db.transaction(["forumQuestions", "forumReplies"], "readwrite");
  if ((await tx.objectStore("forumQuestions").count()) > 0) {
    await tx.done;
    return;
  }
  const t = now();
  const base = { created_at: t, updated_at: t, syncStatus: "synced" as const };

  // 1. Question 1 : Clôturée car répondue par un médecin
  await tx.objectStore("forumQuestions").put({
    ...base,
    id: "forum-demo1",
    author_id: "demo-patient",
    author_name: "Ahmed Mansour",
    author_role: "PATIENT",
    title: "Comment préparer une première consultation avec un cardiologue ?",
    content:
      "Je vais voir un cardiologue pour la première fois. Quels documents faut-il apporter au rendez-vous et faut-il venir à jeun ?",
    isClosed: true,
    closedAt: t,
    closedBy: "Dr. Amel Ben Salem",
  });
  await tx.objectStore("forumReplies").put({
    ...base,
    id: "forum-demo1-r1",
    question_id: "forum-demo1",
    author_id: "demo-doctor",
    author_name: "Dr. Amel Ben Salem",
    author_role: "DOCTOR",
    content:
      "Bonjour M. Mansour. Pour un premier bilan cardiologique : apportez votre carte d'assuré, vos dernières ordonnances en cours, vos bilans sanguins récents et tout électrocardiogramme antérieur si vous en possédez. Il n'est généralement pas nécessaire d'être à jeun sauf si une prise de sang spécifique a été prescrite à l'avance.",
  });

  // 2. Question 2 : Question ouverte en attente de réponse médicale
  await tx.objectStore("forumQuestions").put({
    ...base,
    id: "forum-demo2",
    author_id: "demo-patient-2",
    author_name: "Sarra Ben Ali",
    author_role: "PATIENT",
    title: "Recommandations avant une consultation dermatologique",
    content:
      "Bonjour, je dois consulter un dermatologue pour surveiller des grains de beauté. Dois-je éviter d'appliquer des crèmes ou du maquillage le jour J ?",
    isClosed: false,
  });
  await tx.objectStore("forumReplies").put({
    ...base,
    id: "forum-demo2-r1",
    question_id: "forum-demo2",
    author_id: "demo-patient",
    author_name: "Ahmed Mansour",
    author_role: "PATIENT",
    content:
      "D'expérience, le dermatologue m'avait demandé d'avoir une peau propre sans crème pour bien observer avec le dermatoscope !",
  });

  await tx.done;
}
