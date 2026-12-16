"use client";

import { useRouter } from "next/navigation";
import { useLogoutMutation } from "@/store/api/authApi";

export function useSignOut() {
  const router = useRouter();
  const [logout, { isLoading }] = useLogoutMutation();

  async function signOut() {
    await logout();
    router.replace("/login");
  }

  return { signOut, isSigningOut: isLoading };
}
