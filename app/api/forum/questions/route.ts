import { connectDB } from "@/lib/mongodb";
import { requireUser } from "@/lib/auth";
import { json, serverError } from "@/lib/http";
import { getForumSnapshot } from "@/lib/forum/server";

/** Snapshot partagé des questions et réponses publiées du forum. */
export async function GET(req: Request) {
  const auth = await requireUser(req, ["PATIENT", "DOCTOR", "ADMIN"]);
  if (auth.error) return auth.error;

  try {
    await connectDB();
    return json(await getForumSnapshot());
  } catch (e) {
    return serverError(e);
  }
}
