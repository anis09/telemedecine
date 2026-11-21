import { Types } from "mongoose";
import ForumComment from "@/models/ForumComment";
import ForumPost from "@/models/ForumPost";
import { AI_AUTHOR } from "./rules";
import type { ForumQuestion, ForumReply } from "./types";

type ForumPostRecord = {
  _id: Types.ObjectId;
  clientId?: string | null;
  authorId: Types.ObjectId;
  authorName: string;
  authorRole: "PATIENT" | "DOCTOR";
  title: string;
  content: string;
  photo?: string | null;
  aiAnalysis?: "pending" | "failed" | "done" | null;
  isClosed?: boolean;
  isLocked?: boolean;
  closedAt?: Date | null;
  closedBy?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
};

type ForumCommentRecord = {
  _id: Types.ObjectId;
  clientId?: string | null;
  postId: Types.ObjectId;
  authorId?: Types.ObjectId | null;
  authorName: string;
  authorRole: "PATIENT" | "DOCTOR" | "AI";
  content: string;
  createdAt?: Date;
  updatedAt?: Date;
};

const iso = (value?: Date) => (value ? value.toISOString() : new Date().toISOString());

export function toForumQuestion(record: ForumPostRecord): ForumQuestion {
  return {
    id: record.clientId || String(record._id),
    author_id: String(record.authorId),
    author_name: record.authorName,
    author_role: record.authorRole,
    title: record.title,
    content: record.content,
    photo: record.photo || undefined,
    ai_analysis: record.aiAnalysis || undefined,
    created_at: iso(record.createdAt),
    updated_at: iso(record.updatedAt),
    syncStatus: "synced",
    isClosed: Boolean(record.isClosed || record.isLocked),
    closedAt: record.closedAt?.toISOString(),
    closedBy: record.closedBy || undefined,
  };
}

export function toForumReply(record: ForumCommentRecord, questionId: string): ForumReply {
  return {
    id: record.clientId || String(record._id),
    question_id: questionId,
    author_id: record.authorId ? String(record.authorId) : AI_AUTHOR.id,
    author_name: record.authorName,
    author_role: record.authorRole,
    content: record.content,
    created_at: iso(record.createdAt),
    updated_at: iso(record.updatedAt),
    syncStatus: "synced",
  };
}

export async function getForumSnapshot() {
  const [posts, comments] = await Promise.all([
    ForumPost.find({ status: "PUBLISHED" })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean<ForumPostRecord[]>(),
    ForumComment.find({ status: "PUBLISHED" })
      .sort({ createdAt: 1 })
      .limit(5000)
      .lean<ForumCommentRecord[]>(),
  ]);
  const questionIds = new Map(posts.map((post) => [String(post._id), post.clientId || String(post._id)]));
  return {
    questions: posts.map(toForumQuestion),
    replies: comments.flatMap((comment) => {
      const questionId = questionIds.get(String(comment.postId));
      return questionId ? [toForumReply(comment, questionId)] : [];
    }),
  };
}
