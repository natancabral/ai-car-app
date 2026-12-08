/** Registro dos últimos comandos trocados com o adaptador — útil para depurar o primeiro teste no carro. */
const MAX = 400;
const lines: string[] = [];

export const cmdLog = {
  add(dir: '>' | '<' | '!', text: string) {
    const t = new Date().toISOString().slice(11, 23);
    lines.push(`${t} ${dir} ${text}`);
    if (lines.length > MAX) lines.shift();
  },
  text: () => lines.join('\n'),
  clear: () => void (lines.length = 0),
  size: () => lines.length,
};
