import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getConversationMessages } from "@/lib/chat/service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    const { id } = await params;

    // Verify user is participant
    const messages = await getConversationMessages(
      { id: user.id, name: user.name, role: user.role },
      id,
      1,
    );

    // Create SSE stream
    const encoder = new TextEncoder();
    let lastMessageId = messages[0]?.id || "";
    let isClosed = false;

    const stream = new ReadableStream({
      async start(controller) {
        // Send initial connection event
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "connected" })}\n\n`));

        // Poll for new messages
        const interval = setInterval(async () => {
          if (isClosed) {
            clearInterval(interval);
            return;
          }

          try {
            const newMessages = await getConversationMessages(
              { id: user.id, name: user.name, role: user.role },
              id,
              50,
            );

            const newOnes = newMessages.filter((m) => m.id !== lastMessageId);
            if (newOnes.length > 0) {
              lastMessageId = newOnes[newOnes.length - 1].id;
              for (const msg of newOnes) {
                controller.enqueue(
                  encoder.encode(`data: ${JSON.stringify({ type: "message", message: msg })}\n\n`),
                );
              }
            }
          } catch (error) {
            console.error("SSE poll error:", error);
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: "error", error: "Erreur de connexion" })}\n\n`),
            );
            clearInterval(interval);
            controller.close();
          }
        }, 2000);

        // Cleanup on close
        request.signal.addEventListener("abort", () => {
          isClosed = true;
          clearInterval(interval);
          controller.close();
        });
      },
    });

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("GET /api/chat/conversations/[id]/stream error:", error);
    if (error instanceof Error && "code" in error) {
      const chatError = error as { code: string; message: string };
      return NextResponse.json({ error: chatError.message }, { status: chatError.code === "FORBIDDEN" ? 403 : 404 });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}