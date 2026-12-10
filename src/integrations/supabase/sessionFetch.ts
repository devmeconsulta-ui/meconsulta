// Only REST requests receive the existing custom-login session. Sending this
// header to unrelated Edge Functions would change their CORS requirements.
export function sessionAwareFetch(projectUrl: string, baseFetch: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.origin !== new URL(projectUrl).origin || !url.pathname.startsWith("/rest/v1/")) return baseFetch(input, init);
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value,key) => headers.set(key,value));
    try {
      const session = JSON.parse(localStorage.getItem("meconsulta_photo_session") || "null");
      if (/^[a-f0-9]{64}$/.test(session?.token || "") && Date.parse(session.expiresAt) > Date.now()) headers.set("x-photo-session",session.token);
    } catch { /* Signed-out requests keep their existing behavior. */ }
    return baseFetch(input,{...init,headers});
  };
}
