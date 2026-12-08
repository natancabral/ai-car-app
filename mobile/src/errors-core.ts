// Sem dependências de React Native, para poder ser usado (e testado) fora do app.
export class AppError extends Error {
  constructor(public friendly: string, public technical: string) {
    super(friendly);
  }
}


/** Erro cuja mensagem já é para o usuário (já traduzida): aparece como está, sem tradução automática. */
export const userError = (msg: string) => new AppError(msg, msg);
