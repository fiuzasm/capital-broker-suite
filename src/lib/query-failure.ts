class QueryFailure extends Error {
  constructor(readonly status: number) {
    super("Não foi possível concluir a consulta.");
  }
}

export function assertQuery<Data>(result: { data: Data; error: unknown; status: number }): Data {
  if (result.error) throw new QueryFailure(result.status);
  return result.data;
}

export function queryFailureMessage(error: unknown): string {
  const status = error instanceof QueryFailure ? error.status : undefined;
  if (status === 401) return "Sua sessão expirou. Entre novamente para continuar.";
  if (status === 403) return "Seu acesso não permite esta consulta.";
  if (status === 0 || error instanceof TypeError)
    return "Falha de comunicação. Confira sua conexão e tente novamente.";
  if (status === 429)
    return "O serviço recebeu muitas solicitações. Aguarde um momento e tente novamente.";
  if (status === 404) return "Não foi possível acessar o recurso solicitado.";
  if (status && status >= 500) return "Serviço temporariamente indisponível. Tente novamente.";
  return "Não foi possível concluir a consulta. Tente novamente.";
}
