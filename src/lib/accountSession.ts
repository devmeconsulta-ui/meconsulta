type Account = { id: string; tipo: string; isClinicaUser?: boolean; papel?: string; permissoes?: string[] };

export function accountHome(user: Account | null): string {
  if (!user) return "/entrar";
  if (user.isClinicaUser) {
    const limited = ["confirmacao-agenda", "chat", "contatos", "atendimentos"];
    return user.papel === "atendente" && (!user.permissoes?.length || user.permissoes.every(p => limited.includes(p))) ? "/atendente" : "/clinica";
  }
  return ["admin", "medico", "paciente", "clinica"].includes(user.tipo) ? `/${user.tipo}` : "/entrar";
}

export function switchedAccountPath(current: Account | null, saved: string | null): string | null {
  let next: Account | null;
  try { next = saved ? JSON.parse(saved) : null; } catch { return "/entrar"; }
  if (next && (typeof next.id !== "string" || typeof next.tipo !== "string")) return "/entrar";
  return current?.id === next?.id && current?.tipo === next?.tipo ? null : accountHome(next);
}

/** Read the response body without discarding permission or expired-session errors. */
export async function medicalRequestError(error: { context?: unknown } | null | undefined, payload?: { error?: string }): Promise<string> {
  if (payload?.error) return payload.error;
  const response = error?.context;
  if (response instanceof Response) {
    try { const body = await response.clone().json(); if (typeof body?.error === "string") return body.error; } catch { /* Gateway errors may have no JSON body. */ }
    if (response.status === 401) return "Sua sessão expirou. Entre novamente no perfil de médico.";
    if (response.status === 403 || response.status === 409) return "Acesse a Área médica com seu perfil de médico para iniciar o atendimento.";
  }
  return "Não foi possível concluir o atendimento. Tente novamente. Se continuar, entre novamente no perfil de médico.";
}
