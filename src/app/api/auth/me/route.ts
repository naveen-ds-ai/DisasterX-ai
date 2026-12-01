import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/security/auth";

export async function GET(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ user: null });
  }
  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      csrfToken: user.csrfToken,
    },
  });
}
