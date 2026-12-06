/** Auth is enforced server-side (src/middleware.ts + every API route). This wrapper is a no-op kept for layout compatibility. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
