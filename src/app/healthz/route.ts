// The server's deploy checks this before switching to a new image.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response("ok");
}
